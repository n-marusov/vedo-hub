package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"

	"vedo-core/src/services/ai-orchestration-service/internal/handler"
	"vedo-core/src/services/shared/llm"
	ai_orchestrationv1 "vedo-core/src/services/shared/proto/ai-orchestration/v1"
)

var (
	sparqlLeadingCommentRe = regexp.MustCompile(`(?is)^\s*(?:#[^\n]*(?:\n|$)\s*)*`)
	sparqlPrologueRe       = regexp.MustCompile(`(?is)^(?:(?:PREFIX\s+(?:[A-Za-z_][\w.-]*)?:\s*<[^>\s]*>|BASE\s*<[^>\s]*>)\s*(?:#[^\n]*(?:\n|$)\s*)*)+`)
)

func containsWholeWordFold(haystack, keyword string) bool {
	re := regexp.MustCompile(`(?i)\b` + regexp.QuoteMeta(keyword) + `\b`)
	return re.MatchString(haystack)
}

func hasIRITerminator(s string, start int) bool {
	for i := start; i < len(s); i++ {
		if s[i] == '>' {
			return i > start
		}
		if s[i] == ' ' || s[i] == '\t' || s[i] == '\n' || s[i] == '\r' || s[i] == '<' {
			return false
		}
	}
	return false
}

func stripSPARQLNoise(query string) string {
	var b strings.Builder
	inSingle, inDouble, inIRI := false, false, false
	escaped := false
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if escaped {
			escaped = false
			continue
		}
		if (inSingle || inDouble) && ch == '\\' {
			escaped = true
			continue
		}
		if inSingle {
			if ch == '\'' {
				inSingle = false
				b.WriteByte(' ')
			}
			continue
		}
		if inDouble {
			if ch == '"' {
				inDouble = false
				b.WriteByte(' ')
			}
			continue
		}
		if inIRI {
			if ch == '>' {
				inIRI = false
				b.WriteByte(' ')
			}
			continue
		}
		switch ch {
		case '\'':
			inSingle = true
		case '"':
			inDouble = true
		case '<':
			if hasIRITerminator(query, i+1) {
				inIRI = true
			} else {
				b.WriteByte(ch)
			}
		case '#':
			for i < len(query) && query[i] != '\n' {
				i++
			}
			if i < len(query) {
				b.WriteByte('\n')
			}
		default:
			b.WriteByte(ch)
		}
	}
	return b.String()
}

func stripCypherNoise(query string) string {
	var b strings.Builder
	var quote byte
	escaped := false
	for i := 0; i < len(query); i++ {
		ch := query[i]
		if quote != 0 {
			if escaped {
				escaped = false
				continue
			}
			if ch == '\\' {
				escaped = true
				continue
			}
			if ch == quote {
				quote = 0
				b.WriteByte(' ')
			}
			continue
		}
		switch {
		case ch == '\'' || ch == '"' || ch == '`':
			quote = ch
		case ch == '/' && i+1 < len(query) && query[i+1] == '/':
			for i < len(query) && query[i] != '\n' {
				i++
			}
			if i < len(query) {
				b.WriteByte('\n')
			}
		case ch == '/' && i+1 < len(query) && query[i+1] == '*':
			i += 2
			for i+1 < len(query) && !(query[i] == '*' && query[i+1] == '/') {
				i++
			}
			if i+1 < len(query) {
				i++
			}
			b.WriteByte(' ')
		default:
			b.WriteByte(ch)
		}
	}
	return b.String()
}

func generatedQueryIsReadOnly(query, dialect string) bool {
	query = strings.TrimSpace(query)
	if query == "" {
		return false
	}
	if dialect == "cypher" {
		upper := strings.ToUpper(strings.TrimSpace(stripCypherNoise(query)))
		if !strings.HasPrefix(upper, "MATCH") {
			return false
		}
		for _, keyword := range []string{"CREATE", "DELETE", "DETACH", "SET", "REMOVE", "MERGE", "CALL", "LOAD", "FOREACH", "DROP"} {
			if containsWholeWordFold(upper, keyword) {
				return false
			}
		}
		return true
	}

	probe := sparqlLeadingCommentRe.ReplaceAllString(strings.TrimPrefix(query, "\uFEFF"), "")
	probe = sparqlPrologueRe.ReplaceAllString(probe, "")
	probe = strings.ToUpper(strings.TrimSpace(probe))
	if !strings.HasPrefix(probe, "SELECT") && !strings.HasPrefix(probe, "ASK") &&
		!strings.HasPrefix(probe, "CONSTRUCT") && !strings.HasPrefix(probe, "DESCRIBE") {
		return false
	}
	body := strings.ToUpper(stripSPARQLNoise(query))
	for _, keyword := range []string{"INSERT", "DELETE", "LOAD", "CLEAR", "DROP", "ADD", "MOVE", "COPY", "CREATE"} {
		if containsWholeWordFold(body, keyword) {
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

func sanitizeSchemaTerm(value string) string {
	value = strings.TrimSpace(value)
	value = strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\r' || r == '\t':
			return ' '
		case r < 0x20:
			return -1
		default:
			return r
		}
	}, value)
	if runes := []rune(value); len(runes) > 120 {
		value = string(runes[:120])
	}
	return strings.ReplaceAll(value, "`", "'")
}

