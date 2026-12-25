package main

// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestDocumentation_AnonymousReadSucceedsAndStripsPrefix(t *testing.T) {
	// given: an Antora docs upstream that records the requested path
	var seenPath string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte("<!doctype html><title>VEDO Core Docs</title>"))
	}))
	t.Cleanup(upstream.Close)
	t.Setenv("DOCS_ANTORA_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: an anonymous client requests a guide through the gateway
	req := httptest.NewRequest(http.MethodGet, "/api/v1/documentation/user-guide/", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the request is proxied without auth and the prefix is stripped
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if seenPath != "/user-guide/" {
		t.Errorf("upstream path = %q, want /user-guide/", seenPath)
	}
}

func TestDocumentation_RootRedirectsToTrailingSlash(t *testing.T) {
	// given: a docs upstream and a gateway with the docs proxy configured
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(upstream.Close)
	t.Setenv("DOCS_ANTORA_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: the docs root is requested without a trailing slash
	req := httptest.NewRequest(http.MethodGet, "/api/v1/documentation?from=help", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the browser is redirected so page-relative links stay under the prefix
	if w.Code != http.StatusPermanentRedirect {
		t.Fatalf("status = %d, want 308", w.Code)
	}
	if got := w.Header().Get("Location"); got != "/api/v1/documentation/?from=help" {
		t.Errorf("Location = %q, want /api/v1/documentation/?from=help", got)
	}
}

func TestDocumentation_StaticAssetPathIsProxied(t *testing.T) {
	// given: a docs upstream serving the UI stylesheet
	var seenPath string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		w.Header().Set("Content-Type", "text/css")
		_, _ = w.Write([]byte("body{}"))
	}))
	t.Cleanup(upstream.Close)
	t.Setenv("DOCS_ANTORA_URL", upstream.URL)
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	// when: the Antora UI asset is requested through the gateway
	req := httptest.NewRequest(http.MethodGet, "/api/v1/documentation/_/css/site.css", nil)
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	// then: the asset path is preserved and served
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
	if seenPath != "/_/css/site.css" {
		t.Errorf("upstream path = %q, want /_/css/site.css", seenPath)
	}
	if !strings.Contains(w.Body.String(), "body{}") {
		t.Errorf("body = %q, want CSS payload", w.Body.String())
	}
}
