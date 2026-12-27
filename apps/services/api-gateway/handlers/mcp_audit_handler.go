// @hlv:artifact mcp-audit-handler implements REQ-FR-integration.boundary.audit-api
// @ctx: Tenant-admin MCP audit API (list/filter, detail, export) with access
// auditing and Prometheus metrics. Reads audit rows from the MCP server via
// HTTP and records every access attempt in the access log, persisted to
// vedo_gateway.mcp_audit_access_logs (in-memory fallback when no DB is set).
package handlers

import (
	"bytes"
	"database/sql"
	"encoding/csv"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
)

var (
	mcpAuditCallsTotal = promauto.NewCounterVec(
		prometheus.CounterOpts{
			Name: "mcp_audit_calls_total",
			Help: "Total MCP audit API calls handled by the gateway",
		},
		[]string{"action", "status"},
	)
	mcpAuditErrorsTotal = promauto.NewCounterVec(
		prometheus.CounterOpts{
			Name: "mcp_audit_errors_total",
			Help: "Total MCP audit API upstream errors",
		},
		[]string{"action"},
	)
)

// McpAuditRecord mirrors the MCP audit row fields (mcp_audit_logs).
type McpAuditRecord struct {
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

// McpAuditAccess records access to audit logs (mcp_audit_access_log).
type McpAuditAccess struct {
	ID         string         `json:"id"`
	TenantID   string         `json:"tenant_id"`
	ActorID    string         `json:"actor_id"`
	Action     string         `json:"action"`
	Filter     map[string]any `json:"filter"`
	AuditLogID string         `json:"audit_log_id,omitempty"`
	TraceID    string         `json:"trace_id"`
	CreatedAt  string         `json:"created_at"`
}

// McpAuditHandler serves the tenant-admin MCP audit API.
type McpAuditHandler struct {
	mcpBaseURL string
	httpClient *http.Client
	now        func() time.Time

	mu         sync.RWMutex
	accessLogs []McpAuditAccess
	db         *sql.DB
}

// NewMcpAuditHandler creates a handler backed by the MCP server audit store.
func NewMcpAuditHandler(mcpBaseURL string) *McpAuditHandler {
	if mcpBaseURL == "" {
		mcpBaseURL = "http://localhost:8095"
	}
	return &McpAuditHandler{
		mcpBaseURL: strings.TrimRight(mcpBaseURL, "/"),
		httpClient: &http.Client{Timeout: 10 * time.Second},
		now:        time.Now,
	}
}

// AttachDB attaches the vedo_gateway pool and loads persisted MCP audit
// access logs. A nil pool keeps the in-memory fallback.
func (h *McpAuditHandler) AttachDB(db *sql.DB) {
	if db == nil {
		return
	}
	h.db = db
	rows, err := db.Query(`
		SELECT id, tenant_id, actor_id, action, filter, audit_log_id, trace_id, created_at
		FROM mcp_audit_access_logs
		ORDER BY created_at ASC, id ASC`)
	if err != nil {
		slog.Error("audit.mcp.access_load_failed", "error", err)
		return
	}
	defer rows.Close()

	loaded := make([]McpAuditAccess, 0)
	for rows.Next() {
		var (
			entry     McpAuditAccess
			filter    []byte
			createdAt time.Time
		)
		if err := rows.Scan(&entry.ID, &entry.TenantID, &entry.ActorID, &entry.Action,
			&filter, &entry.AuditLogID, &entry.TraceID, &createdAt); err != nil {
			slog.Error("audit.mcp.access_load_failed", "error", err)
			return
		}
		if len(filter) > 0 {
			if err := json.Unmarshal(filter, &entry.Filter); err != nil {
				slog.Error("audit.mcp.access_load_failed", "access_id", entry.ID, "error", err)
				return
			}
		}
		entry.CreatedAt = formatPGTime(createdAt)
		loaded = append(loaded, entry)
	}
	if err := rows.Err(); err != nil {
		slog.Error("audit.mcp.access_load_failed", "error", err)
		return
	}
	h.mu.Lock()
	h.accessLogs = append(loaded, h.accessLogs...)
	h.mu.Unlock()
	slog.Info("audit.mcp.access_loaded", "count", len(loaded))
}

// AccessLogs returns recorded audit-log access entries (tests).
func (h *McpAuditHandler) AccessLogs() []McpAuditAccess {
	h.mu.RLock()
	defer h.mu.RUnlock()
	out := make([]McpAuditAccess, len(h.accessLogs))
	copy(out, h.accessLogs)
	return out
}

// persistAccessLog writes one access log entry to vedo_gateway.
func (h *McpAuditHandler) persistAccessLog(entry McpAuditAccess) {
	if h.db == nil {
		return
	}
	filterBytes, err := marshalJSON(entry.Filter)
	if err != nil {
		slog.Error("audit.mcp.access_write_failed", "access_id", entry.ID, "error", err)
		return
	}
	_, err = h.db.Exec(`
		INSERT INTO mcp_audit_access_logs
			(id, tenant_id, actor_id, action, filter, audit_log_id, trace_id, created_at)
		VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,$8)
		ON CONFLICT (id) DO NOTHING`,
		entry.ID, entry.TenantID, entry.ActorID, entry.Action, nullableJSON(filterBytes),
		entry.AuditLogID, entry.TraceID, parsePGTime(entry.CreatedAt))
	if err != nil {
		slog.Error("audit.mcp.access_write_failed",
			"access_id", entry.ID,
			"actor_id", entry.ActorID,
			"action", entry.Action,
			"error", err,
		)
		return
	}
	slog.Debug("audit.mcp.access_write",
		"access_id", entry.ID,
		"actor_id", entry.ActorID,
		"action", entry.Action,
	)
}

func (h *McpAuditHandler) recordAccess(c *gin.Context, action, auditLogID string, filter map[string]any) {
	actor := c.GetString(string(auth.CtxKeyUserID))
	if actor == "" {
		actor = c.GetHeader("X-User-Id")
	}
	tenant := c.GetString(string(auth.CtxKeyTenantID))
	entry := McpAuditAccess{
		ID:         randomID("auditacc"),
		TenantID:   tenant,
		ActorID:    actor,
		Action:     action,
		Filter:     filter,
		AuditLogID: auditLogID,
		TraceID:    c.GetHeader("X-Trace-Id"),
		CreatedAt:  h.now().UTC().Format(time.RFC3339),
	}
	h.mu.Lock()
	h.accessLogs = append(h.accessLogs, entry)
	h.mu.Unlock()
	h.persistAccessLog(entry)
	slog.Info("audit.mcp.access",
		"access_id", entry.ID,
		"actor_id", entry.ActorID,
		"action", entry.Action,
		"audit_log_id", entry.AuditLogID,
		"trace_id", entry.TraceID,
	)
}

func auditFilterFromQuery(c *gin.Context) map[string]any {
	filter := make(map[string]any)
	for _, key := range []string{"start_date", "end_date", "user_id", "tool_name", "status", "source", "limit", "offset"} {
		if value := c.Query(key); value != "" {
			filter[key] = value
		}
	}
	return filter
}

func (h *McpAuditHandler) fetchRecords(c *gin.Context, filter map[string]any) ([]McpAuditRecord, error) {
	query := url.Values{}
	for key, value := range filter {
		query.Set(key, fmt.Sprint(value))
	}
	endpoint := h.mcpBaseURL + "/audit/logs"
	if encoded := query.Encode(); encoded != "" {
		endpoint += "?" + encoded
	}
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, err
	}
	if traceID := c.GetHeader("X-Trace-Id"); traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	resp, err := h.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("mcp audit upstream returned %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	var payload struct {
		Records []McpAuditRecord `json:"records"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil, err
	}
	return filterRecords(payload.Records, filter), nil
}

func filterRecords(records []McpAuditRecord, filter map[string]any) []McpAuditRecord {
	out := make([]McpAuditRecord, 0, len(records))
	for _, record := range records {
		if value, ok := filter["start_date"]; ok && record.Timestamp < fmt.Sprint(value) {
			continue
		}
		if value, ok := filter["end_date"]; ok && record.Timestamp > fmt.Sprint(value) {
			continue
		}
		if value, ok := filter["user_id"]; ok && record.UserID != fmt.Sprint(value) {
			continue
		}
		if value, ok := filter["tool_name"]; ok && record.ToolName != fmt.Sprint(value) {
			continue
		}
		if value, ok := filter["status"]; ok && record.Status != fmt.Sprint(value) {
			continue
		}
		if value, ok := filter["source"]; ok && !strings.Contains(record.ResponseFullURL, fmt.Sprint(value)) {
			continue
		}
		out = append(out, record)
	}
	offset := 0
	if value, ok := filter["offset"]; ok {
		offset, _ = strconv.Atoi(fmt.Sprint(value))
	}
	limit := 0
	if value, ok := filter["limit"]; ok {
		limit, _ = strconv.Atoi(fmt.Sprint(value))
	}
	if offset < 0 {
		offset = 0
	}
	if offset >= len(out) {
		return []McpAuditRecord{}
	}
	out = out[offset:]
	if limit > 0 && limit < len(out) {
		out = out[:limit]
	}
	return out
}

func writeAuditError(c *gin.Context, action string, err error) {
	slog.Error("audit.mcp.upstream_failed", "action", action, "error", err.Error())
	mcpAuditErrorsTotal.WithLabelValues(action).Inc()
	mcpAuditCallsTotal.WithLabelValues(action, "error").Inc()
	c.JSON(http.StatusBadGateway, models.ErrorResponse{
		Error: models.ErrorDetail{
			Code:    "MCP-AUDIT-UNAVAILABLE",
			Message: "MCP audit store is unavailable.",
		},
	})
}

// HandleListMcpAudit handles GET /api/v1/audit/mcp.
func (h *McpAuditHandler) HandleListMcpAudit(c *gin.Context) {
	filter := auditFilterFromQuery(c)
	records, err := h.fetchRecords(c, filter)
	if err != nil {
		h.recordAccess(c, "access_denied", "", filter)
		writeAuditError(c, "list", err)
		return
	}
	h.recordAccess(c, "list", "", filter)
	mcpAuditCallsTotal.WithLabelValues("list", "ok").Inc()
	slog.Info("audit.mcp.list", "count", len(records), "trace_id", c.GetHeader("X-Trace-Id"))
	c.JSON(http.StatusOK, gin.H{"records": records, "count": len(records)})
}

// HandleGetMcpAudit handles GET /api/v1/audit/mcp/:auditId.
func (h *McpAuditHandler) HandleGetMcpAudit(c *gin.Context) {
	auditID := c.Param("auditId")
	if auditID == "" {
		c.JSON(http.StatusBadRequest, models.ErrorResponse{Error: models.ErrorDetail{Code: "GATEWAY-MISSING-AUDIT-ID", Message: "Audit ID is required."}})
		return
	}
	endpoint := h.mcpBaseURL + "/audit/logs/" + url.PathEscape(auditID)
	req, err := http.NewRequestWithContext(c.Request.Context(), http.MethodGet, endpoint, nil)
	if err != nil {
		writeAuditError(c, "read", err)
		return
	}
	resp, err := h.httpClient.Do(req)
	if err != nil {
		writeAuditError(c, "read", err)
		return
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		h.recordAccess(c, "read", auditID, nil)
		c.JSON(http.StatusNotFound, models.ErrorResponse{Error: models.ErrorDetail{Code: "GATEWAY-AUDIT-NOT-FOUND", Message: "Audit record not found."}})
		return
	}
	if resp.StatusCode != http.StatusOK {
		writeAuditError(c, "read", fmt.Errorf("upstream status %d", resp.StatusCode))
		return
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		writeAuditError(c, "read", err)
		return
	}
	h.recordAccess(c, "read", auditID, nil)
	mcpAuditCallsTotal.WithLabelValues("read", "ok").Inc()
	c.Data(http.StatusOK, "application/json", body)
}

// HandleExportMcpAudit handles POST /api/v1/audit/mcp/export.
func (h *McpAuditHandler) HandleExportMcpAudit(c *gin.Context) {
	filter := auditFilterFromQuery(c)
	var body struct {
		Format string `json:"format"`
	}
	if c.Request.ContentLength > 0 {
		_ = c.ShouldBindJSON(&body)
	}
	records, err := h.fetchRecords(c, filter)
	if err != nil {
		h.recordAccess(c, "access_denied", "", filter)
		writeAuditError(c, "export", err)
		return
	}
	h.recordAccess(c, "export", "", filter)
	mcpAuditCallsTotal.WithLabelValues("export", "ok").Inc()
	slog.Info("audit.mcp.export", "count", len(records), "format", body.Format)

	if strings.EqualFold(body.Format, "csv") {
		var buf bytes.Buffer
		cw := csv.NewWriter(&buf)
		_ = cw.Write([]string{"id", "timestamp", "tenant_id", "user_id", "tool_name", "status", "trace_id", "request_preview", "response_truncated"})
		for _, record := range records {
			_ = cw.Write([]string{
				record.ID, record.Timestamp, record.TenantID, record.UserID,
				record.ToolName, record.Status, record.TraceID,
				record.RequestPreview, record.ResponseTruncated,
			})
		}
		cw.Flush()
		c.Header("Content-Disposition", `attachment; filename="mcp-audit-export.csv"`)
		c.Data(http.StatusOK, "text/csv", buf.Bytes())
		return
	}
	c.JSON(http.StatusOK, gin.H{"records": records, "count": len(records)})
}