func schemaString(item map[string]any, key string) string {
	value, ok := item[key]
	if !ok || value == nil {
		return ""
	}
	return sanitizeSchemaTerm(fmt.Sprint(value))
}

func fetchSchemaItems(ctx context.Context, base, path, authorization string) []map[string]any {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+path, nil)
	if err != nil {
		return nil
	}
	if authorization != "" {
		req.Header.Set("Authorization", authorization)
	}
	resp, err := (&http.Client{Timeout: 2 * time.Second}).Do(req)
	if err != nil {
		slog.Warn("ai.query_generation.schema_fetch_failed", "path", path, "error", err)
		return nil
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		slog.Warn("ai.query_generation.schema_fetch_status", "path", path, "status", resp.StatusCode)
		return nil
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return nil
	}
	var payload struct {
		Items []map[string]any `json:"items"`
	}
	if err := json.Unmarshal(body, &payload); err != nil {
		return nil
	}
	return payload.Items
}

func (s *AIOrchestrationService) ontologyContext(ctx context.Context, ontologyID string) string {
	base := strings.TrimRight(strings.TrimSpace(os.Getenv("ONTOLOGY_SERVICE_URL")), "/")
	if base == "" || ontologyID == "" {
		return ""
	}
	authorization := ""
	if md, ok := metadata.FromIncomingContext(ctx); ok {
		if values := md.Get("authorization"); len(values) > 0 {
			authorization = values[0]
		}
	}
	escaped := url.PathEscape(ontologyID)
	classes := fetchSchemaItems(ctx, base, fmt.Sprintf("/api/v1/ontologies/%s/classes?per_page=50", escaped), authorization)
	properties := fetchSchemaItems(ctx, base, fmt.Sprintf("/api/v1/ontologies/%s/properties?per_page=50", escaped), authorization)
	var b strings.Builder
	if len(classes) > 0 {
		b.WriteString("Classes:\n")
		for i, item := range classes {
			if i >= 50 {
				break
			}
			id := schemaString(item, "id")
			if id == "" {
				continue
			}
			label := schemaString(item, "label")
			if label == "" {
				label = id
			}
			b.WriteString(fmt.Sprintf("- %s (%s)\n", id, label))
		}
	}
	if len(properties) > 0 {
		b.WriteString("Properties:\n")
		for i, item := range properties {
			if i >= 50 {
				break
			}
			id := schemaString(item, "id")
			if id == "" {
				continue
			}
			label := schemaString(item, "label")
			kind := schemaString(item, "property_type")
			if label == "" {
				label = id
			}
			if kind != "" {
				b.WriteString(fmt.Sprintf("- %s (%s, %s)\n", id, label, kind))
			} else {
				b.WriteString(fmt.Sprintf("- %s (%s)\n", id, label))
			}
		}
	}
	return b.String()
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
	systemPrompt := "You generate a single read-only " + strings.ToUpper(dialect) + " query for a VEDO ontology graph. Return only the query, without explanations or mutation statements."
	if schemaContext := s.ontologyContext(ctx, ontologyID); schemaContext != "" {
		systemPrompt += "\nOntology schema context (use only these identifiers):\n" + schemaContext
	}
	prompt := llm.Prompt{
		Messages: []llm.Message{
			{Role: llm.RoleSystem, Content: systemPrompt},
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
	if err := handler.ValidateLLMOutput(query); err != nil {
		return nil, status.Error(codes.InvalidArgument, "generated query failed output validation")
	}
	if !generatedQueryIsReadOnly(query, dialect) {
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
