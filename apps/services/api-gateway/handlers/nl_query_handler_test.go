package handlers

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

type fakeNLQueryService struct {
	policy         *ai_orchestrationv1.GetQueryPolicyResponse
	generated      *ai_orchestrationv1.GenerateQueryResponse
	generateCalled bool
	lastGenerate   *ai_orchestrationv1.GenerateQueryRequest
	lastPolicy     *ai_orchestrationv1.GetQueryPolicyRequest
}

func (f *fakeNLQueryService) GetQueryPolicy(_ context.Context, req *ai_orchestrationv1.GetQueryPolicyRequest) (*ai_orchestrationv1.GetQueryPolicyResponse, error) {
	f.lastPolicy = req
	if f.policy != nil {
		return f.policy, nil
	}
	return &ai_orchestrationv1.GetQueryPolicyResponse{Available: true, ExternalProvider: true, ExternalAllowed: true, ProviderName: "openai", DefaultProvider: "openai", Providers: []*ai_orchestrationv1.QueryProvider{{Id: "openai", Label: "OpenAI", External: true, IsDefault: true}}, MaxLength: 2000}, nil
}

func (f *fakeNLQueryService) GenerateQuery(_ context.Context, req *ai_orchestrationv1.GenerateQueryRequest) (*ai_orchestrationv1.GenerateQueryResponse, error) {
	f.generateCalled = true
	f.lastGenerate = req
	if f.generated != nil {
		return f.generated, nil
	}
	return &ai_orchestrationv1.GenerateQueryResponse{Query: "SELECT ?s WHERE { ?s ?p ?o }", Dialect: req.GetDialect(), ProviderName: "openai", ExternalProvider: true, TokensUsed: 12}, nil
}

func newNLTestRouter(service NLQueryService) *gin.Engine {
	gin.SetMode(gin.TestMode)
	resolver := func(_ context.Context, _, _ string) (string, string, string, bool) {
		return "proj-1", "ont-1", "public", true
	}
	h := NewNLQueryHandlerWithResolver(service, resolver)
	r := gin.New()
	r.GET("/api/v1/projects/:id/query/nl-policy", h.HandlePolicy)
	r.POST("/api/v1/projects/:id/query/generate", h.HandleGenerate)
	r.POST("/api/v1/projects/:id/query/nl-consent", h.HandleConsent)
	return r
}

func TestNLQueryPolicy_ReturnsProviderMetadata(t *testing.T) {
	// given: a policy endpoint backed by a configured external provider
	svc := &fakeNLQueryService{}
	r := newNLTestRouter(svc)
	req := httptest.NewRequest(http.MethodGet, "/api/v1/projects/proj-1/query/nl-policy", nil)
	rec := httptest.NewRecorder()

	// when: the policy is requested
	r.ServeHTTP(rec, req)

	// then: canonical ontology id and policy fields are returned
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	body := rec.Body.String()
	for _, want := range []string{`"external_provider":true`, `"provider_name":"openai"`, `"ontology_visibility":"public"`, `"max_length":2000`} {
		if !strings.Contains(body, want) {
			t.Errorf("body missing %s: %s", want, body)
		}
	}
	if svc.lastPolicy.GetOntologyId() != "ont-1" {
		t.Errorf("canonical ontology id = %q, want ont-1", svc.lastPolicy.GetOntologyId())
	}
}

func TestNLQueryGenerate_MissingConsent_RejectedBeforeAI(t *testing.T) {
	// given: an external provider and a generate request without consent
	svc := &fakeNLQueryService{}
	r := newNLTestRouter(svc)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/query/generate", bytes.NewBufferString(`{"query":"classes","dialect":"sparql"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-Id", "user-1")
	rec := httptest.NewRecorder()

	// when: the request is dispatched
	r.ServeHTTP(rec, req)

	// then: it is rejected before the AI service is called
	if rec.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403; body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "GATEWAY-NL-CONSENT-REQUIRED") {
		t.Errorf("body missing consent code: %s", rec.Body.String())
	}
	if svc.generateCalled {
		t.Fatal("GenerateQuery must not be called without consent")
	}
}

func TestNLQueryGenerate_TooLong_Returns400(t *testing.T) {
	// given: a question longer than the 2000-character limit
	svc := &fakeNLQueryService{policy: &ai_orchestrationv1.GetQueryPolicyResponse{Available: true, ExternalProvider: false, ProviderName: "local", MaxLength: 2000}}
	r := newNLTestRouter(svc)
	body := `{"query":"` + strings.Repeat("x", 2001) + `","dialect":"sparql","consent":true}`
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/query/generate", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()

	// when: the oversized request is dispatched
	r.ServeHTTP(rec, req)

	// then: it is rejected with the length error code
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(rec.Body.String(), "GATEWAY-NL-QUERY-TOO-LONG") {
		t.Errorf("body missing length code: %s", rec.Body.String())
	}
}

func TestNLQueryGenerate_WithConsent_CallsAIWithCanonicalOntology(t *testing.T) {
	// given: consenting request for an external provider
	svc := &fakeNLQueryService{}
	r := newNLTestRouter(svc)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/query/generate", bytes.NewBufferString(`{"query":"classes","dialect":"cypher","provider":"openai","consent":true}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-Id", "user-1")
	rec := httptest.NewRecorder()

	// when: the request is dispatched
	r.ServeHTTP(rec, req)

	// then: the AI service receives the canonical ontology id and provider
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	if !svc.generateCalled || svc.lastGenerate.GetOntologyId() != "ont-1" || svc.lastGenerate.GetProvider() != "openai" {
		t.Fatalf("unexpected generate request: %+v", svc.lastGenerate)
	}
	if !strings.Contains(rec.Body.String(), `"dialect":"cypher"`) {
		t.Errorf("body missing dialect: %s", rec.Body.String())
	}
}

func TestNLQueryConsent_RecordsDecision(t *testing.T) {
	// given: a consent decision for an external provider
	svc := &fakeNLQueryService{}
	r := newNLTestRouter(svc)
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/query/nl-consent", bytes.NewBufferString(`{"decision":"granted","provider_name":"openai"}`))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-User-Id", "user-1")
	rec := httptest.NewRecorder()

	// when: the decision is recorded
	r.ServeHTTP(rec, req)

	// then: it is acknowledged and no AI call is made
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	if svc.generateCalled {
		t.Fatal("consent endpoint must not invoke AI generation")
	}
}
