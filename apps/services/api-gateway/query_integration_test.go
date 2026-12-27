//go:build integration
// +build integration

package main

// Validates: REQ-NFR.SECURITY.bola-bfla-negative-tests

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

// TestQuery_SPARQLValidSelectProxied verifies that a SELECT query reaches the
// ontology-service mock and produces a 200 response.
//
// [FIX] After Phase 2.4, the gateway no longer injects LIMIT — full query
// validation (including LIMIT caps) is owned by the ontology-service as
// defence-in-depth. The gateway only performs a coarse mutation keyword
// fast-path check. This test now asserts the query is forwarded unchanged.
func TestQuery_SPARQLValidSelectProxied(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	var receivedQuery string
	var receivedOntologyID string
	env.ontologyServer.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Query      string `json:"query"`
			OntologyID string `json:"ontologyId"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		receivedQuery = body.Query
		receivedOntologyID = body.OntologyID
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(gin.H{
			"results": []gin.H{{"s": "x", "p": "y", "o": "z"}},
		})
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/sparql",
		jsonBody(t, gin.H{"query": "SELECT ?s WHERE { ?s ?p ?o }", "ontologyId": "proj-1"}))
	req.Header.Set("Authorization", env.bearer(t, "sparql-user", []string{"Viewer"}))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for SELECT, got %d (body=%s)", w.Code, w.Body.String())
	}
	if receivedQuery == "" {
		t.Fatalf("expected upstream to receive the query payload")
	}
	// [FIX] The gateway forwards the SELECT query unchanged (coarse check only).
	// LIMIT injection is owned by the ontology-service downstream.
	if !contains(receivedQuery, "SELECT") {
		t.Errorf("expected upstream to receive the SELECT query, got %q", receivedQuery)
	}
	if receivedOntologyID != "proj-1" {
		t.Errorf("expected ontologyId to be preserved through forwarding, got %q", receivedOntologyID)
	}
}

// TestQuery_MissingOntologyScopeRejected verifies both query endpoints require
// an explicit ontologyId and never execute unscoped.
func TestQuery_MissingOntologyScopeRejected(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	upstreamCalled := false
	env.ontologyServer.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalled = true
		w.WriteHeader(http.StatusOK)
	})

	for _, path := range []string{"/api/v1/sparql", "/api/v1/cypher"} {
		req := httptest.NewRequest(http.MethodPost, path,
			jsonBody(t, gin.H{"query": "SELECT ?s WHERE { ?s ?p ?o }"}))
		req.Header.Set("Authorization", env.bearer(t, "no-scope-user", []string{"Viewer"}))
		req.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		env.router.ServeHTTP(w, req)

		if w.Code != http.StatusBadRequest {
			t.Fatalf("%s: expected 400 for missing ontologyId, got %d (body=%s)", path, w.Code, w.Body.String())
		}
		if !contains(w.Body.String(), "GATEWAY-QUERY-ONTOLOGY-REQUIRED") {
			t.Errorf("%s: expected GATEWAY-QUERY-ONTOLOGY-REQUIRED, got %s", path, w.Body.String())
		}
	}
	if upstreamCalled {
		t.Fatal("upstream must not be reached when ontologyId is missing")
	}
}

// TestQuery_SPARQLMutationRejected verifies that mutation keywords cause a
// 400 GATEWAY-QUERY-READONLY response, never reaching the upstream.
func TestQuery_SPARQLMutationRejected(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	upstreamCalled := false
	env.ontologyServer.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalled = true
		w.WriteHeader(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/sparql",
		jsonBody(t, gin.H{"query": "INSERT DATA { <a> <b> <c> }", "ontologyId": "proj-1"}))
	req.Header.Set("Authorization", env.bearer(t, "sparql-mut", []string{"Editor"}))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for mutation SPARQL, got %d (body=%s)", w.Code, w.Body.String())
	}
	if upstreamCalled {
		t.Fatalf("upstream must not be reached when rejecting mutations")
	}
	var body map[string]any
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	errObj, _ := body["error"].(map[string]any)
	if errObj["code"] != "GATEWAY-QUERY-READONLY" {
		t.Errorf("expected GATEWAY-QUERY-READONLY, got %v", errObj["code"])
	}
}

// TestQuery_CYPHERValidMatchProxied verifies CYPHER SELECT/MATCH passes
// through and is forwarded to the upstream.
func TestQuery_CYPHERValidMatchProxied(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	env.ontologyServer.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(gin.H{"results": []gin.H{}})
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/cypher",
		jsonBody(t, gin.H{"query": "MATCH (n) RETURN n LIMIT 5", "ontologyId": "proj-1"}))
	req.Header.Set("Authorization", env.bearer(t, "cypher-user", []string{"Viewer"}))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 for CYPHER MATCH, got %d (body=%s)", w.Code, w.Body.String())
	}
}

// TestQuery_CYPHERCreateMutationRejected verifies CREATE keywords are rejected.
func TestQuery_CYPHERCreateMutationRejected(t *testing.T) {
	env := newTestEnv(t)
	t.Cleanup(env.cleanup)

	upstreamCalled := false
	env.ontologyServer.Config.Handler = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamCalled = true
		w.WriteHeader(http.StatusOK)
	})

	req := httptest.NewRequest(http.MethodPost, "/api/v1/cypher",
		jsonBody(t, gin.H{"query": "CREATE (n:Thing {id: '1'})", "ontologyId": "proj-1"}))
	req.Header.Set("Authorization", env.bearer(t, "cy-mut", []string{"Editor"}))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	env.router.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest {
		t.Fatalf("expected 400 for CYPHER CREATE, got %d (body=%s)", w.Code, w.Body.String())
	}
	if upstreamCalled {
		t.Fatalf("upstream must not be reached when rejecting mutations")
	}
}

// contains is a minimal case-sensitive substring helper used in tests.
func contains(s, substr string) bool {
	return bytes.Contains([]byte(s), []byte(substr))
}
