package main

import (
	"context"
	"os"
	"strings"
	"testing"
)

// Validates: ADR-DES.DATA.mcp-audit-strategy
// Validates: REQ-FR-integration.boundary.audit-log-content

// TestAuditStore_EnvDatabaseURLUnset_FallsBackToMemoryStore verifies the
// in-memory fallback used by unit tests and local runs.
func TestAuditStore_EnvDatabaseURLUnset_FallsBackToMemoryStore(t *testing.T) {
	// given: MCP_DATABASE_URL is not configured
	t.Setenv("MCP_DATABASE_URL", "")

	// when: the env-backed store is created
	store := NewAuditStoreFromEnv(context.Background())
	t.Cleanup(func() { _ = store.Close() })

	// then: no database pool is attached and records are served from memory
	if store.db != nil {
		t.Fatalf("store.db = non-nil, want memory fallback")
	}
	record := store.Add(AuditRecord{
		ToolName:          "list_classes",
		UserID:            "agent-1",
		Parameters:        map[string]any{"token": "secret", "project_id": "proj-1"},
		ResponseTruncated: strings.Repeat("x", responsePreviewLimit+25),
		Status:            "ok",
		TraceID:           "trace-memory",
	})
	if record.Parameters["token"] != "***" {
		t.Errorf("token parameter = %v, want masked", record.Parameters["token"])
	}
	if got := len([]rune(record.ResponseTruncated)); got != responsePreviewLimit {
		t.Errorf("response preview length = %d, want %d", got, responsePreviewLimit)
	}
	got, ok := store.Get(record.ID)
	if !ok || got.TraceID != "trace-memory" {
		t.Fatalf("Get(%q) = (%+v, %v), want stored record", record.ID, got, ok)
	}
	if store.Count() != 1 {
		t.Errorf("Count() = %d, want 1", store.Count())
	}
}

// TestAuditStore_FilterList_ReturnsNewestMatchingRecords verifies filtering,
// newest-first ordering, and pagination on the in-memory path.
func TestAuditStore_FilterList_ReturnsNewestMatchingRecords(t *testing.T) {
	// given: three records with distinct timestamps, users and tools
	store := NewAuditStore()
	older := store.Add(AuditRecord{
		Timestamp: "2026-01-01T10:00:00Z", UserID: "agent-1", ToolName: "list_classes",
		ResponseFullURL: "memory://mcp-audit/older.json", Status: "ok",
	})
	newer := store.Add(AuditRecord{
		Timestamp: "2026-01-02T10:00:00Z", UserID: "agent-1", ToolName: "list_classes",
		ResponseFullURL: "memory://mcp-audit/newer.json", Status: "ok",
	})
	denied := store.Add(AuditRecord{
		Timestamp: "2026-01-03T10:00:00Z", UserID: "agent-2", ToolName: "introspect_ontology",
		ResponseFullURL: "memory://mcp-audit/denied.json", Status: "denied",
	})

	// when: filtered lists are requested
	byUser := store.List(AuditFilter{UserID: "agent-1"})
	byStatus := store.List(AuditFilter{Status: "denied"})
	paged := store.List(AuditFilter{Limit: 1, Offset: 1})

	// then: filters, ordering and pagination match the stored records
	if len(byUser) != 2 || byUser[0].ID != newer.ID || byUser[1].ID != older.ID {
		t.Errorf("byUser = %+v, want newer then older", byUser)
	}
	if len(byStatus) != 1 || byStatus[0].ID != denied.ID {
		t.Errorf("byStatus = %+v, want denied record", byStatus)
	}
	if len(paged) != 1 || paged[0].ID != newer.ID {
		t.Errorf("paged = %+v, want second newest record", paged)
	}
}

