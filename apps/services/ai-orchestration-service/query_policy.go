package main

import (
	"context"
	"os"
	"strings"

	"google.golang.org/grpc/metadata"

	"vedo-core/src/services/ai-orchestration-service/internal/middleware"
	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

const maxNLQueryLength = 2000

func queryVisibility(ctx context.Context) string {
	md, ok := metadata.FromIncomingContext(ctx)
	if ok {
		if values := md.Get("x-ontology-visibility"); len(values) > 0 && strings.TrimSpace(values[0]) != "" {
			return strings.ToLower(strings.TrimSpace(values[0]))
		}
	}
	return "private"
}

func providerIsLocal(name string) bool {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "ollama", "llama", "local-llm", "local", "":
		return true
	default:
		return false
	}
}

func configuredProviders() []*ai_orchestrationv1.QueryProvider {
	// Only the active provider is routable by GenerateQuery. Advertising
	// additional LLM_PROVIDERS_* names would offer choices that the service
	// cannot execute.
	current := strings.ToLower(strings.TrimSpace(os.Getenv("LLM_PROVIDER")))
	if current == "" {
		current = "local"
	}
	return []*ai_orchestrationv1.QueryProvider{{
		Id:        current,
		Label:     current,
		External:  !providerIsLocal(current),
		IsDefault: true,
	}}
}

func (s *AIOrchestrationService) GetQueryPolicy(ctx context.Context, req *ai_orchestrationv1.GetQueryPolicyRequest) (*ai_orchestrationv1.GetQueryPolicyResponse, error) {
	_ = req
	visibility := queryVisibility(ctx)
	providerType := middleware.GetProviderType()
	deployMode := middleware.GetDeployMode()
	providers := configuredProviders()
	current := "local"
	if len(providers) > 0 {
		current = providers[0].GetId()
	}
	external := deployMode == middleware.DeployModeSaaS &&
		(providerType == "external" || !providerIsLocal(current))
	allowed := middleware.EvaluatePolicy(deployMode, visibility, providerType, middleware.UserIsAdmin(ctx)).Allowed
	available := s.provider != nil &&
		!(deployMode == middleware.DeployModeAirGapped && providerType == "external")
	return &ai_orchestrationv1.GetQueryPolicyResponse{
		Available:          available,
		ExternalProvider:   external,
		ProviderName:       current,
		Providers:          providers,
		DefaultProvider:    current,
		OntologyVisibility: visibility,
		ExternalAllowed:    external && allowed,
		MaxLength:          maxNLQueryLength,
	}, nil
}
