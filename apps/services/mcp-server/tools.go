// @hlv:artifact mcp-tools implements ADR-DES.INTEGRATION.mcp-server-query-adoption
// @ctx: Read-only MCP tool surface. Every tool proxies to the API Gateway using
// the caller's Bearer token; there is no LLM client inside the MCP server.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
)

type toolSpec struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

type toolError struct {
	Code        int
	CodeName    string
	Message     string
	AuditStatus string
}

func (e *toolError) Error() string { return e.Message }

var allowedEntityTypes = map[string]bool{
	"class": true, "property": true, "individual": true, "annotation": true,
}

var forbiddenProposalOps = []string{"delete", "move", "rename", "constraint", "merge", "reasoning"}

var sparqlMutationPattern = regexp.MustCompile(`(?i)\b(INSERT|DELETE|DROP|CLEAR|LOAD|CREATE|ADD|COPY|MOVE|SET|BEGIN|COMMIT|ROLLBACK|SERVICE|USING)\b`)
var sparqlLimitPattern = regexp.MustCompile(`(?i)\bLIMIT\s+(\d+)`)
var sparqlReadStartPattern = regexp.MustCompile(`(?i)^\s*(PREFIX|BASE|SELECT|ASK|CONSTRUCT|DESCRIBE)\b`)

func toolDefinitions() []toolSpec {
	objSchema := func(required []string, props map[string]any) map[string]any {
		if required == nil {
			required = []string{}
		}
		return map[string]any{
			"type":                 "object",
			"properties":           props,
			"required":             required,
			"additionalProperties": false,
		}
	}
	projectRequired := func(extra map[string]any) map[string]any {
		props := map[string]any{
			"project_id": map[string]any{"type": "string", "description": "Project ID"},
			"branch":     map[string]any{"type": "string", "description": "Branch/ref binding"},
			"commit":     map[string]any{"type": "string", "description": "Commit binding"},
		}
		for k, v := range extra {
			props[k] = v
		}
		return objSchema([]string{"project_id"}, props)
	}

	tools := []toolSpec{
		{Name: "list_groups", Description: "List organization groups", InputSchema: objSchema(nil, map[string]any{"search": map[string]any{"type": "string"}})},
		{Name: "list_projects", Description: "List projects", InputSchema: objSchema(nil, map[string]any{"search": map[string]any{"type": "string"}})},
		{Name: "get_project", Description: "Get a project", InputSchema: objSchema([]string{"project_id"}, map[string]any{"project_id": map[string]any{"type": "string"}})},
		{Name: "list_classes", Description: "List ontology classes", InputSchema: projectRequired(nil)},
		{Name: "get_class", Description: "Get an ontology class", InputSchema: projectRequired(map[string]any{"class_id": map[string]any{"type": "string"}})},
		{Name: "list_properties", Description: "List ontology properties", InputSchema: projectRequired(nil)},
		{Name: "get_property", Description: "Get an ontology property", InputSchema: projectRequired(map[string]any{"property_id": map[string]any{"type": "string"}})},
		{Name: "search_ontology", Description: "Search classes and properties by text", InputSchema: projectRequired(map[string]any{"query": map[string]any{"type": "string"}})},
		{Name: "find_class", Description: "Find classes by label or id", InputSchema: projectRequired(map[string]any{"query": map[string]any{"type": "string"}})},
		{Name: "find_property", Description: "Find properties by label or id", InputSchema: projectRequired(map[string]any{"query": map[string]any{"type": "string"}})},
		{Name: "get_neighborhood", Description: "Get graph neighborhood of a class", InputSchema: projectRequired(map[string]any{"class_id": map[string]any{"type": "string"}})},
		{Name: "get_fragment", Description: "Get a scope-limited model fragment", InputSchema: projectRequired(nil)},
		{Name: "list_individuals", Description: "List individuals with optional class filter and search", InputSchema: projectRequired(map[string]any{"class_id": map[string]any{"type": "string"}, "q": map[string]any{"type": "string"}})},
		{Name: "get_individual", Description: "Get an individual by id", InputSchema: projectRequired(map[string]any{"individual_id": map[string]any{"type": "string"}})},
		{Name: "get_commit_history", Description: "List commits for a project branch", InputSchema: projectRequired(nil)},
		{Name: "get_semantic_diff", Description: "Get semantic diff for a commit", InputSchema: projectRequired(map[string]any{"sha": map[string]any{"type": "string"}})},
		{Name: "introspect_ontology", Description: "Load classes, properties, datatypes, relationship types and branch/commit binding", InputSchema: projectRequired(nil)},
		{Name: "check_proposal", Description: "Validate a create-only proposal against agent boundaries", InputSchema: objSchema([]string{"project_id", "entity_type", "payload"}, map[string]any{
			"project_id":  map[string]any{"type": "string"},
			"entity_type": map[string]any{"type": "string", "enum": []string{"class", "property", "individual", "annotation"}},
			"payload":     map[string]any{"type": "object"},
		})},
		{Name: "validate_rule", Description: "Validate a read-only SPARQL rule", InputSchema: objSchema([]string{"rule"}, map[string]any{"rule": map[string]any{"type": "string"}})},
		{Name: "run_sparql_readonly", Description: "Execute a read-only SPARQL query with mandatory LIMIT, timeout, and branch/commit binding", InputSchema: projectRequired(map[string]any{"query": map[string]any{"type": "string"}})},
	}
	return append(tools, proposalToolDefinitions()...)
}

