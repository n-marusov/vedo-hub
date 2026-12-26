// @hlv:artifact mcp-audit-store implements REQ-FR-integration.boundary.audit-log-content
// @ctx: MCP audit store with masking, truncation and filtering. Persists rows
// in the mcp-server-owned `vedo_mcp` PostgreSQL database when MCP_DATABASE_URL
// is configured and falls back to an in-memory store when it is unset.
//
// ADR-DES.DATA.mcp-audit-strategy drift (documented here; the specs ADR is not
// edited as part of this change):
//   - The ADR places `mcp_audit_logs` in the Support DB and expects a
//     middleware in the API Gateway to write it. In this repository the
//     support-service has no runnable binary and is not part of
//     docker-compose, so mcp-server owns a dedicated `vedo_mcp` database and
//     migration (`migrations/001_mcp_audit.sql`). The API Gateway proxies
//     `/api/v1/audit/mcp` to this store instead of writing audit rows itself.
//   - The ADR stores full responses in S3/MinIO and links them from
//     `response_full_url`. For MVP only the truncated preview is stored
//     inline and `response_full_url` is a placeholder link; full payload
//     object storage remains M11/KI-001.
package main

import (
	"context"
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"sort"
	"strings"
	"sync"
	"time"

	_ "github.com/lib/pq" // pq driver registered via blank import for database/sql
)

const responsePreviewLimit = 500

//go:embed migrations/001_mcp_audit.sql
var mcpAuditMigration string

// AuditRecord is one MCP tool call audit row.
type AuditRecord struct {
	ID                string         `json:"id"`
	Timestamp         string         `json:"timestamp"`
	TenantID          string         `json:"tenant_id"`
	UserID            string         `json:"user_id"`
	ClientID          string         `json:"client_id,omitempty"`
	ToolName          string         `json:"tool_name"`
	Parameters        map[string]any `json:"parameters"`
	RequestPreview    string         `json:"request_preview"`
	ResponseTruncated string         `json:"response_truncated"`
	ResponseFullURL   string         `json:"response_full_url"`
	Status            string         `json:"status"`
	TraceID           string         `json:"trace_id"`
	DurationMs        int64          `json:"duration_ms"`
}

// AuditFilter selects audit records for listing.
type AuditFilter struct {
	StartDate string
	EndDate   string
	UserID    string
	ToolName  string
	Status    string
	Source    string
	Limit     int
	Offset    int
}

// AuditStore keeps MCP audit records in PostgreSQL when db is set, otherwise
// in memory. Records that fail to persist are retained in memory and reported
// at ERROR level with their trace_id.
type AuditStore struct {
	mu      sync.RWMutex
	records []AuditRecord
	db      *sql.DB
}

func NewAuditStore() *AuditStore {
	return &AuditStore{records: make([]AuditRecord, 0)}
}

// NewAuditStoreFromEnv creates a PostgreSQL-backed audit store when
// MCP_DATABASE_URL is set, and the in-memory store otherwise. Connection or
// migration failures are logged at ERROR and degrade to memory.
func NewAuditStoreFromEnv(ctx context.Context) *AuditStore {
	dsn := strings.TrimSpace(os.Getenv("MCP_DATABASE_URL"))
	if dsn == "" {
		slog.Info("audit.store.initialized", "backend", "memory", "reason", "MCP_DATABASE_URL not set")
		return NewAuditStore()
	}
	store, err := newPostgresAuditStore(ctx, dsn)
	if err != nil {
		slog.Error("audit.store.init_failed",
			"backend", "postgres",
			"target", databaseTarget(dsn),
			"error", err.Error(),
			"fallback", "memory",
		)
		return NewAuditStore()
	}
	return store
}

func newPostgresAuditStore(ctx context.Context, dsn string) (*AuditStore, error) {
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, fmt.Errorf("open connection: %w", err)
	}
	db.SetMaxOpenConns(10)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(5 * time.Minute)

	pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	if err := db.PingContext(pingCtx); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("ping database: %w", err)
	}
	if _, err := db.ExecContext(ctx, mcpAuditMigration); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("apply migration 001_mcp_audit.sql: %w", err)
	}
	slog.Info("audit.store.initialized",
		"backend", "postgres",
		"target", databaseTarget(dsn),
		"migration", "001_mcp_audit.sql",
	)
	return &AuditStore{records: make([]AuditRecord, 0), db: db}, nil
}

// Close releases the PostgreSQL pool when the store is database-backed.
func (s *AuditStore) Close() error {
	if s.db == nil {
		return nil
	}
	return s.db.Close()
}

// databaseTarget returns scheme://host/db without credentials or query string
// so connection init logs never leak passwords.
func databaseTarget(dsn string) string {
	scheme := ""
	rest := dsn
	if idx := strings.Index(rest, "://"); idx >= 0 {
		scheme = rest[:idx+3]
		rest = rest[idx+3:]
	}
	if idx := strings.LastIndex(rest, "@"); idx >= 0 {
		rest = rest[idx+1:]
	}
	if idx := strings.Index(rest, "?"); idx >= 0 {
		rest = rest[:idx]
	}
	return scheme + rest
}

