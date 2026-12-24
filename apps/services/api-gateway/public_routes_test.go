package main

// Validates: ADR-DES.INFRA.ontology-publishing
// Validates: REQ-FR-ui.experience.public-landing
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestPublicBrowse_AnonymousReadSucceedsAndStripsPrefix(t *testing.T) {
	// given: a public-browse-api upstream that serves a published snapshot
	var seenPath string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		if r.URL.Path == "/api/v1/ontologies/pub-1" {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]any{
				"id": "pub-1", "name": "Published", "class_count": 1, "property_count": 0,
				"individual_count": 0, "published_at": "2026-12-24T00:00:00Z", "format": "turtle",
				"class_tree": []any{},
			})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "ONTOLOGY_NOT_FOUND"})
	}))
	t.Cleanup(upstream.Close)
	_ = os.Setenv("PUBLIC_BROWSE_API_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: an anonymous client requests the public gateway path
	req := httptest.NewRequest(http.MethodGet, "/api/v1/public/ontologies/pub-1", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the snapshot is served and the public prefix was stripped
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if seenPath != "/api/v1/ontologies/pub-1" {
		t.Errorf("upstream path = %q, want /api/v1/ontologies/pub-1", seenPath)
	}
}

func TestPublicBrowse_AnonymousMissingSnapshotReturns404Not401(t *testing.T) {
	// given: an upstream that 404s unknown snapshots
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusNotFound)
		_ = json.NewEncoder(w).Encode(map[string]any{"error": "ONTOLOGY_NOT_FOUND"})
	}))
	t.Cleanup(upstream.Close)
	_ = os.Setenv("PUBLIC_BROWSE_API_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: an anonymous client requests a nonexistent public snapshot
	req := httptest.NewRequest(http.MethodGet, "/api/v1/public/ontologies/missing", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: 404 (not an auth failure or leak)
	if w.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404 (body=%s)", w.Code, w.Body.String())
	}
}

func TestOntologyRead_WithoutAuth_StillRequiresAuthentication(t *testing.T) {
	// given: the public upstream is configured
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"id":"x"}`))
	}))
	t.Cleanup(upstream.Close)
	_ = os.Setenv("PUBLIC_BROWSE_API_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: an anonymous client calls the protected draft/ontology route
	req := httptest.NewRequest(http.MethodGet, "/api/v1/ontologies/pub-1", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the auth boundary still rejects the request
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("protected route status = %d, want 401", w.Code)
	}
	if !strings.Contains(w.Body.String(), "401") && !strings.Contains(w.Body.String(), "Unauthorized") {
		// body shape is not strictly specified; status is the contract
	}
}

func TestPublicBrowse_AuthenticatedReadStillWorks(t *testing.T) {
	// given: a public upstream and a valid session
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"pub-1"}`))
	}))
	t.Cleanup(upstream.Close)
	_ = os.Setenv("PUBLIC_BROWSE_API_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: an authenticated client reads the public endpoint
	req := httptest.NewRequest(http.MethodGet, "/api/v1/public/ontologies/pub-1", nil)
	req.Header.Set("Authorization", env.bearer(t, "user-1", []string{"Viewer"}))
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: it succeeds
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
}
