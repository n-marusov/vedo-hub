package handlers

// Validates: US-team.comments.feed
// Validates: US-team.comments.visibility
//
// Canonical comment routing tests for the API Gateway comment handler.

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"
)

type recordingOntologyResolver struct {
	mapping map[string]string
	err     error

	mu     sync.Mutex
	rawIDs []string
	tokens []string
}

func (r *recordingOntologyResolver) ResolveOntologyID(_ context.Context, token, rawID string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rawIDs = append(r.rawIDs, rawID)
	r.tokens = append(r.tokens, token)
	if r.err != nil {
		return "", r.err
	}
	if mapped, ok := r.mapping[rawID]; ok {
		return mapped, nil
	}
	return rawID, nil
}

func commentTestRouter(handler *CommentHandler) *gin.Engine {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	api := r.Group("/api/v1")
	api.GET("/comments/count", handler.HandleCountComments)
	api.GET("/projects/:id/comments", handler.HandleListComments)
	api.POST("/projects/:id/comments", handler.HandleCreateComment)
	api.GET("/ontologies/:id/comments", handler.HandleListComments)
	api.POST("/ontologies/:id/comments", handler.HandleCreateComment)
	return r
}

type capturedCommentRequest struct {
	method      string
	path        string
	rawQuery    string
	entityQuery string
	body        []byte
	auth        string
	traceID     string
}

func newCommentUpstream(t *testing.T, status int, response string, capture *capturedCommentRequest) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		capture.method = r.Method
		capture.path = r.URL.Path
		capture.rawQuery = r.URL.RawQuery
		capture.entityQuery = r.URL.Query().Get("entity_id")
		capture.body = body
		capture.auth = r.Header.Get("Authorization")
		capture.traceID = r.Header.Get("X-Trace-Id")
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(response))
	}))
	t.Cleanup(server.Close)
	return server
}

func TestGivenProjectID_WhenListingComments_ThenCanonicalOntologyAndEntityAreForwarded(t *testing.T) {
	// given: a project id paired with an ontology id and an upstream recorder
	resolver := &recordingOntologyResolver{mapping: map[string]string{"proj-1": "onto-1"}}
	capture := &capturedCommentRequest{}
	upstream := newCommentUpstream(t, http.StatusOK, `{"comments":[],"total":0}`, capture)
	handler := NewCommentHandlerWithResolver(resolver, upstream.URL)
	router := commentTestRouter(handler)

	// when: comments are listed through the project-scoped route using the
	// project id as both path identifier and ontology-level entity id
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/comments?entity_id=proj-1&page_size=100", nil)
	req.Header.Set("Authorization", "Bearer owner-token")
	req.Header.Set("X-Trace-Id", "trace-1")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: the upstream receives the canonical ontology id and entity id
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if capture.method != http.MethodGet || capture.path != "/api/v1/ontologies/onto-1/comments" {
		t.Errorf("upstream = %s %s, want GET /api/v1/ontologies/onto-1/comments", capture.method, capture.path)
	}
	if capture.entityQuery != "onto-1" {
		t.Errorf("upstream entity_id = %q, want onto-1", capture.entityQuery)
	}
	if capture.auth != "Bearer owner-token" || capture.traceID != "trace-1" {
		t.Errorf("propagated headers auth=%q trace=%q", capture.auth, capture.traceID)
	}
	if len(resolver.rawIDs) != 1 || resolver.rawIDs[0] != "proj-1" {
		t.Errorf("resolver raw ids = %v, want [proj-1]", resolver.rawIDs)
	}
}

