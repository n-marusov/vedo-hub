// Validates: REQ-NFR.SECURITY.bola-bfla-negative-tests
// Validates: US-browse.search.execute-sparql-query
// Validates: specs/known-issues.md KI-075
package handlers

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
)

// [MissingOntologyId]_[HandleSPARQL]_[Returns400]
func TestQueryHandler_MissingOntologyID_Returns400(t *testing.T) {
	// given: a query handler and a request without any ontology scope
	gin.SetMode(gin.TestMode)
	router := gin.New()
	handler := NewQueryHandler(nil, 1000, nil)
	router.POST("/api/v1/sparql", handler.HandleSPARQL)

	// when: the query is submitted without ontologyId/ontology_id
	req := httptest.NewRequest(http.MethodPost, "/api/v1/sparql",
		bytes.NewBufferString(`{"query":"SELECT ?s WHERE { ?s ?p ?o }"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 400 GATEWAY-QUERY-ONTOLOGY-REQUIRED
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte(QueryOntologyRequiredCode)) {
		t.Fatalf("body missing %s: %s", QueryOntologyRequiredCode, rec.Body.String())
	}
}

// [LegacyOntologyIdAlias]_[QueryRequest]_[ResolvesScope]
func TestQueryRequest_LegacyOntologyIDAlias_ResolvesScope(t *testing.T) {
	// given: requests using camelCase and legacy snake_case fields
	camel := QueryRequest{OntologyID: "ont-camel"}
	snake := QueryRequest{OntologyIDSnake: "ont-snake"}
	preferred := QueryRequest{OntologyID: "ont-camel", OntologyIDSnake: "ont-snake"}

	// when/then: camelCase wins and the legacy alias is accepted
	if got := camel.requestedOntologyID(); got != "ont-camel" {
		t.Fatalf("camel = %q, want ont-camel", got)
	}
	if got := snake.requestedOntologyID(); got != "ont-snake" {
		t.Fatalf("snake = %q, want ont-snake", got)
	}
	if got := preferred.requestedOntologyID(); got != "ont-camel" {
		t.Fatalf("preferred = %q, want ont-camel", got)
	}
}

// [MissingQueryScope]_[RequireQueryObjectAccess]_[Returns400]
func TestQueryObjectAccess_MissingTarget_Returns400(t *testing.T) {
	// given: the query object-auth middleware and a body without ontologyId
	gin.SetMode(gin.TestMode)
	router := gin.New()
	reached := false
	router.POST("/api/v1/sparql",
		RequireQueryObjectAccess(nil),
		func(c *gin.Context) { reached = true; c.Status(http.StatusOK) },
	)

	// when: the request omits the ontology scope
	req := httptest.NewRequest(http.MethodPost, "/api/v1/sparql",
		bytes.NewBufferString(`{"query":"SELECT ?s WHERE { ?s ?p ?o }"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: 400 and the downstream handler is not reached
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
	}
	if !bytes.Contains(rec.Body.Bytes(), []byte(QueryOntologyRequiredCode)) {
		t.Fatalf("body missing %s: %s", QueryOntologyRequiredCode, rec.Body.String())
	}
	if reached {
		t.Fatal("downstream query handler must not be reached without scope")
	}
}

// [ForeignQueryScope]_[RequireQueryObjectAccess]_[Returns403Never404]
func TestQueryObjectAccess_ForeignTarget_Returns403(t *testing.T) {
	// given: a target that cannot be resolved/authorized (nil org client)
	gin.SetMode(gin.TestMode)
	router := gin.New()
	router.POST("/api/v1/sparql", RequireQueryObjectAccess(nil), func(c *gin.Context) {
		c.Status(http.StatusOK)
	})

	// when: a scoped query is submitted by an unauthenticated/foreign caller
	req := httptest.NewRequest(http.MethodPost, "/api/v1/sparql",
		bytes.NewBufferString(`{"query":"SELECT ?s WHERE { ?s ?p ?o }","ontologyId":"foreign-ont"}`))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)

	// then: BOLA policy returns 403 (never 404)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403; body=%s", rec.Code, rec.Body.String())
	}
}
