// @hlv:artifact mcp-proposal-tools implements REQ-FR-agent.assist.propose-changes
// @ctx: Create-only proposal tools for the MCP server. Every executor is a thin
// proxy to the API Gateway; capability gating and audit happen in rpc.go.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"sort"
	"strings"
)

// proposalToolDefinitions returns the three create-only proposal tools.
func proposalToolDefinitions() []toolSpec {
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
	return []toolSpec{
		{
			Name:        "create_sandbox",
			Description: "Create an agent sandbox bound to branches/{client}/{name}",
			InputSchema: objSchema([]string{"project_id", "name"}, map[string]any{
				"project_id": map[string]any{"type": "string", "description": "Project ID"},
				"name":       map[string]any{"type": "string", "description": "Sandbox name"},
			}),
		},
		{
			Name:        "create_proposal",
			Description: "Create a create-only entity proposal on an agent sandbox branch",
			InputSchema: objSchema([]string{"project_id", "sandbox_id", "entity_type", "payload"}, map[string]any{
				"project_id":  map[string]any{"type": "string", "description": "Project ID"},
				"sandbox_id":  map[string]any{"type": "string", "description": "Sandbox ID"},
				"entity_type": map[string]any{"type": "string", "enum": []string{"class", "property", "individual", "annotation"}},
				"payload":     map[string]any{"type": "object", "description": "Create-only entity payload"},
			}),
		},
		{
			Name:        "create_merge_request",
			Description: "Open a merge request from the agent branch into main",
			InputSchema: objSchema([]string{"project_id", "source_branch", "title"}, map[string]any{
				"project_id":    map[string]any{"type": "string", "description": "Project ID"},
				"source_branch": map[string]any{"type": "string", "description": "Source branch under branches/{client}/"},
				"title":         map[string]any{"type": "string", "description": "Merge request title"},
				"target_branch": map[string]any{"type": "string", "description": "Target branch (default: main)"},
				"description":   map[string]any{"type": "string", "description": "Merge request description"},
			}),
		},
	}
}

// allowedProposalFields mirrors the gateway's strict per-entity allowlist.
var allowedProposalFields = map[string]map[string]bool{
	"class": {
		"id": true, "label": true, "name": true, "comment": true, "parent": true, "parents": true,
	},
	"property": {
		"id": true, "label": true, "name": true, "comment": true, "property_type": true,
		"domain": true, "domains": true, "range": true, "ranges": true,
		"xsd_type": true, "characteristics": true, "annotations": true,
	},
	"individual": {
		"id": true, "label": true, "comment": true, "class": true, "class_id": true,
		"literal_values": true, "reference_values": true,
	},
	"annotation": {
		"target": true, "target_id": true, "property_iri": true, "value": true, "text": true,
	},
}

func isForbiddenProposalOp(key string) bool {
	for _, op := range forbiddenProposalOps {
		if op == key {
			return true
		}
	}
	return false
}

// normalizeProposalPayload normalizes scalar/array aliases and reports
// forbidden operations and fields outside the strict per-entity allowlist.
func normalizeProposalPayload(entityType string, payload map[string]any) (map[string]any, []string) {
	normalized := make(map[string]any, len(payload))
	for key, value := range payload {
		normalized[key] = value
	}
	reasons := make([]string, 0)
	for _, op := range forbiddenProposalOps {
		if _, exists := payload[op]; exists {
			reasons = append(reasons, fmt.Sprintf("operation %q is outside agent create-only scope", op))
		}
	}
	allowed := allowedProposalFields[entityType]
	unknown := make([]string, 0)
	for key := range payload {
		if isForbiddenProposalOp(key) {
			continue
		}
		if allowed == nil || !allowed[key] {
			unknown = append(unknown, key)
		}
	}
	sort.Strings(unknown)
	for _, key := range unknown {
		reasons = append(reasons, fmt.Sprintf("field %q is not allowed for %s proposals", key, entityType))
	}

	normalizeArrayAlias := func(singular, plural string) {
		if raw, ok := normalized[singular]; ok {
			delete(normalized, singular)
			if _, hasPlural := normalized[plural]; !hasPlural {
				normalized[plural] = toAnySlice(raw)
			}
		}
		if raw, ok := normalized[plural]; ok {
			normalized[plural] = toAnySlice(raw)
		}
	}
	normalizeArrayAlias("parent", "parents")
	normalizeArrayAlias("domain", "domains")
	normalizeArrayAlias("range", "ranges")

	if _, ok := normalized["class_id"]; !ok {
		if classRef, ok := normalized["class"]; ok {
			normalized["class_id"] = classRef
		}
	}
	if _, ok := normalized["target_id"]; !ok {
		if target, ok := normalized["target"]; ok {
			normalized["target_id"] = target
		}
	}
	if _, ok := normalized["value"]; !ok {
		if text, ok := normalized["text"]; ok {
			normalized["value"] = text
		}
	}
	if _, ok := normalized["label"]; !ok {
		if name, ok := normalized["name"]; ok {
			normalized["label"] = name
		}
	}
	reasons = append(reasons, proposalStructureReasons(entityType, normalized)...)
	return normalized, reasons
}