func auditID() string {
	buf := make([]byte, 12)
	if _, err := rand.Read(buf); err != nil {
		return fmt.Sprintf("audit-%d", time.Now().UnixNano())
	}
	return "audit-" + hex.EncodeToString(buf)
}

// MaskParameters removes sensitive values before persistence.
func MaskParameters(params map[string]any) map[string]any {
	masked := make(map[string]any, len(params))
	for key, value := range params {
		lower := strings.ToLower(key)
		if strings.Contains(lower, "token") || strings.Contains(lower, "password") ||
			strings.Contains(lower, "secret") || strings.Contains(lower, "authorization") {
			masked[key] = "***"
			continue
		}
		masked[key] = value
	}
	return masked
}

// TruncateResponse returns at most responsePreviewLimit characters.
func TruncateResponse(response string) string {
	runes := []rune(response)
	if len(runes) <= responsePreviewLimit {
		return response
	}
	return string(runes[:responsePreviewLimit])
}

// Add stores a new audit record and returns it.
func (s *AuditStore) Add(record AuditRecord) AuditRecord {
	if record.ID == "" {
		record.ID = auditID()
	}
	if record.Timestamp == "" {
		record.Timestamp = time.Now().UTC().Format(time.RFC3339)
	}
	record.Parameters = MaskParameters(record.Parameters)
	record.ResponseTruncated = TruncateResponse(record.ResponseTruncated)
	if record.ResponseFullURL == "" {
		record.ResponseFullURL = "memory://mcp-audit/" + record.ID + ".json"
	}
	if s.db != nil {
		if err := s.insertPostgres(record); err != nil {
			slog.Error("audit.store.write_failed",
				"backend", "postgres",
				"operation", "insert",
				"audit_id", record.ID,
				"trace_id", record.TraceID,
				"error", err.Error(),
				"fallback", "memory",
			)
		} else {
			return record
		}
	}
	s.mu.Lock()
	s.records = append(s.records, record)
	s.mu.Unlock()
	return record
}

func (s *AuditStore) insertPostgres(record AuditRecord) error {
	createdAt, err := time.Parse(time.RFC3339, record.Timestamp)
	if err != nil {
		createdAt = time.Now().UTC()
	}
	params, err := json.Marshal(record.Parameters)
	if err != nil {
		return fmt.Errorf("marshal parameters: %w", err)
	}
	_, err = s.db.ExecContext(context.Background(), `
		INSERT INTO mcp_audit_logs (
			id, created_at, tenant_id, user_id, client_id, tool_name, parameters,
			request_preview, response_truncated, response_full_url, status, trace_id, duration_ms
		) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13)
		ON CONFLICT (id) DO UPDATE SET
			created_at = EXCLUDED.created_at,
			tenant_id = EXCLUDED.tenant_id,
			user_id = EXCLUDED.user_id,
			client_id = EXCLUDED.client_id,
			tool_name = EXCLUDED.tool_name,
			parameters = EXCLUDED.parameters,
			request_preview = EXCLUDED.request_preview,
			response_truncated = EXCLUDED.response_truncated,
			response_full_url = EXCLUDED.response_full_url,
			status = EXCLUDED.status,
			trace_id = EXCLUDED.trace_id,
			duration_ms = EXCLUDED.duration_ms`,
		record.ID, createdAt.UTC(), record.TenantID, record.UserID, record.ClientID,
		record.ToolName, string(params), record.RequestPreview, record.ResponseTruncated,
		record.ResponseFullURL, record.Status, record.TraceID, record.DurationMs,
	)
	return err
}

