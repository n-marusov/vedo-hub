// @hlv:artifact agent-proposal-pipeline implements ADR-DES.API.write-path-invariant
// @ctx: Real branch → commit pipeline for agent sandboxes and create-only
// proposals. Ensures `branches/{client}/{sandbox}` exists in versioning-service
// (forked from `main`) and applies create-only entity payloads to
// ontology-service, which records a versioning commit per proposal.
package handlers

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	// maxPipelineResponseBytes bounds upstream response reads.
	maxPipelineResponseBytes = 1 << 20 // 1 MiB
	// defaultMainBranchName is the source branch for new agent branches.
	defaultMainBranchName = "main"
)

// PipelineError is a structured upstream failure returned by the pipeline.
type PipelineError struct {
	Status  int
	Code    string
	Message string
}

func (e *PipelineError) Error() string { return e.Message }

// BranchRef describes a versioning branch resolved/created by the pipeline.
type BranchRef struct {
	ID           string `json:"id"`
	Name         string `json:"name"`
	HeadCommitID string `json:"head_commit_id,omitempty"`
	Created      bool   `json:"created"`
}

// ProposalCreateRequest is one create-only entity mutation to apply.
type ProposalCreateRequest struct {
	ProjectID  string
	Branch     string
	AuthorID   string
	AuthorName string
	EntityType string
	Payload    map[string]any
}

// AgentPipeline is the branch/commit pipeline used by AgentHandler.
type AgentPipeline interface {
	EnsureBranch(ctx context.Context, projectID, clientID, sandboxName string) (BranchRef, error)
	ApplyCreate(ctx context.Context, req ProposalCreateRequest) (string, error)
}

// ProposalPipeline talks to versioning-service and ontology-service over HTTP.
type ProposalPipeline struct {
	versioningURL string
	ontologyURL   string
	httpClient    *http.Client
}

// NewProposalPipeline builds a pipeline for the given service URLs.
func NewProposalPipeline(versioningURL, ontologyURL string) *ProposalPipeline {
	return &ProposalPipeline{
		versioningURL: strings.TrimRight(versioningURL, "/"),
		ontologyURL:   strings.TrimRight(ontologyURL, "/"),
		httpClient:    &http.Client{Timeout: 10 * time.Second},
	}
}

type versioningBranch struct {
	ID           string  `json:"id"`
	Name         string  `json:"name"`
	HeadCommitID *string `json:"head_commit_id"`
}

func (b versioningBranch) head() string {
	if b.HeadCommitID == nil {
		return ""
	}
	return *b.HeadCommitID
}

type versioningBranchList struct {
	Items []versioningBranch `json:"items"`
	Total int                `json:"total"`
}

func (p *ProposalPipeline) listBranches(ctx context.Context, projectID string) ([]versioningBranch, error) {
	endpoint := fmt.Sprintf("%s/api/v1/projects/%s/repository/branches", p.versioningURL, url.PathEscape(projectID))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: err.Error()}
	}
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return nil, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: "versioning branch list failed: " + err.Error()}
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxPipelineResponseBytes))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, &PipelineError{
			Status:  http.StatusBadGateway,
			Code:    "AGENT-VERSIONING-UNAVAILABLE",
			Message: fmt.Sprintf("versioning branch list returned %d: %s", resp.StatusCode, truncatePipelineText(string(raw))),
		}
	}
	var parsed versioningBranchList
	if err := json.Unmarshal(raw, &parsed); err != nil {
		return nil, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: "invalid versioning branch list response"}
	}
	return parsed.Items, nil
}