func argString(args map[string]any, key string) string {
	if value, ok := args[key]; ok {
		if s, ok := value.(string); ok {
			return strings.TrimSpace(s)
		}
	}
	return ""
}

func requiredArg(args map[string]any, key string) (string, *toolError) {
	value := argString(args, key)
	if value == "" {
		return "", &toolError{
			Code: -32602, CodeName: "INVALID_PARAMS", AuditStatus: "error",
			Message: fmt.Sprintf("missing required argument: %s", key),
		}
	}
	return value, nil
}

func validateReadOnlySparql(query string, maxLimit int) (string, *toolError) {
	trimmed := strings.TrimSpace(query)
	if trimmed == "" {
		return "", &toolError{Code: -32602, CodeName: "INVALID_PARAMS", AuditStatus: "error", Message: "query is required"}
	}
	trimmed = strings.TrimRight(trimmed, "; \t\r\n")
	if !sparqlReadStartPattern.MatchString(trimmed) {
		return "", &toolError{Code: -32010, CodeName: "SPARQL_READONLY_VIOLATION", AuditStatus: "denied", Message: "Only read-only SPARQL queries (SELECT/ASK/CONSTRUCT/DESCRIBE) are allowed"}
	}
	if sparqlMutationPattern.MatchString(trimmed) {
		return "", &toolError{Code: -32010, CodeName: "SPARQL_READONLY_VIOLATION", AuditStatus: "denied", Message: "Mutating SPARQL operations are not allowed through MCP"}
	}
	if strings.Contains(trimmed, ";") {
		return "", &toolError{Code: -32010, CodeName: "SPARQL_READONLY_VIOLATION", AuditStatus: "denied", Message: "Multiple SPARQL statements are not allowed"}
	}
	if maxLimit <= 0 {
		maxLimit = 1000
	}
	if match := sparqlLimitPattern.FindStringSubmatch(trimmed); len(match) == 2 {
		n, err := strconv.Atoi(match[1])
		if err != nil || n <= 0 {
			return "", &toolError{Code: -32010, CodeName: "SPARQL_INVALID_LIMIT", AuditStatus: "error", Message: "LIMIT must be a positive integer"}
		}
		if n > maxLimit {
			trimmed = sparqlLimitPattern.ReplaceAllString(trimmed, fmt.Sprintf("LIMIT %d", maxLimit))
		}
		return trimmed, nil
	}
	return trimmed + fmt.Sprintf("\nLIMIT %d", minInt(100, maxLimit)), nil
}

func minInt(a, b int) int {
	if a < b {
		return a
	}
	return b
}

