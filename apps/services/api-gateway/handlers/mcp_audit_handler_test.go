package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
)

// Validates: REQ-FR-integration.boundary.audit-api
// Validates: REQ-FR-integration.boundary.audit-log-content

func newAuditTestRouter(t *testing.T, records []McpAuditRecord) (*gin.Engine, *McpAuditHandler) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if strings.HasPrefix(r.URL.Path, "/audit/logs/") {
			id := strings.TrimPrefix(r.URL.Path, "/audit/logs/")
			for _, record := range records {
				if record.ID == id {
					_ = json.NewEncoder(w).Encode(record)
					return
				}
			}
			http.NotFound(w, r)
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"records": records, "total": len(records)})
	}))
	t.Cleanup(upstream.Close)

	h := NewMcpAuditHandler(upstream.URL)
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set("auth_user_id", c.GetHeader("X-User-Id"))
		c.Set("auth_tenant_id", "tenant-1")
		c.Next()
	})
	r.GET("/api/v1/audit/mcp", h.HandleListMcpAudit)
	r.GET("/api/v1/audit/mcp/:auditId", h.HandleGetMcpAudit)
	r.POST("/api/v1/audit/mcp/export", h.HandleExportMcpAudit)
	return r, h
}

func sampleAuditRecords() []McpAuditRecord {
	return []McpAuditRecord{
		{ID: "a1", Timestamp: "2026-12-01T10:00:00Z", TenantID: "tenant-1", UserID: "agent-1", ToolName: "list_classes", Status: "ok", RequestPreview: "proj-1", ResponseTruncated: "{}", ResponseFullURL: "memory://mcp-audit/a1.json"},
		{ID: "a2", Timestamp: "2026-12-02T10:00:00Z", TenantID: "tenant-1", UserID: "agent-2", ToolName: "run_sparql_readonly", Status: "denied", RequestPreview: "DELETE", ResponseTruncated: "denied", ResponseFullURL: "memory://mcp-audit/a2.json"},
		{ID: "a3", Timestamp: "2026-12-03T10:00:00Z", TenantID: "tenant-1", UserID: "agent-1", ToolName: "run_sparql_readonly", Status: "ok", RequestPreview: "SELECT", ResponseTruncated: "rows", ResponseFullURL: "memory://mcp-audit/a3.json"},
	}
}

// TestMcpAudit_ListFilters_ByUserToolStatusAndDate verifies the list endpoint
// filters by user, tool, status and date range.
func TestMcpAudit_ListFilters_ByUserToolStatusAndDate(t *testing.T) {
	// given: three audit records
	r, _ := newAuditTestRouter(t, sampleAuditRecords())

	// when: filtering by user and tool
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/audit/mcp?user_id=agent-1&tool_name=run_sparql_readonly", nil)
	req.Header.Set("X-User-Id", "admin-1")
	r.ServeHTTP(w, req)

	// then: only the matching record is returned
	if w.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	var payload struct {
		Records []McpAuditRecord `json:"records"`
		Count   int              `json:"count"`
	}
	if err := json.Unmarshal(w.Body.Bytes(), &payload); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if payload.Count != 1 || payload.Records[0].ID != "a3" {
		t.Errorf("filtered records = %+v, want [a3]", payload.Records)
	}

	// when: filtering by status denied and date range
	w2 := httptest.NewRecorder()
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/audit/mcp?status=denied&start_date=2026-12-01T00:00:00Z&end_date=2026-12-02T23:59:59Z", nil)
	r.ServeHTTP(w2, req2)

	// then: only a2 matches
	var payload2 struct {
		Records []McpAuditRecord `json:"records"`
	}
	_ = json.Unmarshal(w2.Body.Bytes(), &payload2)
	if len(payload2.Records) != 1 || payload2.Records[0].ID != "a2" {
		t.Errorf("filtered records = %+v, want [a2]", payload2.Records)
	}
}

