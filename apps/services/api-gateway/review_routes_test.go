package main

// Validates: REQ-FR-ui.experience.semantic-diff-review
// Validates: REQ-FR-ui.experience.merge-request-detail
// Validates: REQ-FR-ui.experience.merge-request-checks
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: ADR-DES.API.organization-rest-endpoints

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func assertPlannedStub(t *testing.T, method, path string) {
	t.Helper()
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)
	req := httptest.NewRequest(method, path, nil)
	req.Header.Set("Authorization", env.bearer(t, "user-1", []string{"Owner"}))
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)
	if w.Code != http.StatusNotImplemented {
		t.Errorf("%s %s status = %d, want 501 planned stub", method, path, w.Code)
	}
	if got := w.Header().Get("x-vedo-status"); got != "planned" {
		t.Errorf("%s %s x-vedo-status = %q, want planned", method, path, got)
	}
}

func TestMergeRequestRoutes_AreProxiedToVersioning(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)
	auth := env.bearer(t, "user-1", []string{"Owner"})

	routes := []struct{ method, path string }{
		{http.MethodGet, "/api/v1/merge_requests"},
		{http.MethodGet, "/api/v1/projects/p1/merge_requests"},
		{http.MethodPost, "/api/v1/projects/p1/merge_requests"},
		{http.MethodGet, "/api/v1/projects/p1/merge_requests/1"},
		{http.MethodGet, "/api/v1/projects/p1/merge_requests/1/checks"},
		{http.MethodPut, "/api/v1/projects/p1/merge_requests/1/merge"},
		{http.MethodGet, "/api/v1/projects/p1/merge_requests/1/notes"},
		{http.MethodPost, "/api/v1/projects/p1/merge_requests/1/notes"},
	}
	for _, r := range routes {
		t.Run(r.method+" "+r.path, func(t *testing.T) {
			req := httptest.NewRequest(r.method, r.path, nil)
			req.Header.Set("Authorization", auth)
			if r.method == http.MethodPut && r.path == "/api/v1/projects/p1/merge_requests/1/merge" {
				req.Header.Set("Idempotency-Key", "test-mr-merge-1")
			}
			w := httptest.NewRecorder()
			env.router.ServeHTTP(w, req)
			if w.Code != http.StatusOK {
				t.Errorf("%s %s status = %d, want 200 from versioning upstream (body=%s)", r.method, r.path, w.Code, w.Body.String())
			}
			if w.Header().Get("x-vedo-status") == "planned" {
				t.Errorf("%s %s still marked planned", r.method, r.path)
			}
		})
	}
}

func TestBranchMergeRoute_RemainsPlannedStub(t *testing.T) {
	assertPlannedStub(t, http.MethodPost, "/api/v1/projects/p1/repository/branches/merge")
}

func TestReviewRoutes_ValidationAndTags_AreRegisteredWithAuth(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// given: an authenticated session on the review endpoints
	auth := env.bearer(t, "user-1", []string{"Owner"})

	// when: tags are requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/versioning/tags?ontology_id=ont-1", nil)
	req.Header.Set("Authorization", auth)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: tags resolve to an explicit empty list (not 404)
	if w.Code != http.StatusOK {
		t.Fatalf("GET /versioning/tags status = %d, want 200", w.Code)
	}

	// when: project-scoped validation history is requested
	req = httptest.NewRequest(http.MethodGet, "/api/v1/projects/p1/repository/validation/history", nil)
	req.Header.Set("Authorization", auth)
	w = httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the route is registered (not GATEWAY-NOT-FOUND)
	if w.Code == http.StatusNotFound {
		t.Fatalf("validation history returned 404 — route not registered")
	}
	// when: project-scoped validation is requested (no live org/ontology upstream in unit env)
	req = httptest.NewRequest(http.MethodPost, "/api/v1/projects/p1/repository/validate", nil)
	req.Header.Set("Authorization", auth)
	w = httptest.NewRecorder()
	env.router.ServeHTTP(w, req)
	if w.Code == http.StatusNotFound || w.Code == http.StatusUnsupportedMediaType {
		t.Fatalf("project validate status = %d, want routed request (not 404/415)", w.Code)
	}
}

func TestProjectRoutes_AnonymousRequest_IsRejected(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// given: no Authorization header
	// when: the project route is requested anonymously
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/demo-project", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the auth boundary rejects the request before any resolution runs
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("anonymous project route status = %d, want 401", w.Code)
	}
}
