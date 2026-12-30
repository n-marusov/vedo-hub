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