// TestMcpAudit_GetDetail_RecordsAccess verifies detail retrieval and access
// auditing.
func TestMcpAudit_GetDetail_RecordsAccess(t *testing.T) {
	// given: audit records and an admin actor
	r, h := newAuditTestRouter(t, sampleAuditRecords())

	// when: the admin reads one record
	w := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodGet, "/api/v1/audit/mcp/a1", nil)
	req.Header.Set("X-User-Id", "admin-1")
	r.ServeHTTP(w, req)

	// then: the record is returned and the access is logged
	if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"id":"a1"`) {
		t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
	}
	logs := h.AccessLogs()
	if len(logs) != 1 || logs[0].Action != "read" || logs[0].ActorID != "admin-1" || logs[0].AuditLogID != "a1" {
		t.Errorf("access logs = %+v", logs)
	}
}

// TestMcpAudit_Export_ReturnsCSVAndJSON verifies both export formats.
func TestMcpAudit_Export_ReturnsCSVAndJSON(t *testing.T) {
	// given: audit records and an admin actor
	r, h := newAuditTestRouter(t, sampleAuditRecords())

	// when: CSV export is requested
	csvW := httptest.NewRecorder()
	csvReq := httptest.NewRequest(http.MethodPost, "/api/v1/audit/mcp/export", strings.NewReader(`{"format":"csv"}`))
	csvReq.Header.Set("Content-Type", "application/json")
	csvReq.Header.Set("X-User-Id", "admin-1")
	r.ServeHTTP(csvW, csvReq)

	// then: a CSV attachment with header and rows is returned
	if csvW.Code != http.StatusOK {
		t.Fatalf("csv status=%d", csvW.Code)
	}
	if !strings.Contains(csvW.Header().Get("Content-Disposition"), "mcp-audit-export.csv") {
		t.Errorf("Content-Disposition = %q", csvW.Header().Get("Content-Disposition"))
	}
	if !strings.Contains(csvW.Body.String(), "tool_name") || !strings.Contains(csvW.Body.String(), "run_sparql_readonly") {
		t.Errorf("csv body = %s", csvW.Body.String())
	}

	// when: JSON export is requested
	jsonW := httptest.NewRecorder()
	jsonReq := httptest.NewRequest(http.MethodPost, "/api/v1/audit/mcp/export", strings.NewReader(`{"format":"json"}`))
	jsonReq.Header.Set("Content-Type", "application/json")
	jsonReq.Header.Set("X-User-Id", "admin-1")
	r.ServeHTTP(jsonW, jsonReq)

	// then: JSON records are returned and both exports are audited
	if jsonW.Code != http.StatusOK || !strings.Contains(jsonW.Body.String(), `"count":3`) {
		t.Errorf("json status=%d body=%s", jsonW.Code, jsonW.Body.String())
	}
	actions := make([]string, 0, 2)
	for _, entry := range h.AccessLogs() {
		actions = append(actions, entry.Action)
	}
	if len(actions) != 2 || actions[0] != "export" || actions[1] != "export" {
		t.Errorf("access actions = %v, want [export export]", actions)
	}
}

// TestMcpAudit_UpstreamFailure_Returns502 verifies upstream failures are
// surfaced explicitly.
func TestMcpAudit_UpstreamFailure_Returns502(t *testing.T) {
	// given: an unreachable MCP server
	gin.SetMode(gin.TestMode)
	h := NewMcpAuditHandler("http://127.0.0.1:1")
	r := gin.New()
	r.GET("/api/v1/audit/mcp", h.HandleListMcpAudit)

	// when: the list endpoint is called
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/api/v1/audit/mcp", nil))

	// then: 502 with the unavailable code
	if w.Code != http.StatusBadGateway {
		t.Fatalf("status=%d, want 502", w.Code)
	}
	if !strings.Contains(w.Body.String(), "MCP-AUDIT-UNAVAILABLE") {
		t.Errorf("body = %s", w.Body.String())
	}
}