func nonEmptyString(value any) bool {
	s, ok := value.(string)
	return ok && strings.TrimSpace(s) != ""
}

func nonEmptyArray(value any) bool {
	switch typed := value.(type) {
	case []any:
		return len(typed) > 0
	case []string:
		return len(typed) > 0
	default:
		return false
	}
}

// proposalStructureReasons validates the create-only structural contract on the
// normalized payload so invalid entities are rejected before any gateway call.
func proposalStructureReasons(entityType string, normalized map[string]any) []string {
	reasons := make([]string, 0)
	switch entityType {
	case "class", "property":
		if !nonEmptyString(normalized["id"]) {
			reasons = append(reasons, "proposal requires id")
		}
		if !nonEmptyString(normalized["label"]) {
			reasons = append(reasons, "proposal requires label/name")
		}
		if entityType == "property" && !nonEmptyArray(normalized["domains"]) {
			reasons = append(reasons, "property proposal requires domain")
		}
	case "individual":
		if !nonEmptyString(normalized["label"]) {
			reasons = append(reasons, "individual proposal requires label")
		}
		if !nonEmptyString(normalized["class_id"]) {
			reasons = append(reasons, "individual proposal requires class_id")
		}
	case "annotation":
		if !nonEmptyString(normalized["target_id"]) {
			reasons = append(reasons, "annotation proposal requires target_id")
		}
		if !nonEmptyString(normalized["property_iri"]) {
			reasons = append(reasons, "annotation proposal requires property_iri")
		}
		if !nonEmptyString(normalized["value"]) {
			reasons = append(reasons, "annotation proposal requires value")
		}
	}
	return reasons
}

func toAnySlice(value any) []any {
	switch typed := value.(type) {
	case []any:
		return typed
	case []string:
		out := make([]any, 0, len(typed))
		for _, item := range typed {
			out = append(out, item)
		}
		return out
	case nil:
		return []any{}
	default:
		return []any{typed}
	}
}

// enforceNamespace rejects machine MR calls whose source_branch sits outside
// the caller's branches/{client}/ namespace before any gateway call.
func (s *Server) enforceNamespace(claims tokenClaims, toolName string, args map[string]any, traceID string) *toolError {
	if toolName != "create_merge_request" || claims.isHuman() {
		return nil
	}
	sourceBranch := argString(args, "source_branch")
	prefix := "branches/" + claims.ClientID + "/"
	if claims.ClientID == "" || !strings.HasPrefix(sourceBranch, prefix) {
		slog.Warn("mcp.namespace.denied",
			"tool", toolName,
			"user_id", claims.UserID,
			"client_id", claims.ClientID,
			"trace_id", traceID,
		)
		return &toolError{
			Code:        -32003,
			CodeName:    "AGENT-BRANCH-NAMESPACE-VIOLATION",
			AuditStatus: "denied",
			Message:     "source_branch must be within " + prefix,
		}
	}
	return nil
}

func (s *Server) executeCreateSandbox(ctx context.Context, args map[string]any, token, traceID, branch, commit string) (any, *toolError) {
	projectID, toolErr := requiredArg(args, "project_id")
	if toolErr != nil {
		return nil, toolErr
	}
	name, toolErr := requiredArg(args, "name")
	if toolErr != nil {
		return nil, toolErr
	}
	path := "/api/v1/projects/" + url.PathEscape(projectID) + "/agent/sandboxes"
	return s.callGateway(ctx, http.MethodPost, path, token, traceID, branch, commit, map[string]any{"name": name})
}