func TestGivenProjectAndOntologyIDs_WhenListingComments_ThenUpstreamReceivesSameCanonicalRequest(t *testing.T) {
	// given: one resolver that maps the project id to its paired ontology id
	resolver := &recordingOntologyResolver{mapping: map[string]string{"proj-1": "onto-1"}}
	captures := make([]capturedCommentRequest, 0, 2)
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		captures = append(captures, capturedCommentRequest{
			method:      r.Method,
			path:        r.URL.Path,
			entityQuery: r.URL.Query().Get("entity_id"),
		})
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"comments":[],"total":0}`))
	}))
	t.Cleanup(upstream.Close)
	handler := NewCommentHandlerWithResolver(resolver, upstream.URL)
	router := commentTestRouter(handler)

	// when: the same logical scope is queried by project id and by ontology id
	for _, id := range []string{"proj-1", "onto-1"} {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/ontologies/"+id+"/comments?entity_id="+id, nil)
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		if w.Code != http.StatusOK {
			t.Fatalf("id=%s status = %d, want 200 (body=%s)", id, w.Code, w.Body.String())
		}
	}

	// then: both requests hit the exact same canonical upstream resource
	if len(captures) != 2 {
		t.Fatalf("upstream calls = %d, want 2", len(captures))
	}
	if captures[0].method != captures[1].method || captures[0].path != captures[1].path || captures[0].entityQuery != captures[1].entityQuery {
		t.Errorf("canonical requests differ: project=%+v ontology=%+v", captures[0], captures[1])
	}
	if captures[0].path != "/api/v1/ontologies/onto-1/comments" || captures[0].entityQuery != "onto-1" {
		t.Errorf("canonical request = %s entity=%q, want /api/v1/ontologies/onto-1/comments entity=onto-1", captures[0].path, captures[0].entityQuery)
	}
}

func TestGivenProjectAlias_WhenCreatingComment_ThenBodyEntityIDIsCanonicalized(t *testing.T) {
	// given: a project id paired with an ontology id and a POST body using the alias
	resolver := &recordingOntologyResolver{mapping: map[string]string{"proj-1": "onto-1"}}
	capture := &capturedCommentRequest{}
	upstream := newCommentUpstream(t, http.StatusCreated, `{"id":"cmt-1","ontology_id":"onto-1"}`, capture)
	handler := NewCommentHandlerWithResolver(resolver, upstream.URL)
	router := commentTestRouter(handler)
	body := `{"entity_id":"proj-1","entity_type":"class","body":"Canonical comment"}`

	// when: the comment is created through the project-scoped route
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/comments", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: upstream receives the canonical ontology and entity id
	if w.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body=%s)", w.Code, w.Body.String())
	}
	if capture.path != "/api/v1/ontologies/onto-1/comments" {
		t.Errorf("upstream path = %q, want /api/v1/ontologies/onto-1/comments", capture.path)
	}
	var forwarded map[string]any
	if err := json.Unmarshal(capture.body, &forwarded); err != nil {
		t.Fatalf("decode forwarded body: %v (body=%s)", err, string(capture.body))
	}
	if forwarded["entity_id"] != "onto-1" {
		t.Errorf("forwarded entity_id = %v, want onto-1", forwarded["entity_id"])
	}
	if forwarded["body"] != "Canonical comment" || forwarded["entity_type"] != "class" {
		t.Errorf("forwarded payload = %v, want original body/entity_type", forwarded)
	}
}

func TestGivenProjectOntologyQueryAlias_WhenCountingComments_ThenCanonicalScopeIsForwarded(t *testing.T) {
	// given: a count request scoped by project id and ontology-level entity id
	resolver := &recordingOntologyResolver{mapping: map[string]string{"proj-1": "onto-1"}}
	capture := &capturedCommentRequest{}
	upstream := newCommentUpstream(t, http.StatusOK, `{"total":11}`, capture)
	handler := NewCommentHandlerWithResolver(resolver, upstream.URL)
	router := commentTestRouter(handler)

	// when: count is requested with ontology_id and entity_id set to the alias
	req := httptest.NewRequest(http.MethodGet, "/api/v1/comments/count?ontology_id=proj-1&entity_id=proj-1", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: upstream receives the canonical ontology and entity id
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
	if capture.path != "/api/v1/comments/count" {
		t.Errorf("upstream path = %q, want /api/v1/comments/count", capture.path)
	}
	if capture.rawQuery != "entity_id=onto-1&ontology_id=onto-1" {
		t.Errorf("upstream query = %q, want canonical ids", capture.rawQuery)
	}
	if w.Body.String() != `{"total":11}` {
		t.Errorf("body = %q, want passthrough count", w.Body.String())
	}
}

func TestGivenNoCountFilter_WhenCountingComments_ThenGlobalCountIsProxiedUnchanged(t *testing.T) {
	// given: a global count request
	resolver := &recordingOntologyResolver{mapping: map[string]string{}}
	capture := &capturedCommentRequest{}
	upstream := newCommentUpstream(t, http.StatusOK, `{"total":11}`, capture)
	handler := NewCommentHandlerWithResolver(resolver, upstream.URL)
	router := commentTestRouter(handler)

	// when: count is requested without any filter
	req := httptest.NewRequest(http.MethodGet, "/api/v1/comments/count", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: no resolver call is needed and the global total is returned
	if w.Code != http.StatusOK || w.Body.String() != `{"total":11}` {
		t.Fatalf("status=%d body=%q, want 200 total=11", w.Code, w.Body.String())
	}
	if len(resolver.rawIDs) != 0 {
		t.Errorf("resolver called with %v, want no resolution for global count", resolver.rawIDs)
	}
	if capture.path != "/api/v1/comments/count" || capture.rawQuery != "" {
		t.Errorf("upstream = %s?%s, want /api/v1/comments/count", capture.path, capture.rawQuery)
	}
}

func TestGivenUnknownProject_WhenListingComments_ThenReturns404Envelope(t *testing.T) {
	// given: a resolver that cannot find the target
	resolver := &recordingOntologyResolver{err: errValidationProjectNotFound}
	handler := NewCommentHandlerWithResolver(resolver, "http://127.0.0.1:1")
	router := commentTestRouter(handler)

	// when: comments are requested for the unknown identifier
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/missing/comments", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 404 envelope is returned
	if w.Code != http.StatusNotFound {
		t.Fatalf("status = %d, want 404 (body=%s)", w.Code, w.Body.String())
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Success || env.Error == nil || env.Error.Code != "PROJECT-NOT-FOUND" {
		t.Errorf("envelope = %+v, want PROJECT-NOT-FOUND", env)
	}
}

func TestGivenResolverFailure_WhenListingComments_ThenReturns503Envelope(t *testing.T) {
	// given: the org resolver is unavailable
	resolver := &recordingOntologyResolver{err: errors.New("connection refused")}
	handler := NewCommentHandlerWithResolver(resolver, "http://127.0.0.1:1")
	router := commentTestRouter(handler)

	// when: comments are requested
	req := httptest.NewRequest(http.MethodGet, "/api/v1/ontologies/proj-1/comments", nil)
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 503 envelope is returned
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503 (body=%s)", w.Code, w.Body.String())
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Error == nil || env.Error.Code != "COMMENTS-UNAVAILABLE" {
		t.Errorf("envelope = %+v, want COMMENTS-UNAVAILABLE", env)
	}
}

func TestGivenCommentingServiceUnavailable_WhenCreatingComment_ThenReturns503Envelope(t *testing.T) {
	// given: a resolver that succeeds but an unreachable commenting upstream
	resolver := &recordingOntologyResolver{mapping: map[string]string{"proj-1": "onto-1"}}
	handler := NewCommentHandlerWithResolver(resolver, "http://127.0.0.1:1")
	router := commentTestRouter(handler)

	// when: a comment is created
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/comments",
		strings.NewReader(`{"entity_id":"Commit","entity_type":"class","body":"hello"}`))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	router.ServeHTTP(w, req)

	// then: an explicit 503 envelope is returned
	if w.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503 (body=%s)", w.Code, w.Body.String())
	}
	env := decodeEnvelope(t, w.Body.Bytes())
	if env.Error == nil || env.Error.Code != "COMMENTS-UNAVAILABLE" {
		t.Errorf("envelope = %+v, want COMMENTS-UNAVAILABLE", env)
	}
}
