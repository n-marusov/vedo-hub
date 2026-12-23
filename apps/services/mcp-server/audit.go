// @hlv:artifact mcp-audit-store implements REQ-FR-integration.boundary.audit-log-content
// @ctx: In-memory MCP audit store with masking, truncation and filtering.
// Mirrors the mcp_audit_logs / mcp_audit_access_log schema in
// apps/services/support-service/migrations/001_mcp_audit.sql.
package main

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync"
	"time"
)

const responsePreviewLimit = 500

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

// AuditStore keeps MCP audit records in memory.
type AuditStore struct {
	mu      sync.RWMutex
	records []AuditRecord
}

func NewAuditStore() *AuditStore {
	return &AuditStore{records: make([]AuditRecord, 0)}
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
	s.mu.Lock()
	s.records = append(s.records, record)
	s.mu.Unlock()
	return record
}

// Get returns a record by ID.
func (s *AuditStore) Get(id string) (AuditRecord, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	for _, record := range s.records {
		if record.ID == id {
			return record, true
		}
	}
	return AuditRecord{}, false
}

// List returns filtered records, newest first.
func (s *AuditStore) List(filter AuditFilter) []AuditRecord {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]AuditRecord, 0, len(s.records))
	for _, record := range s.records {
		if filter.UserID != "" && record.UserID != filter.UserID {
			continue
		}
		if filter.ToolName != "" && record.ToolName != filter.ToolName {
			continue
		}
		if filter.Status != "" && record.Status != filter.Status {
			continue
		}
		if filter.Source != "" && !strings.Contains(record.ResponseFullURL, filter.Source) {
			continue
		}
		if filter.StartDate != "" && record.Timestamp < filter.StartDate {
			continue
		}
		if filter.EndDate != "" && record.Timestamp > filter.EndDate {
			continue
		}
		out = append(out, record)
	}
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

// Count returns the total number of stored records.
func (s *AuditStore) Count() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.records)
}
