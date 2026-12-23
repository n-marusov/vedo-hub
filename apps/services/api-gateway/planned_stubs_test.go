package main

// Validates: REQ-FR-api.contract.query-export-api
// Validates: REQ-FUN.API.rest-gitlab-alignment

// Contract tests for planned endpoints: every route that is part of the
// target REST surface but not yet wired MUST return `501 Not Implemented` with
// the `x-vedo-status: planned` header and a JSON body containing
// `{"message":"Not implemented — planned for <milestone>","x_vedo_status":"planned"}`.
//
// When a task implements one of these routes, its entry is removed from
// `plannedStubPaths` and replaced by handler-level tests in the same change.

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// plannedStubPaths lists contract stubs that are still planned.
var plannedStubPaths = []struct {
	method string
	path   string
}{
	// Publishing (M11)
	{http.MethodGet, "/api/v1/projects/123/releases"},
	{http.MethodPost, "/api/v1/projects/123/releases"},
	{http.MethodGet, "/api/v1/projects/123/releases/rel-1"},
	{http.MethodGet, "/api/v1/projects/123/releases/rel-1/diff"},
	{http.MethodPost, "/api/v1/projects/123/releases/rel-1/doi"},
	{http.MethodGet, "/api/v1/projects/123/releases/rel-1/citation"},
	{http.MethodGet, "/api/v1/deployments"},
	{http.MethodGet, "/api/v1/deployments/dep-1"},
	{http.MethodGet, "/api/v1/projects/123/deployments"},

	// Merge requests / branches (M10)
	{http.MethodGet, "/api/v1/projects/123/merge_requests"},
	{http.MethodPost, "/api/v1/projects/123/merge_requests"},
	{http.MethodGet, "/api/v1/projects/123/protected_branches"},
	{http.MethodPost, "/api/v1/projects/123/protected_branches"},

	// Query experience (M6/M8)
	{http.MethodGet, "/api/v1/projects/123/introspection"},
	{http.MethodGet, "/api/v1/projects/123/saved_queries"},
	{http.MethodPost, "/api/v1/projects/123/saved_queries"},
	{http.MethodGet, "/api/v1/projects/123/saved_queries/q-1"},
	{http.MethodPut, "/api/v1/projects/123/saved_queries/q-1"},
	{http.MethodDelete, "/api/v1/projects/123/saved_queries/q-1"},
	{http.MethodPost, "/api/v1/user/queries/export"},
	{http.MethodGet, "/api/v1/user/queries/export/job-1"},
	{http.MethodGet, "/api/v1/user/queries/export/job-1/download"},

	// ABox operations (M8)
	{http.MethodGet, "/api/v1/projects/123/abox/individuals"},
	{http.MethodPost, "/api/v1/projects/123/abox/individuals"},
	{http.MethodGet, "/api/v1/projects/123/abox/search"},
	{http.MethodPost, "/api/v1/projects/123/abox/bulk_edit"},
	{http.MethodPost, "/api/v1/projects/123/abox/bulk_delete"},
	{http.MethodPost, "/api/v1/projects/123/abox/export_xlsx"},
	{http.MethodGet, "/api/v1/projects/123/abox/individuals/ind-1"},
	{http.MethodPut, "/api/v1/projects/123/abox/individuals/ind-1"},
	{http.MethodDelete, "/api/v1/projects/123/abox/individuals/ind-1"},
	{http.MethodGet, "/api/v1/projects/123/abox/individuals/ind-1/links"},

	// Social hub (M15)
	{http.MethodGet, "/api/v1/projects/123/star"},
	{http.MethodPost, "/api/v1/projects/123/star"},
	{http.MethodDelete, "/api/v1/projects/123/star"},
	{http.MethodGet, "/api/v1/projects/123/issues"},
	{http.MethodPost, "/api/v1/projects/123/issues"},
	{http.MethodGet, "/api/v1/projects/123/issues/issue-1"},
	{http.MethodGet, "/api/v1/projects/123/issue_templates"},
	{http.MethodGet, "/api/v1/public/profiles/alice"},
	{http.MethodGet, "/api/v1/public/profiles/alice/ontologies"},
	{http.MethodGet, "/api/v1/authors/alice/sponsorship_tiers"},
	{http.MethodPost, "/api/v1/authors/alice/sponsorships"},
	{http.MethodGet, "/api/v1/commissions"},
	{http.MethodPost, "/api/v1/commissions/com-1/payout"},

	// Agent capabilities (M16)
	{http.MethodGet, "/api/v1/projects/123/agent/sandboxes"},
	{http.MethodPost, "/api/v1/projects/123/agent/sandboxes"},
	{http.MethodGet, "/api/v1/projects/123/agent/sandboxes/sb-1"},
	{http.MethodPost, "/api/v1/projects/123/agent/sandboxes/sb-1/proposals"},
	{http.MethodPost, "/api/v1/projects/123/agent/sandboxes/sb-1/gate"},
	{http.MethodGet, "/api/v1/projects/123/agent/policy"},
	{http.MethodPut, "/api/v1/projects/123/agent/policy"},
	{http.MethodGet, "/api/v1/projects/123/agent/audit"},

	// MCP audit (M6/M16)
	{http.MethodGet, "/api/v1/audit/mcp"},
	{http.MethodGet, "/api/v1/audit/mcp/audit-1"},
	{http.MethodPost, "/api/v1/audit/mcp/export"},
}

// TestPlannedStub_AllPlannedRoutes_Return501WithPlannedBody verifies every
// planned stub returns 501, the x-vedo-status: planned header, and the
// contract JSON body.
func TestPlannedStub_AllPlannedRoutes_Return501WithPlannedBody(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	for _, tc := range plannedStubPaths {
		name := tc.method + "_" + tc.path
		t.Run(name, func(t *testing.T) {
			req := httptest.NewRequest(tc.method, tc.path, nil)
			req.Header.Set("Authorization", env.bearer(t, "user-1", []string{"Owner"}))
			w := httptest.NewRecorder()
			env.router.ServeHTTP(w, req)

			if w.Code != http.StatusNotImplemented {
				t.Fatalf("status = %d, want 501 (body=%s)", w.Code, w.Body.String())
			}
			if got := w.Header().Get("x-vedo-status"); got != "planned" {
				t.Errorf("x-vedo-status = %q, want %q", got, "planned")
			}
			var body map[string]string
			if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil {
				t.Fatalf("response body is not valid JSON: %v", err)
			}
			if body["x_vedo_status"] != "planned" {
				t.Errorf("body x_vedo_status = %q, want %q", body["x_vedo_status"], "planned")
			}
			if !strings.Contains(body["message"], "planned") {
				t.Errorf("body message = %q, want mention of 'planned'", body["message"])
			}
		})
	}
}