func checkProposal(args map[string]any) any {
	entityType := argString(args, "entity_type")
	reasons := make([]string, 0)
	if !allowedEntityTypes[entityType] {
		reasons = append(reasons, fmt.Sprintf("entity_type %q is not allowed; only create-only class/property/individual/annotation proposals are permitted", entityType))
	}
	payload, _ := args["payload"].(map[string]any)
	if payload == nil {
		payload = map[string]any{}
	}
	if allowedEntityTypes[entityType] {
		if _, scopeReasons := normalizeProposalPayload(entityType, payload); len(scopeReasons) > 0 {
			reasons = append(reasons, scopeReasons...)
		}
	}
	return map[string]any{"allowed": len(reasons) == 0, "reasons": reasons}
}

func validateRule(args map[string]any) any {
	rule := argString(args, "rule")
	errors := make([]string, 0)
	if rule == "" {
		errors = append(errors, "rule is required")
	} else {
		if _, err := validateReadOnlySparql(rule, 1000); err != nil {
			errors = append(errors, err.Message)
		}
	}
	return map[string]any{"valid": len(errors) == 0, "errors": errors}
}

type gatewayResult struct {
	StatusCode int
	Body       []byte
}

func (s *Server) gatewayCall(ctx context.Context, method, path, token, traceID, branch, commit string, body any) (*gatewayResult, error) {
	var reader io.Reader
	if body != nil {
		encoded, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		reader = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(s.gatewayURL, "/")+path, reader)
	if err != nil {
		return nil, err
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	req.Header.Set("X-Requested-With", "XMLHttpRequest")
	if traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	if branch != "" {
		req.Header.Set("X-Branch", branch)
	}
	if commit != "" {
		req.Header.Set("X-Commit-Id", commit)
	}
	resp, err := s.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	data, err := io.ReadAll(io.LimitReader(resp.Body, 4<<20))
	if err != nil {
		return nil, err
	}
	return &gatewayResult{StatusCode: resp.StatusCode, Body: data}, nil
}

func (s *Server) executeTool(ctx context.Context, name string, args map[string]any, token, traceID, branch, commit string) (any, *toolError) {
	projectID := argString(args, "project_id")
	ontologiesPath := func(suffix string) string {
		return "/api/v1/ontologies/" + url.PathEscape(projectID) + suffix
	}
	projectsPath := func(suffix string) string {
		return "/api/v1/projects/" + url.PathEscape(projectID) + suffix
	}

	switch name {
	case "list_groups":
		return s.callGateway(ctx, http.MethodGet, "/api/v1/groups", token, traceID, branch, commit, nil)
	case "list_projects":
		return s.callGateway(ctx, http.MethodGet, "/api/v1/projects", token, traceID, branch, commit, nil)
	case "get_project":
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		return s.callGateway(ctx, http.MethodGet, "/api/v1/projects/"+url.PathEscape(projectID), token, traceID, branch, commit, nil)
	case "list_classes":
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/classes?per_page=100"), token, traceID, branch, commit, nil)
	case "get_class":
		classID, err := requiredArg(args, "class_id")
		if err != nil {
			return nil, err
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/classes/"+url.PathEscape(classID)), token, traceID, branch, commit, nil)
	case "list_properties":
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/properties?per_page=100"), token, traceID, branch, commit, nil)
	case "get_property":
		propertyID, err := requiredArg(args, "property_id")
		if err != nil {
			return nil, err
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/properties/"+url.PathEscape(propertyID)), token, traceID, branch, commit, nil)
	case "search_ontology", "find_class":
		query := argString(args, "query")
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/classes?per_page=100&q="+url.QueryEscape(query)), token, traceID, branch, commit, nil)
	case "find_property":
		query := argString(args, "query")
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/properties?per_page=100&q="+url.QueryEscape(query)), token, traceID, branch, commit, nil)
	case "get_neighborhood":
		classID, err := requiredArg(args, "class_id")
		if err != nil {
			return nil, err
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/classes/"+url.PathEscape(classID)+"/neighborhood"), token, traceID, branch, commit, nil)
	case "get_fragment", "introspect_ontology":
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		return s.callGateway(ctx, http.MethodGet, projectsPath("/introspection?branch="+url.QueryEscape(defaultString(branch, "main"))), token, traceID, branch, commit, nil)
	case "list_individuals":
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		params := url.Values{}
		params.Set("per_page", "100")
		if classID := argString(args, "class_id"); classID != "" {
			params.Set("class_id", classID)
		}
		if q := argString(args, "q"); q != "" {
			params.Set("q", q)
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/individuals?"+params.Encode()), token, traceID, branch, commit, nil)
	case "get_individual":
		individualID, err := requiredArg(args, "individual_id")
		if err != nil {
			return nil, err
		}
		return s.callGateway(ctx, http.MethodGet, ontologiesPath("/individuals/"+url.PathEscape(individualID)), token, traceID, branch, commit, nil)
	case "get_commit_history":
		return s.getCommitHistory(ctx, args, token, traceID, branch, commit)
	case "create_sandbox":
		return s.executeCreateSandbox(ctx, args, token, traceID, branch, commit)
	case "create_proposal":
		return s.executeCreateProposal(ctx, args, token, traceID, branch, commit)
	case "create_merge_request":
		return s.executeCreateMergeRequest(ctx, args, token, traceID, branch, commit)
	case "get_semantic_diff":
		sha, err := requiredArg(args, "sha")
		if err != nil {
			return nil, err
		}
		if projectID == "" {
			return nil, missingArg("project_id")
		}
		return s.callGateway(ctx, http.MethodGet, projectsPath("/repository/commits/"+url.PathEscape(sha)+"/diff"), token, traceID, branch, commit, nil)
	case "check_proposal":
		return checkProposal(args), nil
	case "validate_rule":
		return validateRule(args), nil
	case "run_sparql_readonly":
		query := argString(args, "query")
		safeQuery, err := validateReadOnlySparql(query, s.maxLimit)
		if err != nil {
			return nil, err
		}
		return s.callGateway(ctx, http.MethodPost, "/api/v1/sparql", token, traceID, branch, commit, map[string]any{"query": safeQuery})
	default:
		return nil, &toolError{
			Code: -32601, CodeName: "TOOL_NOT_FOUND", AuditStatus: "denied",
			Message: "Unknown or disallowed MCP tool: " + name,
		}
	}
}

func missingArg(name string) *toolError {
	return &toolError{Code: -32602, CodeName: "INVALID_PARAMS", AuditStatus: "error", Message: "missing required argument: " + name}
}

func defaultString(value, fallback string) string {
	if value == "" {
		return fallback
	}
	return value
}

func (s *Server) callGateway(ctx context.Context, method, path, token, traceID, branch, commit string, body any) (any, *toolError) {
	result, err := s.gatewayCall(ctx, method, path, token, traceID, branch, commit, body)
	if err != nil {
		slogError("mcp.gateway.call_failed", "path", path, "error", err.Error(), "trace_id", traceID)
		return nil, &toolError{Code: -32001, CodeName: "UPSTREAM_UNAVAILABLE", AuditStatus: "error", Message: "API gateway request failed"}
	}
	if result.StatusCode >= 400 {
		status := "error"
		codeName := "UPSTREAM_ERROR"
		code := -32002
		if result.StatusCode == http.StatusUnauthorized || result.StatusCode == http.StatusForbidden {
			status = "denied"
			codeName = "UPSTREAM_DENIED"
			code = -32003
		}
		if upstreamCode := parseGatewayErrorCode(result.Body); upstreamCode != "" {
			codeName = upstreamCode
		}
		return nil, &toolError{
			Code: code, CodeName: codeName, AuditStatus: status,
			Message: fmt.Sprintf("gateway returned %d: %s", result.StatusCode, TruncateResponse(string(result.Body))),
		}
	}
	var parsed any
	if err := json.Unmarshal(result.Body, &parsed); err != nil {
		return string(result.Body), nil
	}
	return parsed, nil
}
