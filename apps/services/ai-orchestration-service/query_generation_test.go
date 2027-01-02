package main

import (
	"context"
	"strings"
	"testing"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/shared/llm"
	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

type queryTestProvider struct{ output string }

func (p *queryTestProvider) Complete(_ llm.Context, _ llm.Prompt) (llm.Completion, error) {
	return llm.Completion{Text: p.output, TokensUsed: 9}, nil
}

func (p *queryTestProvider) StreamComplete(_ llm.Context, _ llm.Prompt) (<-chan llm.Token, error) {
	ch := make(chan llm.Token)
	close(ch)
	return ch, nil
}

func TestGetQueryPolicy_OnPremise_ExternalProviderFalse(t *testing.T) {
	t.Setenv("DEPLOYMENT_MODE", "on-premise")
	t.Setenv("LLM_PROVIDER", "openai")
	svc := NewAIOrchestrationService(&queryTestProvider{}, nil)
	resp, err := svc.GetQueryPolicy(context.Background(), &ai_orchestrationv1.GetQueryPolicyRequest{OntologyId: "ont-1"})
	if err != nil {
		t.Fatalf("GetQueryPolicy error: %v", err)
	}
	if resp.GetExternalProvider() {
		t.Fatal("on-premise provider must not be reported as external")
	}
	if resp.GetMaxLength() != 2000 {
		t.Errorf("max_length = %d, want 2000", resp.GetMaxLength())
	}
}

func TestGetQueryPolicy_SaaSEmptyProvider_ReportsLocalAndNoExternal(t *testing.T) {
	t.Setenv("DEPLOYMENT_MODE", "saas")
	t.Setenv("LLM_PROVIDER", "ollama")
	svc := NewAIOrchestrationService(&queryTestProvider{}, nil)
	resp, err := svc.GetQueryPolicy(context.Background(), &ai_orchestrationv1.GetQueryPolicyRequest{OntologyId: "ont-1"})
	if err != nil {
		t.Fatalf("GetQueryPolicy error: %v", err)
	}
	if resp.GetExternalProvider() || resp.GetProviderName() != "ollama" {
		t.Errorf("policy = %+v, want local ollama provider", resp)
	}
}

func TestGenerateQuery_ValidReadOnlyQuery_Succeeds(t *testing.T) {
	t.Setenv("LLM_PROVIDER", "ollama")
	svc := NewAIOrchestrationService(&queryTestProvider{output: "```sparql\nSELECT ?s ?p ?o WHERE { ?s ?p ?o }\n```"}, nil)
	resp, err := svc.GenerateQuery(context.Background(), &ai_orchestrationv1.GenerateQueryRequest{
		OntologyId: "ont-1",
		Question:   "list triples",
		Dialect:    "sparql",
	})
	if err != nil {
		t.Fatalf("GenerateQuery error: %v", err)
	}
	if !strings.HasPrefix(resp.GetQuery(), "SELECT") || resp.GetDialect() != "sparql" {
		t.Errorf("unexpected response: %+v", resp)
	}
}

func TestGenerateQuery_OverLengthQuestion_ReturnsInvalidArgument(t *testing.T) {
	svc := NewAIOrchestrationService(&queryTestProvider{output: "SELECT ?s WHERE { ?s ?p ?o }"}, nil)
	_, err := svc.GenerateQuery(context.Background(), &ai_orchestrationv1.GenerateQueryRequest{
		OntologyId: "ont-1",
		Question:   strings.Repeat("x", 2001),
		Dialect:    "sparql",
	})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("code = %v, want InvalidArgument; err=%v", status.Code(err), err)
	}
}

func TestGeneratedQueryIsReadOnly_PrefixedSelectAndEntityNames_Allowed(t *testing.T) {
	queries := []struct {
		query   string
		dialect string
	}{
		{"PREFIX ex: <http://example.org/>\nSELECT ?s WHERE { ?s a ex:Address }", "sparql"},
		{"SELECT ?s WHERE { ?s a <http://vedo.dev/ontology/o#ServiceOrder> }", "sparql"},
		{"MATCH (n:Class) WHERE n.label = 'Asset' RETURN n LIMIT 10", "cypher"},
	}
	for _, tc := range queries {
		if !generatedQueryIsReadOnly(tc.query, tc.dialect) {
			t.Errorf("generatedQueryIsReadOnly(%q, %q) = false, want true", tc.query, tc.dialect)
		}
	}
}

func TestGeneratedQueryIsReadOnly_MutationsRejected(t *testing.T) {
	if generatedQueryIsReadOnly("MATCH (n) WHERE n.x < 5 SET n.y = 1 RETURN n", "cypher") {
		t.Error("Cypher SET after '<' must be rejected")
	}
	if generatedQueryIsReadOnly("PREFIX ex: <http://example.org/>\nINSERT DATA { ex:a ex:b ex:c }", "sparql") {
		t.Error("SPARQL INSERT with PREFIX must be rejected")
	}
}

func TestGetQueryPolicy_AdvertisesOnlyActiveProvider(t *testing.T) {
	t.Setenv("LLM_PROVIDER", "openai")
	t.Setenv("LLM_PROVIDERS_OLLAMA_BASE_URL", "http://localhost:11434/v1")
	t.Setenv("LLM_PROVIDERS_OLLAMA_MODEL", "llama3")
	svc := NewAIOrchestrationService(&queryTestProvider{}, nil)
	resp, err := svc.GetQueryPolicy(context.Background(), &ai_orchestrationv1.GetQueryPolicyRequest{OntologyId: "ont-1"})
	if err != nil {
		t.Fatalf("GetQueryPolicy error: %v", err)
	}
	if len(resp.GetProviders()) != 1 || resp.GetProviders()[0].GetId() != "openai" {
		t.Fatalf("providers = %+v, want only active openai provider", resp.GetProviders())
	}
}