func (s *Server) executeCreateProposal(ctx context.Context, args map[string]any, token, traceID, branch, commit string) (any, *toolError) {
	projectID, toolErr := requiredArg(args, "project_id")
	if toolErr != nil {
		return nil, toolErr
	}
	sandboxID, toolErr := requiredArg(args, "sandbox_id")
	if toolErr != nil {
		return nil, toolErr
	}
	entityType, toolErr := requiredArg(args, "entity_type")
	if toolErr != nil {
		return nil, toolErr
	}
	payloadRaw, ok := args["payload"]
	if !ok {
		return nil, missingArg("payload")
	}
	payload, ok := payloadRaw.(map[string]any)
	if !ok {
		return nil, &toolError{Code: -32602, CodeName: "INVALID_PARAMS", AuditStatus: "error", Message: "payload must be an object"}
	}
	if !allowedEntityTypes[entityType] {
		return nil, &toolError{
			Code:        -32602,
			CodeName:    "AGENT-PROPOSAL-SCOPE-VIOLATION",
			AuditStatus: "denied",
			Message:     fmt.Sprintf("422 AGENT-PROPOSAL-SCOPE-VIOLATION: entity_type %q is not allowed", entityType),
		}
	}
	normalized, reasons := normalizeProposalPayload(entityType, payload)
	if len(reasons) > 0 {
		return nil, &toolError{
			Code:        -32602,
			CodeName:    "AGENT-PROPOSAL-SCOPE-VIOLATION",
			AuditStatus: "denied",
			Message:     fmt.Sprintf("422 AGENT-PROPOSAL-SCOPE-VIOLATION: %s", strings.Join(reasons, "; ")),
		}
	}
	path := "/api/v1/projects/" + url.PathEscape(projectID) + "/agent/sandboxes/" + url.PathEscape(sandboxID) + "/proposals"
	return s.callGateway(ctx, http.MethodPost, path, token, traceID, branch, commit, map[string]any{
		"entity_type": entityType,
		"payload":     normalized,
	})
}

func (s *Server) executeCreateMergeRequest(ctx context.Context, args map[string]any, token, traceID, branch, commit string) (any, *toolError) {
	projectID, toolErr := requiredArg(args, "project_id")
	if toolErr != nil {
		return nil, toolErr
	}
	sourceBranch, toolErr := requiredArg(args, "source_branch")
	if toolErr != nil {
		return nil, toolErr
	}
	title, toolErr := requiredArg(args, "title")
	if toolErr != nil {
		return nil, toolErr
	}
	targetBranch := argString(args, "target_branch")
	if targetBranch == "" {
		targetBranch = "main"
	}
	body := map[string]any{
		"source_branch": sourceBranch,
		"target_branch": targetBranch,
		"title":         title,
	}
	if description := argString(args, "description"); description != "" {
		body["description"] = description
	}
	path := "/api/v1/projects/" + url.PathEscape(projectID) + "/merge_requests"
	return s.callGateway(ctx, http.MethodPost, path, token, traceID, branch, commit, body)
}

// getCommitHistory resolves an optional branch name to a branch id before
// querying project-scoped commit history.
func (s *Server) getCommitHistory(ctx context.Context, args map[string]any, token, traceID, branch, commit string) (any, *toolError) {
	projectID, toolErr := requiredArg(args, "project_id")
	if toolErr != nil {
		return nil, toolErr
	}
	commitsPath := "/api/v1/projects/" + url.PathEscape(projectID) + "/repository/commits"
	requestedBranch := argString(args, "branch")
	if requestedBranch == "" {
		return s.callGateway(ctx, http.MethodGet, commitsPath, token, traceID, branch, commit, nil)
	}
	branchesPath := "/api/v1/projects/" + url.PathEscape(projectID) + "/repository/branches"
	branchesResult, toolErr := s.callGateway(ctx, http.MethodGet, branchesPath, token, traceID, branch, commit, nil)
	if toolErr != nil {
		return nil, toolErr
	}
	branchID, toolErr := findBranchID(branchesResult, requestedBranch)
	if toolErr != nil {
		return nil, toolErr
	}
	return s.callGateway(ctx, http.MethodGet, commitsPath+"?branch_id="+url.QueryEscape(branchID), token, traceID, branch, commit, nil)
}

func findBranchID(result any, branchName string) (string, *toolError) {
	record, ok := result.(map[string]any)
	if !ok {
		return "", &toolError{Code: -32002, CodeName: "UPSTREAM_ERROR", AuditStatus: "error", Message: "invalid branch list response"}
	}
	items, _ := record["items"].([]any)
	for _, item := range items {
		branch, ok := item.(map[string]any)
		if !ok {
			continue
		}
		name, _ := branch["name"].(string)
		if name != branchName {
			continue
		}
		if id, _ := branch["id"].(string); id != "" {
			return id, nil
		}
	}
	return "", &toolError{
		Code:        -32004,
		CodeName:    "BRANCH_NOT_FOUND",
		AuditStatus: "error",
		Message:     "branch not found: " + branchName,
	}
}

// parseGatewayErrorCode extracts a domain error code from gateway JSON bodies
// (both `{"error":"CODE"}` and `{"error":{"code":"CODE"}}` shapes).
func parseGatewayErrorCode(body []byte) string {
	var parsed struct {
		Error json.RawMessage `json:"error"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Error) == 0 {
		return ""
	}
	var code string
	if json.Unmarshal(parsed.Error, &code) == nil && code != "" {
		return code
	}
	var errObj struct {
		Code string `json:"code"`
	}
	if json.Unmarshal(parsed.Error, &errObj) == nil && errObj.Code != "" {
		return errObj.Code
	}
	return ""
}