// TestDatabaseTarget_DSNWithCredentials_RedactsUserInfo verifies connection
// init logs never include passwords.
func TestDatabaseTarget_DSNWithCredentials_RedactsUserInfo(t *testing.T) {
	// given: PostgreSQL DSNs with credentials and query parameters
	cases := []struct {
		name string
		dsn  string
		want string
	}{
		{
			name: "user and password",
			dsn:  "postgres://vedo:secret@postgres:5432/vedo_mcp?sslmode=disable",
			want: "postgres://postgres:5432/vedo_mcp",
		},
		{
			name: "password with at sign",
			dsn:  "postgres://vedo:p@ss@postgres:5432/vedo_mcp",
			want: "postgres://postgres:5432/vedo_mcp",
		},
		{
			name: "no credentials",
			dsn:  "postgres://localhost:5432/vedo_mcp?sslmode=disable",
			want: "postgres://localhost:5432/vedo_mcp",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// when: the DSN is converted to a log-safe target
			got := databaseTarget(tc.dsn)

			// then: credentials and query parameters are removed
			if got != tc.want {
				t.Errorf("databaseTarget(%q) = %q, want %q", tc.dsn, got, tc.want)
			}
			if strings.Contains(got, "secret") || strings.Contains(got, "p@ss") {
				t.Errorf("databaseTarget(%q) leaked credentials: %q", tc.dsn, got)
			}
		})
	}
}

// TestAuditStore_PostgresConfigured_PersistsAcrossReopen verifies audit rows
// survive a store reopen when a PostgreSQL test database is configured.
func TestAuditStore_PostgresConfigured_PersistsAcrossReopen(t *testing.T) {
	dsn := strings.TrimSpace(os.Getenv("MCP_TEST_DATABASE_URL"))
	if dsn == "" {
		t.Skip("MCP_TEST_DATABASE_URL not set; skipping PostgreSQL audit persistence test")
	}

	// given: a PostgreSQL-backed store writing a record with a unique trace id
	store, err := newPostgresAuditStore(context.Background(), dsn)
	if err != nil {
		t.Fatalf("newPostgresAuditStore() error = %v", err)
	}
	t.Cleanup(func() { _ = store.Close() })
	traceID := "test-trace-" + auditID()
	record := store.Add(AuditRecord{
		TenantID:          "tenant-pg",
		UserID:            "agent-pg",
		ToolName:          "list_classes",
		Parameters:        map[string]any{"project_id": "proj-pg", "password": "secret"},
		RequestPreview:    `{"project_id":"proj-pg"}`,
		ResponseTruncated: `{"items":[]}`,
		Status:            "ok",
		TraceID:           traceID,
		DurationMs:        7,
	})
	t.Cleanup(func() {
		_, _ = store.db.ExecContext(context.Background(),
			"DELETE FROM mcp_audit_logs WHERE id = $1", record.ID)
	})

	// when: a fresh store instance connects to the same database
	reopened, err := newPostgresAuditStore(context.Background(), dsn)
	if err != nil {
		t.Fatalf("reopen newPostgresAuditStore() error = %v", err)
	}
	t.Cleanup(func() { _ = reopened.Close() })

	// then: the record is readable after reopen with masked parameters intact
	got, ok := reopened.Get(record.ID)
	if !ok {
		t.Fatalf("Get(%q) after reopen not found", record.ID)
	}
	if got.TraceID != traceID || got.ToolName != "list_classes" || got.DurationMs != 7 {
		t.Errorf("reopened record = %+v, want trace=%q tool=list_classes duration=7", got, traceID)
	}
	if got.Parameters["password"] != "***" {
		t.Errorf("password parameter = %v, want masked", got.Parameters["password"])
	}
	records := reopened.List(AuditFilter{UserID: "agent-pg", ToolName: "list_classes", Status: "ok", Limit: 1000})
	found := false
	for _, item := range records {
		if item.ID == record.ID {
			found = true
			break
		}
	}
	if !found {
		t.Errorf("List() did not include persisted record %q", record.ID)
	}
	if reopened.Count() < 1 {
		t.Errorf("Count() = %d, want at least 1", reopened.Count())
	}
}