func (p *ProposalPipeline) createBranch(ctx context.Context, projectID, name, sourceBranchID string) (versioningBranch, error) {
	endpoint := fmt.Sprintf("%s/api/v1/projects/%s/repository/branches", p.versioningURL, url.PathEscape(projectID))
	body := map[string]any{
		"name":        name,
		"ontology_id": projectID,
	}
	if sourceBranchID != "" {
		body["source_branch_id"] = sourceBranchID
	}
	encoded, _ := json.Marshal(body)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(encoded))
	if err != nil {
		return versioningBranch{}, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: err.Error()}
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := p.httpClient.Do(req)
	if err != nil {
		return versioningBranch{}, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: "versioning branch create failed: " + err.Error()}
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxPipelineResponseBytes))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return versioningBranch{}, &PipelineError{
			Status:  http.StatusBadGateway,
			Code:    "AGENT-VERSIONING-UNAVAILABLE",
			Message: fmt.Sprintf("versioning branch create returned %d: %s", resp.StatusCode, truncatePipelineText(string(raw))),
		}
	}
	var created versioningBranch
	if err := json.Unmarshal(raw, &created); err != nil {
		return versioningBranch{}, &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-VERSIONING-UNAVAILABLE", Message: "invalid versioning branch create response"}
	}
	return created, nil
}

func findBranchByName(branches []versioningBranch, name string) (versioningBranch, bool) {
	for _, branch := range branches {
		if branch.Name == name {
			return branch, true
		}
	}
	return versioningBranch{}, false
}

// lookupBranch re-lists branches to recover from a concurrent create race
// (the unique index on (ontology_id, name) makes the loser fail).
func (p *ProposalPipeline) lookupBranch(ctx context.Context, projectID, name string) (versioningBranch, bool) {
	branches, err := p.listBranches(ctx, projectID)
	if err != nil {
		return versioningBranch{}, false
	}
	return findBranchByName(branches, name)
}

// EnsureBranch resolves `branches/{client}/{sandbox}` or creates it from `main`.
func (p *ProposalPipeline) EnsureBranch(ctx context.Context, projectID, clientID, sandboxName string) (BranchRef, error) {
	branchName := "branches/" + sanitizeBranchSegment(clientID) + "/" + sanitizeBranchSegment(sandboxName)
	branches, err := p.listBranches(ctx, projectID)
	if err != nil {
		return BranchRef{}, err
	}
	if branch, ok := findBranchByName(branches, branchName); ok {
		slog.Info("agent.branch.ensured",
			"project_id", projectID,
			"branch", branchName,
			"branch_id", branch.ID,
			"status", "reused",
		)
		return BranchRef{ID: branch.ID, Name: branch.Name, HeadCommitID: branch.head(), Created: false}, nil
	}

	mainID := ""
	if mainBranch, ok := findBranchByName(branches, defaultMainBranchName); ok {
		mainID = mainBranch.ID
	} else {
		mainBranch, err := p.createBranch(ctx, projectID, defaultMainBranchName, "")
		if err != nil {
			existingMain, ok := p.lookupBranch(ctx, projectID, defaultMainBranchName)
			if !ok {
				return BranchRef{}, err
			}
			mainID = existingMain.ID
		} else {
			mainID = mainBranch.ID
			slog.Info("agent.branch.ensured",
				"project_id", projectID,
				"branch", defaultMainBranchName,
				"branch_id", mainID,
				"status", "created",
			)
		}
	}

	created, err := p.createBranch(ctx, projectID, branchName, mainID)
	if err != nil {
		if existing, ok := p.lookupBranch(ctx, projectID, branchName); ok {
			slog.Info("agent.branch.ensured",
				"project_id", projectID,
				"branch", branchName,
				"branch_id", existing.ID,
				"status", "reused",
			)
			return BranchRef{ID: existing.ID, Name: existing.Name, HeadCommitID: existing.head(), Created: false}, nil
		}
		return BranchRef{}, err
	}
	slog.Info("agent.branch.ensured",
		"project_id", projectID,
		"branch", branchName,
		"branch_id", created.ID,
		"source_branch_id", mainID,
		"status", "created",
	)
	return BranchRef{ID: created.ID, Name: branchName, HeadCommitID: created.head(), Created: true}, nil
}

