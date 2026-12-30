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
	switch strings.ToLower(name) {
	case "ollama", "llama", "local-llm", "local", "stub", "":
		return true
	default:
		return false
	}
}

func configuredProviders() []*ai_orchestrationv1.QueryProvider {
	current := strings.ToLower(strings.TrimSpace(os.Getenv("LLM_PROVIDER")))
	if current == "" {
		current = "local"
	}
	seen := map[string]bool{}
	names := []string{current}
	for _, entry := range os.Environ() {
		key, _, ok := strings.Cut(entry, "=")
		if !ok {
			continue
		}
		prefix := "LLM_PROVIDERS_"
		if !strings.HasPrefix(key, prefix) {
			continue
		}
		rest := strings.TrimPrefix(key, prefix)
		name, _, ok := strings.Cut(rest, "_")
		if !ok {
			continue
		}
		name = strings.ToLower(name)
		if name != "" && !seen[name] && name != current {
			names = append(names, name)
		}
	}
	providers := make([]*ai_orchestrationv1.QueryProvider, 0, len(names))
	for i, name := range names {
		providers = append(providers, &ai_orchestrationv1.QueryProvider{
			Id:        name,
			Label:     name,
			External:  !providerIsLocal(name),
			IsDefault: i == 0,
		})
	}
	return providers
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
	allowed := middleware.EvaluatePolicy(deployMode, visibility, providerType, false).Allowed
	return &ai_orchestrationv1.GetQueryPolicyResponse{
		Available:          s.provider != nil,
		ExternalProvider:   external,
		ProviderName:       current,
		Providers:          providers,
		DefaultProvider:    current,
		OntologyVisibility: visibility,
		ExternalAllowed:    external && allowed,
		MaxLength:          maxNLQueryLength,
	}, nil
}
