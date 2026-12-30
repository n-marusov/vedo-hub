package main

import (
	"context"
	"os"
	"strings"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/ai-orchestration-service/internal/handler"
	"vedo-core/src/services/shared/llm"
	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

func generatedQueryIsReadOnly(query, dialect string) bool {
	upper := strings.ToUpper(strings.TrimSpace(query))
	if dialect == "cypher" {
		if !strings.HasPrefix(upper, "MATCH") {
			return false
		}
		for _, keyword := range []string{"CREATE", "DELETE", "SET", "REMOVE", "MERGE"} {
			if strings.Contains(upper, keyword) {
				return false
			}
		}
		return true
	}
	if !strings.HasPrefix(upper, "SELECT") && !strings.HasPrefix(upper, "ASK") &&
		!strings.HasPrefix(upper, "CONSTRUCT") && !strings.HasPrefix(upper, "DESCRIBE") {
		return false
	}
	for _, keyword := range []string{"INSERT", "DELETE", "LOAD", "CLEAR", "DROP", "ADD", "MOVE", "COPY", "CREATE"} {
		if strings.Contains(upper, keyword) {
			return false
		}
	}
	return true
}

func normalizeGeneratedQuery(raw string) string {
	query := strings.TrimSpace(raw)
	if strings.HasPrefix(query, "```") {
		if nl := strings.Index(query, "\n"); nl >= 0 {
			query = query[nl+1:]
		}
		if end := strings.LastIndex(query, "```"); end >= 0 {
			query = query[:end]
		}
		query = strings.TrimSpace(query)
	}
	return query
}

func (s *AIOrchestrationService) GenerateQuery(ctx context.Context, req *ai_orchestrationv1.GenerateQueryRequest) (*ai_orchestrationv1.GenerateQueryResponse, error) {
	ontologyID := strings.TrimSpace(req.GetOntologyId())
	question := strings.TrimSpace(req.GetQuestion())
	dialect := strings.ToLower(strings.TrimSpace(req.GetDialect()))
	if ontologyID == "" {
		return nil, status.Error(codes.InvalidArgument, "ontology_id is required")
	}
	if question == "" {
		return nil, status.Error(codes.InvalidArgument, "question cannot be empty")
	}
	if utf8.RuneCountInString(question) > maxNLQueryLength {
		return nil, status.Error(codes.InvalidArgument, "question exceeds maximum length of 2000 characters")
	}
	if dialect != "sparql" && dialect != "cypher" {
		return nil, status.Error(codes.InvalidArgument, "dialect must be sparql or cypher")
	}
	if s.provider == nil {
		return nil, status.Error(codes.Unavailable, "LLM provider is not configured")
	}
	configured := strings.ToLower(strings.TrimSpace(os.Getenv("LLM_PROVIDER")))
	if configured == "" {
		configured = "local"
	}
	providerName := configured
	if requested := strings.ToLower(strings.TrimSpace(req.GetProvider())); requested != "" {
		if requested != configured {
			return nil, status.Error(codes.InvalidArgument, "requested provider is not configured")
		}
		providerName = requested
	}
	safeQuestion := handler.SanitizeLLMInput(question)
	prompt := llm.Prompt{
		Messages: []llm.Message{
			{Role: llm.RoleSystem, Content: "You generate a single read-only " + strings.ToUpper(dialect) + " query for a VEDO ontology graph. Return only the query, without explanations or mutation statements."},
			{Role: llm.RoleUser, Content: safeQuestion},
		},
		Temperature: 0.1,
		MaxTokens:   1024,
	}
	if req.GetModel() != "" {
		prompt.Model = req.GetModel()
	}
	completion, err := s.provider.Complete(llm.Context{BaseCtx: ctx, TraceID: req.GetTraceId(), MaxRetries: 2}, prompt)
	if err != nil {
		return nil, status.Error(codes.Internal, "LLM query generation failed")
	}
	query := normalizeGeneratedQuery(completion.Text)
	if query == "" || !generatedQueryIsReadOnly(query, dialect) {
		return nil, status.Error(codes.InvalidArgument, "generated query is not read-only "+dialect)
	}
	external := !providerIsLocal(providerName)
	return &ai_orchestrationv1.GenerateQueryResponse{
		Query:            query,
		Dialect:          dialect,
		ProviderName:     providerName,
		ExternalProvider: external,
		TokensUsed:       int32(completion.TokensUsed),
	}, nil
}