// ApplyCreate sends a create-only entity to ontology-service on `req.Branch`.
// Returns the real commit id from `x-commit-id` or the response body.
func (p *ProposalPipeline) ApplyCreate(ctx context.Context, req ProposalCreateRequest) (string, error) {
	normalizedPayload, _ := normalizeProposalPayload(req.EntityType, req.Payload)
	path, body, err := buildOntologyCreateRequest(req.EntityType, normalizedPayload)
	if err != nil {
		return "", &PipelineError{Status: http.StatusUnprocessableEntity, Code: "AGENT-PROPOSAL-SCOPE-VIOLATION", Message: err.Error()}
	}
	query := url.Values{}
	query.Set("ref", req.Branch)
	if req.AuthorID != "" {
		query.Set("author_id", req.AuthorID)
	}
	if req.AuthorName != "" {
		query.Set("author_name", req.AuthorName)
	}
	endpoint := fmt.Sprintf("%s/api/v1/ontologies/%s%s?%s",
		p.ontologyURL, url.PathEscape(req.ProjectID), path, query.Encode())
	encoded, err := json.Marshal(body)
	if err != nil {
		return "", &PipelineError{Status: http.StatusInternalServerError, Code: "AGENT-PIPELINE-ENCODE-ERROR", Message: err.Error()}
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(encoded))
	if err != nil {
		return "", &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-ONTOLOGY-UNAVAILABLE", Message: err.Error()}
	}
	httpReq.Header.Set("Content-Type", "application/json")
	resp, err := p.httpClient.Do(httpReq)
	if err != nil {
		slog.Error("agent.pipeline.unavailable",
			"project_id", req.ProjectID,
			"entity_type", req.EntityType,
			"branch", req.Branch,
			"error", err.Error(),
		)
		return "", &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-ONTOLOGY-UNAVAILABLE", Message: "ontology service request failed"}
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, maxPipelineResponseBytes))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", mapOntologyUpstreamError(resp.StatusCode, raw, req)
	}
	commitID := strings.TrimSpace(resp.Header.Get("X-Commit-Id"))
	if commitID == "" {
		var parsed struct {
			CommitID string `json:"commit_id"`
		}
		if err := json.Unmarshal(raw, &parsed); err == nil {
			commitID = strings.TrimSpace(parsed.CommitID)
		}
	}
	if commitID == "" {
		return "", &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-COMMIT-ID-MISSING", Message: "ontology service response missing commit id"}
	}
	return commitID, nil
}

func mapOntologyUpstreamError(status int, raw []byte, req ProposalCreateRequest) *PipelineError {
	code := "AGENT-ONTOLOGY-ERROR"
	message := truncatePipelineText(string(raw))
	var parsed struct {
		Error   any    `json:"error"`
		Detail  string `json:"detail"`
		Message string `json:"message"`
	}
	if err := json.Unmarshal(raw, &parsed); err == nil {
		switch value := parsed.Error.(type) {
		case string:
			if value != "" {
				code = value
			}
		case map[string]any:
			if c, ok := value["code"].(string); ok && c != "" {
				code = c
			}
			if m, ok := value["message"].(string); ok && m != "" {
				message = m
			}
		}
		if parsed.Detail != "" {
			message = parsed.Detail
		} else if parsed.Message != "" {
			message = parsed.Message
		}
	}
	slog.Warn("agent.proposal.upstream_error",
		"project_id", req.ProjectID,
		"entity_type", req.EntityType,
		"branch", req.Branch,
		"upstream_status", status,
		"code", code,
	)
	if status >= 500 {
		return &PipelineError{Status: http.StatusBadGateway, Code: "AGENT-ONTOLOGY-UNAVAILABLE", Message: message}
	}
	return &PipelineError{Status: status, Code: code, Message: message}
}

func truncatePipelineText(value string) string {
	value = strings.TrimSpace(value)
	if len(value) > 500 {
		return value[:500]
	}
	return value
}

// allowedProposalFields is the strict allowlist per entity type.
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
	for _, op := range agentForbiddenPayloadOps {
		if op == key {
			return true
		}
	}
	return false
}