// Get returns a record by ID.
func (s *AuditStore) Get(id string) (AuditRecord, bool) {
	if s.db != nil {
		record, err := s.getPostgres(id)
		if err == nil {
			return record, true
		}
		if !errors.Is(err, sql.ErrNoRows) {
			slog.Error("audit.store.read_failed",
				"backend", "postgres",
				"operation", "get",
				"audit_id", id,
				"error", err.Error(),
				"fallback", "memory",
			)
		}
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, record := range s.records {
		if record.ID == id {
			return record, true
		}
	}
	return AuditRecord{}, false
}

const auditSelectColumns = `id, created_at, tenant_id, user_id, client_id, tool_name,
	parameters, request_preview, response_truncated, response_full_url,
	status, trace_id, duration_ms`

func scanAuditRecord(scan func(dest ...any) error) (AuditRecord, error) {
	var record AuditRecord
	var createdAt time.Time
	var params []byte
	if err := scan(
		&record.ID, &createdAt, &record.TenantID, &record.UserID, &record.ClientID,
		&record.ToolName, &params, &record.RequestPreview, &record.ResponseTruncated,
		&record.ResponseFullURL, &record.Status, &record.TraceID, &record.DurationMs,
	); err != nil {
		return AuditRecord{}, err
	}
	record.Timestamp = createdAt.UTC().Format(time.RFC3339)
	record.Parameters = map[string]any{}
	if len(params) > 0 {
		if err := json.Unmarshal(params, &record.Parameters); err != nil {
			return AuditRecord{}, fmt.Errorf("decode parameters for %s: %w", record.ID, err)
		}
	}
	return record, nil
}

func (s *AuditStore) getPostgres(id string) (AuditRecord, error) {
	row := s.db.QueryRowContext(context.Background(),
		"SELECT "+auditSelectColumns+" FROM mcp_audit_logs WHERE id = $1", id)
	record, err := scanAuditRecord(row.Scan)
	if err != nil {
		return AuditRecord{}, err
	}
	return record, nil
}

// List returns filtered records, newest first.
func (s *AuditStore) List(filter AuditFilter) []AuditRecord {
	out := make([]AuditRecord, 0)
	if s.db != nil {
		rows, err := s.listPostgres(filter)
		if err != nil {
			slog.Error("audit.store.read_failed",
				"backend", "postgres",
				"operation", "list",
				"error", err.Error(),
				"fallback", "memory",
			)
		} else {
			out = append(out, rows...)
		}
	}

	seen := make(map[string]bool, len(out))
	for _, record := range out {
		seen[record.ID] = true
	}
	s.mu.RLock()
	for _, record := range s.records {
		if !seen[record.ID] && matchesAuditFilter(record, filter) {
			out = append(out, record)
		}
	}
	s.mu.RUnlock()

	sort.SliceStable(out, func(i, j int) bool {
		return out[i].Timestamp > out[j].Timestamp
	})
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}
	if offset >= len(out) {
		return []AuditRecord{}
	}
	out = out[offset:]
	if filter.Limit > 0 && filter.Limit < len(out) {
		out = out[:filter.Limit]
	}
	return out
}

func matchesAuditFilter(record AuditRecord, filter AuditFilter) bool {
	if filter.UserID != "" && record.UserID != filter.UserID {
		return false
	}
	if filter.ToolName != "" && record.ToolName != filter.ToolName {
		return false
	}
	if filter.Status != "" && record.Status != filter.Status {
		return false
	}
	if filter.Source != "" && !strings.Contains(record.ResponseFullURL, filter.Source) {
		return false
	}
	if filter.StartDate != "" && record.Timestamp < filter.StartDate {
		return false
	}
	if filter.EndDate != "" && record.Timestamp > filter.EndDate {
		return false
	}
	return true
}

func parseAuditBound(value string) (time.Time, bool) {
	value = strings.TrimSpace(value)
	for _, layout := range []string{time.RFC3339Nano, time.RFC3339, "2006-01-02T15:04:05", "2006-01-02"} {
		if parsed, err := time.Parse(layout, value); err == nil {
			return parsed.UTC(), true
		}
	}
	return time.Time{}, false
}

func (s *AuditStore) listPostgres(filter AuditFilter) ([]AuditRecord, error) {
	var startBound, endBound any
	if filter.StartDate != "" {
		if parsed, ok := parseAuditBound(filter.StartDate); ok {
			startBound = parsed
		} else {
			slog.Warn("audit.store.invalid_filter", "filter", "start_date", "value", filter.StartDate)
		}
	}
	if filter.EndDate != "" {
		if parsed, ok := parseAuditBound(filter.EndDate); ok {
			endBound = parsed
		} else {
			slog.Warn("audit.store.invalid_filter", "filter", "end_date", "value", filter.EndDate)
		}
	}

	rows, err := s.db.QueryContext(context.Background(), `
		SELECT `+auditSelectColumns+`
		FROM mcp_audit_logs
		WHERE ($1 = '' OR user_id = $1)
		  AND ($2 = '' OR tool_name = $2)
		  AND ($3 = '' OR status = $3)
		  AND ($4 = '' OR response_full_url LIKE '%' || $4 || '%')
		  AND ($5::timestamptz IS NULL OR created_at >= $5)
		  AND ($6::timestamptz IS NULL OR created_at <= $6)
		ORDER BY created_at DESC`,
		filter.UserID, filter.ToolName, filter.Status, filter.Source, startBound, endBound,
	)
	if err != nil {
		return nil, fmt.Errorf("query list: %w", err)
	}
	defer rows.Close()

	records := make([]AuditRecord, 0)
	for rows.Next() {
		record, err := scanAuditRecord(rows.Scan)
		if err != nil {
			return nil, err
		}
		records = append(records, record)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate list: %w", err)
	}
	return records, nil
}

// Count returns the total number of stored records.
func (s *AuditStore) Count() int {
	total := 0
	if s.db != nil {
		if err := s.db.QueryRowContext(context.Background(), "SELECT COUNT(*) FROM mcp_audit_logs").Scan(&total); err != nil {
			slog.Error("audit.store.read_failed",
				"backend", "postgres",
				"operation", "count",
				"error", err.Error(),
				"fallback", "memory",
			)
		}
	}
	s.mu.RLock()
	total += len(s.records)
	s.mu.RUnlock()
	return total
}