// normalizeProposalPayload normalizes scalar/array aliases and reports fields
// outside the strict per-entity allowlist. Forbidden operations are reported
// separately by forbiddenProposalReasons.
func normalizeProposalPayload(entityType string, payload map[string]any) (map[string]any, []string) {
	normalized := make(map[string]any, len(payload))
	for key, value := range payload {
		normalized[key] = value
	}
	reasons := make([]string, 0)
	if allowed, ok := allowedProposalFields[entityType]; ok {
		for key := range payload {
			if isForbiddenProposalOp(key) {
				continue
			}
			if !allowed[key] {
				reasons = append(reasons, fmt.Sprintf("field %q is not allowed for %s proposals", key, entityType))
			}
		}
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
	return normalized, reasons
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

func stringSliceFromAny(value any) []string {
	switch typed := value.(type) {
	case []any:
		out := make([]string, 0, len(typed))
		for _, item := range typed {
			if s, ok := item.(string); ok && strings.TrimSpace(s) != "" {
				out = append(out, strings.TrimSpace(s))
			}
		}
		return out
	case []string:
		return append([]string{}, typed...)
	case string:
		if trimmed := strings.TrimSpace(typed); trimmed != "" {
			return []string{trimmed}
		}
	}
	return []string{}
}

func anySliceOrEmpty(value any) []any {
	if arr, ok := value.([]any); ok {
		return arr
	}
	return []any{}
}

func valueOr(value, fallback string) string {
	if strings.TrimSpace(value) == "" {
		return fallback
	}
	return value
}

func buildOntologyCreateRequest(entityType string, payload map[string]any) (string, map[string]any, error) {
	switch entityType {
	case "class":
		id := strings.TrimSpace(asString(payload["id"]))
		if id == "" {
			return "", nil, fmt.Errorf("class proposal requires id")
		}
		label := valueOr(strings.TrimSpace(asString(payload["label"])), id)
		body := map[string]any{
			"id":      id,
			"label":   label,
			"parents": stringSliceFromAny(payload["parents"]),
		}
		if comment := strings.TrimSpace(asString(payload["comment"])); comment != "" {
			body["comment"] = comment
		}
		return "/classes", body, nil
	case "property":
		id := strings.TrimSpace(asString(payload["id"]))
		if id == "" {
			return "", nil, fmt.Errorf("property proposal requires id")
		}
		body := map[string]any{
			"id":            id,
			"label":         valueOr(strings.TrimSpace(asString(payload["label"])), id),
			"property_type": valueOr(strings.TrimSpace(asString(payload["property_type"])), "object"),
			"domains":       stringSliceFromAny(payload["domains"]),
			"ranges":        stringSliceFromAny(payload["ranges"]),
		}
		if comment := strings.TrimSpace(asString(payload["comment"])); comment != "" {
			body["comment"] = comment
		}
		if xsd := strings.TrimSpace(asString(payload["xsd_type"])); xsd != "" {
			body["xsd_type"] = xsd
		}
		if characteristics, ok := payload["characteristics"].(map[string]any); ok {
			body["characteristics"] = characteristics
		}
		if annotations, ok := payload["annotations"].([]any); ok {
			body["annotations"] = annotations
		}
		return "/properties", body, nil
	case "individual":
		body := map[string]any{
			"label":            strings.TrimSpace(asString(payload["label"])),
			"class_id":         strings.TrimSpace(asString(payload["class_id"])),
			"literal_values":   anySliceOrEmpty(payload["literal_values"]),
			"reference_values": anySliceOrEmpty(payload["reference_values"]),
		}
		if id := strings.TrimSpace(asString(payload["id"])); id != "" {
			body["id"] = id
		}
		if comment := strings.TrimSpace(asString(payload["comment"])); comment != "" {
			body["comment"] = comment
		}
		return "/individuals", body, nil
	case "annotation":
		body := map[string]any{
			"target_id":    strings.TrimSpace(asString(payload["target_id"])),
			"property_iri": strings.TrimSpace(asString(payload["property_iri"])),
			"value":        strings.TrimSpace(asString(payload["value"])),
		}
		return "/annotations", body, nil
	default:
		return "", nil, fmt.Errorf("unsupported entity_type %q", entityType)
	}
}
