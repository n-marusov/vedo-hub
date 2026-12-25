// @hlv:artifact agent-handler implements ADR-DES.SECURITY.agent-autonomy-boundary
// @ctx: Agent sandbox, create-only proposal flow, deterministic gate, autonomy
// policy and audit endpoints (US-agent.sandbox.create-draft,
// US-agent.authoring.propose-changes, US-agent.gate.run-deterministic-gate).
package handlers

import (
	"log/slog"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/promauto"

	"vedo-core/src/services/api-gateway/auth"
	"vedo-core/src/services/api-gateway/models"
)

var agentGateDecisionsTotal = promauto.NewCounterVec(
	prometheus.CounterOpts{
		Name: "vedo_agent_gate_decisions_total",
		Help: "Total deterministic gate decisions for agent sandboxes",
	},
	[]string{"decision"},
)

const (
	agentPolicyVersion     = "v1"
	deterministicGateActor = "deterministic-gate"
)

var (
	agentAllowedScopes = []string{
		auth.CapabilityRead, auth.CapabilityProposeABox, auth.CapabilityProposeTBox, auth.CapabilityMRCreate,
	}
	agentDeniedScopes = []string{
		auth.CapabilityWriteDirect, auth.CapabilityMergeSelf, auth.CapabilityPublishPublic,
	}
	agentForbiddenPayloadOps = []string{"delete", "move", "rename", "constraint", "merge", "reasoning"}
)

// AgentSandbox is an isolated project sandbox owned by an agent/client.
type AgentSandbox struct {
	ID            string          `json:"id"`
	ProjectID     string          `json:"project_id"`
	ClientID      string          `json:"client_id"`
	Name          string          `json:"name"`
	BranchName    string          `json:"branch_name"`
	BaseCommitID  string          `json:"base_commit_id,omitempty"`
	Status        string          `json:"status"`
	PolicyVersion string          `json:"policy_version"`
	CreatedAt     string          `json:"created_at"`
	UpdatedAt     string          `json:"updated_at"`
	Proposals     []AgentProposal `json:"proposals,omitempty"`
}

// AgentGateDecision records the deterministic gate outcome.
type AgentGateDecision struct {
	Decision      string   `json:"decision"`
	Reasons       []string `json:"reasons"`
	GateActor     string   `json:"gate_actor"`
	PolicyVersion string   `json:"policy_version"`
	BaseCommitID  string   `json:"base_commit_id"`
	At            string   `json:"at"`
}

// AgentProposal is a create-only draft inside a sandbox.
type AgentProposal struct {
	ID            string             `json:"id"`
	SandboxID     string             `json:"sandbox_id"`
	EntityType    string             `json:"entity_type"`
	Payload       map[string]any     `json:"payload"`
	Status        string             `json:"status"`
	BranchName    string             `json:"branch_name"`
	CommitID      string             `json:"commit_id,omitempty"`
	GateDecision  *AgentGateDecision `json:"gate_decision,omitempty"`
	GateActor     string             `json:"gate_actor,omitempty"`
	PolicyVersion string             `json:"policy_version"`
	BaseCommitID  string             `json:"base_commit_id,omitempty"`
	AcceptedBy    string             `json:"accepted_by,omitempty"`
	CreatedAt     string             `json:"created_at"`
	UpdatedAt     string             `json:"updated_at"`
}

// AgentPolicy is the project autonomy policy.
type AgentPolicy struct {
	ProjectID     string   `json:"project_id"`
	AllowedScopes []string `json:"allowed_scopes"`
	DeniedScopes  []string `json:"denied_scopes"`
	Version       string   `json:"version"`
}

// AgentAuditEntry records an agent action or gate decision.
type AgentAuditEntry struct {
	ID            string         `json:"id"`
	ProjectID     string         `json:"project_id"`
	Action        string         `json:"action"`
	Decision      string         `json:"decision"`
	Actor         string         `json:"actor"`
	PolicyVersion string         `json:"policy_version,omitempty"`
	BaseCommitID  string         `json:"base_commit_id,omitempty"`
	Details       map[string]any `json:"details,omitempty"`
	At            string         `json:"at"`
}

type agentStore struct {
	mu        sync.RWMutex
	sandboxes map[string]*AgentSandbox
	policies  map[string]*AgentPolicy
	audits    map[string][]AgentAuditEntry
}

func newAgentStore() *agentStore {
	return &agentStore{
		sandboxes: make(map[string]*AgentSandbox),
		policies:  make(map[string]*AgentPolicy),
		audits:    make(map[string][]AgentAuditEntry),
	}
}

// AgentHandler serves the agent sandbox/policy/audit API.
type AgentHandler struct {
	store    *agentStore
	now      func() time.Time
	pipeline AgentPipeline
}

// NewAgentHandler creates an agent handler with an in-memory store and the
// real branch → commit proposal pipeline. Tests inject a fake pipeline.
func NewAgentHandler(pipeline AgentPipeline) *AgentHandler {
	if pipeline == nil {
		pipeline = NewProposalPipeline(
			envOrDefault("VERSIONING_SERVICE_URL", "http://localhost:8083"),
			envOrDefault("ONTOLOGY_SERVICE_URL", "http://localhost:8082"),
		)
	}
	return &AgentHandler{store: newAgentStore(), now: time.Now, pipeline: pipeline}
}

func envOrDefault(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func agentError(c *gin.Context, status int, code, message string) {
	c.JSON(status, models.ErrorResponse{Error: models.ErrorDetail{Code: code, Message: message}})
}

func (h *AgentHandler) actor(c *gin.Context) string {
	if uid := c.GetString(string(auth.CtxKeyUserID)); uid != "" {
		return uid
	}
	if uid := c.GetHeader("X-User-Id"); uid != "" {
		return uid
	}
	if client := c.GetHeader("X-Agent-Client"); client != "" {
		return client
	}
	return "agent"
}

func (h *AgentHandler) capabilities(c *gin.Context) []string {
	return c.GetStringSlice(string(auth.CtxKeyCapabilities))
}

// machineClientID returns the verified token-derived client identity for
// machine principals. Human principals (no capability claims) return "".
func (h *AgentHandler) machineClientID(c *gin.Context) string {
	if len(h.capabilities(c)) == 0 {
		return ""
	}
	clientID := c.GetString(string(auth.CtxKeyClientID))
	if clientID == "" {
		clientID = auth.SanitizeClientID(h.actor(c))
	}
	if clientID == "" {
		clientID = "agent"
	}
	return clientID
}

// requireSandboxClient denies machine access to sandboxes owned by another
// client. Human principals are not client-scoped.
func (h *AgentHandler) requireSandboxClient(c *gin.Context, sandbox *AgentSandbox) bool {
	clientID := h.machineClientID(c)
	if clientID == "" || sandbox.ClientID == clientID {
		return true
	}
	slog.Warn("agent.sandbox.client_denied",
		"sandbox_id", sandbox.ID,
		"owner_client_id", sandbox.ClientID,
		"caller_client_id", clientID,
		"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
	)
	agentError(c, http.StatusForbidden, "AGENT-CLIENT-MISMATCH", "Sandbox belongs to another agent client.")
	return false
}

func (h *AgentHandler) logPipelineFailure(c *gin.Context, projectID, sandboxID, entityType string, err error) {
	status := 0
	code := ""
	if pipelineErr, ok := err.(*PipelineError); ok {
		status = pipelineErr.Status
		code = pipelineErr.Code
	}
	slog.Error("agent.pipeline.unavailable",
		"project_id", projectID,
		"sandbox_id", sandboxID,
		"entity_type", entityType,
		"status", status,
		"code", code,
		"error", err.Error(),
		"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
	)
}

func (h *AgentHandler) audit(projectID, action, decision, actor, policyVersion, baseCommit string, details map[string]any) {
	h.store.mu.Lock()
	defer h.store.mu.Unlock()
	entry := AgentAuditEntry{
		ID:            randomID("agentaudit"),
		ProjectID:     projectID,
		Action:        action,
		Decision:      decision,
		Actor:         actor,
		PolicyVersion: policyVersion,
		BaseCommitID:  baseCommit,
		Details:       details,
		At:            h.now().UTC().Format(time.RFC3339),
	}
	h.store.audits[projectID] = append(h.store.audits[projectID], entry)
	slog.Info("agent.audit", "entry_id", entry.ID, "project_id", projectID, "action", action, "decision", decision, "actor", actor)
}

func (h *AgentHandler) policyFor(projectID string) *AgentPolicy {
	if policy, ok := h.store.policies[projectID]; ok {
		return policy
	}
	return &AgentPolicy{
		ProjectID:     projectID,
		AllowedScopes: append([]string{}, agentAllowedScopes...),
		DeniedScopes:  append([]string{}, agentDeniedScopes...),
		Version:       agentPolicyVersion,
	}
}

type createSandboxBody struct {
	Name       string `json:"name"`
	ClientID   string `json:"client_id"`
	BaseCommit string `json:"base_commit_id"`
}

// HandleCreateSandbox handles POST /projects/:id/agent/sandboxes.
func (h *AgentHandler) HandleCreateSandbox(c *gin.Context) {
	projectID := c.Param("id")
	var body createSandboxBody
	if err := c.ShouldBindJSON(&body); err != nil || strings.TrimSpace(body.Name) == "" {
		agentError(c, http.StatusBadRequest, "AGENT-INVALID-SANDBOX", "Sandbox name is required.")
		return
	}
	clientID := ""
	if machineClient := h.machineClientID(c); machineClient != "" {
		if bodyClient := strings.TrimSpace(body.ClientID); bodyClient != "" && sanitizeBranchSegment(bodyClient) != machineClient {
			slog.Warn("agent.sandbox.client_override_ignored",
				"project_id", projectID,
				"requested_client_id", bodyClient,
				"token_client_id", machineClient,
				"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
			)
			agentError(c, http.StatusForbidden, "AGENT-CLIENT-MISMATCH", "client_id does not match the authenticated machine client.")
			return
		}
		if headerClient := strings.TrimSpace(c.GetHeader("X-Agent-Client")); headerClient != "" && sanitizeBranchSegment(headerClient) != machineClient {
			slog.Warn("agent.sandbox.client_override_ignored",
				"project_id", projectID,
				"requested_client_id", headerClient,
				"token_client_id", machineClient,
				"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
			)
			agentError(c, http.StatusForbidden, "AGENT-CLIENT-MISMATCH", "X-Agent-Client does not match the authenticated machine client.")
			return
		}
		clientID = machineClient
	} else {
		clientID = strings.TrimSpace(body.ClientID)
		if clientID == "" {
			clientID = c.GetHeader("X-Agent-Client")
		}
		if clientID == "" {
			clientID = h.actor(c)
		}
		clientID = sanitizeBranchSegment(clientID)
	}
	branchRef, err := h.pipeline.EnsureBranch(c.Request.Context(), projectID, clientID, body.Name)
	if err != nil {
		h.logPipelineFailure(c, projectID, "", "", err)
		agentError(c, http.StatusBadGateway, "AGENT-VERSIONING-UNAVAILABLE", "Could not ensure sandbox branch in versioning service.")
		return
	}
	branchName := "branches/" + clientID + "/" + sanitizeBranchSegment(body.Name)
	baseCommit := branchRef.HeadCommitID
	if baseCommit == "" {
		baseCommit = body.BaseCommit
	}
	if baseCommit == "" {
		baseCommit = c.GetHeader("X-Commit-Id")
	}
	now := h.now().UTC().Format(time.RFC3339)
	sandbox := &AgentSandbox{
		ID:            randomID("sb"),
		ProjectID:     projectID,
		ClientID:      clientID,
		Name:          strings.TrimSpace(body.Name),
		BranchName:    branchName,
		BaseCommitID:  baseCommit,
		Status:        "active",
		PolicyVersion: agentPolicyVersion,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	h.store.mu.Lock()
	h.store.sandboxes[sandbox.ID] = sandbox
	h.store.mu.Unlock()
	h.audit(projectID, "sandbox.created", "allowed", h.actor(c), sandbox.PolicyVersion, sandbox.BaseCommitID, map[string]any{
		"sandbox_id": sandbox.ID, "client_id": clientID, "branch": sandbox.BranchName,
	})
	c.JSON(http.StatusCreated, sandbox)
}

func sanitizeBranchSegment(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	var b strings.Builder
	for _, r := range value {
		switch {
		case r >= 'a' && r <= 'z', r >= '0' && r <= '9', r == '-', r == '_':
			b.WriteRune(r)
		case r == ' ' || r == '/' || r == '.':
			b.WriteRune('-')
		}
	}
	out := strings.Trim(b.String(), "-")
	if out == "" {
		return "agent"
	}
	return out
}

// HandleListSandboxes handles GET /projects/:id/agent/sandboxes.
func (h *AgentHandler) HandleListSandboxes(c *gin.Context) {
	projectID := c.Param("id")
	clientFilter := c.Query("client_id")
	if callerClient := h.machineClientID(c); callerClient != "" {
		clientFilter = callerClient
	}
	h.store.mu.RLock()
	out := make([]AgentSandbox, 0)
	for _, sandbox := range h.store.sandboxes {
		if sandbox.ProjectID != projectID {
			continue
		}
		if clientFilter != "" && sandbox.ClientID != clientFilter {
			continue
		}
		copied := *sandbox
		copied.Proposals = nil
		out = append(out, copied)
	}
	h.store.mu.RUnlock()
	c.JSON(http.StatusOK, gin.H{"sandboxes": out, "total": len(out)})
}

// HandleGetSandbox handles GET /projects/:id/agent/sandboxes/:sandboxId.
func (h *AgentHandler) HandleGetSandbox(c *gin.Context) {
	projectID := c.Param("id")
	h.store.mu.RLock()
	sandbox, ok := h.store.sandboxes[c.Param("sandboxId")]
	if !ok || sandbox.ProjectID != projectID {
		h.store.mu.RUnlock()
		agentError(c, http.StatusNotFound, "AGENT-SANDBOX-NOT-FOUND", "Sandbox not found.")
		return
	}
	if !h.requireSandboxClient(c, sandbox) {
		h.store.mu.RUnlock()
		return
	}
	copied := *sandbox
	copied.Proposals = append([]AgentProposal{}, sandbox.Proposals...)
	h.store.mu.RUnlock()
	c.JSON(http.StatusOK, copied)
}

type createProposalBody struct {
	EntityType string         `json:"entity_type"`
	Payload    map[string]any `json:"payload"`
}

func requiredCapabilityForEntity(entityType string) string {
	if entityType == "class" || entityType == "property" {
		return auth.CapabilityProposeTBox
	}
	return auth.CapabilityProposeABox
}

// forbiddenProposalReasons rejects operations outside the create-only agent
// scope at proposal creation time.
func forbiddenProposalReasons(entityType string, payload map[string]any) []string {
	reasons := make([]string, 0)
	if entityType != "class" && entityType != "property" && entityType != "individual" && entityType != "annotation" {
		reasons = append(reasons, "unsupported entity_type")
	}
	for _, op := range agentForbiddenPayloadOps {
		if _, exists := payload[op]; exists {
			reasons = append(reasons, "operation '"+op+"' is outside agent create-only scope")
		}
	}
	return reasons
}

// hasNonEmptyField reports whether a payload field is a non-empty string or
// a non-empty array (canonical forms accepted by the deterministic gate).
func hasNonEmptyField(value any) bool {
	switch typed := value.(type) {
	case string:
		return strings.TrimSpace(typed) != ""
	case []any:
		return len(typed) > 0
	case []string:
		return len(typed) > 0
	default:
		return false
	}
}

// structuralProposalReasons is the deterministic gate's structural validation.
func structuralProposalReasons(entityType string, payload map[string]any) []string {
	reasons := forbiddenProposalReasons(entityType, payload)
	switch entityType {
	case "class", "property":
		if !hasNonEmptyField(payload["id"]) {
			reasons = append(reasons, "proposal requires id")
		}
		if !hasNonEmptyField(payload["label"]) && !hasNonEmptyField(payload["name"]) {
			reasons = append(reasons, "proposal requires label/name")
		}
		if entityType == "property" && !hasNonEmptyField(payload["domain"]) && !hasNonEmptyField(payload["domains"]) {
			reasons = append(reasons, "property proposal requires domain")
		}
	case "individual":
		if !hasNonEmptyField(payload["label"]) {
			reasons = append(reasons, "individual proposal requires label")
		}
		if !hasNonEmptyField(payload["class_id"]) && !hasNonEmptyField(payload["class"]) {
			reasons = append(reasons, "individual proposal requires class_id")
		}
	case "annotation":
		if !hasNonEmptyField(payload["text"]) && !hasNonEmptyField(payload["value"]) {
			reasons = append(reasons, "annotation proposal requires text")
		}
		if !hasNonEmptyField(payload["target"]) && !hasNonEmptyField(payload["target_id"]) {
			reasons = append(reasons, "annotation proposal requires target")
		}
	default:
		// Unsupported entity types are already reported above.
	}
	return reasons
}

func asString(value any) string {
	if s, ok := value.(string); ok {
		return s
	}
	return ""
}

// HandleCreateProposal handles POST /projects/:id/agent/sandboxes/:sandboxId/proposals.
func (h *AgentHandler) HandleCreateProposal(c *gin.Context) {
	projectID := c.Param("id")
	var body createProposalBody
	if err := c.ShouldBindJSON(&body); err != nil {
		agentError(c, http.StatusBadRequest, "AGENT-INVALID-PROPOSAL", "Invalid proposal body.")
		return
	}
	if body.EntityType != "class" && body.EntityType != "property" && body.EntityType != "individual" && body.EntityType != "annotation" {
		agentError(c, http.StatusUnprocessableEntity, "AGENT-PROPOSAL-SCOPE-VIOLATION", "Unsupported entity_type for agent proposals.")
		return
	}
	capabilities := h.capabilities(c)
	if len(capabilities) > 0 {
		required := requiredCapabilityForEntity(body.EntityType)
		if !auth.HasCapability(capabilities, required) {
			agentError(c, http.StatusForbidden, "FORBIDDEN_CAPABILITY_SCOPE", "Capability scope '"+required+"' is required for this proposal.")
			return
		}
	}
	reasons := forbiddenProposalReasons(body.EntityType, body.Payload)
	if len(reasons) > 0 {
		slog.Warn("agent.proposal.rejected", "project_id", projectID, "entity_type", body.EntityType, "reasons", reasons)
		h.audit(projectID, "proposal.rejected", "denied", h.actor(c), agentPolicyVersion, "", map[string]any{"reasons": reasons})
		c.JSON(http.StatusUnprocessableEntity, gin.H{
			"error":   gin.H{"code": "AGENT-PROPOSAL-SCOPE-VIOLATION", "message": strings.Join(reasons, "; ")},
			"reasons": reasons,
		})
		return
	}
	normalizedPayload, scopeReasons := normalizeProposalPayload(body.EntityType, body.Payload)
	if len(scopeReasons) > 0 {
		slog.Warn("agent.proposal.rejected", "project_id", projectID, "entity_type", body.EntityType, "reasons", scopeReasons)
		h.audit(projectID, "proposal.rejected", "denied", h.actor(c), agentPolicyVersion, "", map[string]any{"reasons": scopeReasons})
		c.JSON(http.StatusUnprocessableEntity, gin.H{
			"error":   gin.H{"code": "AGENT-PROPOSAL-SCOPE-VIOLATION", "message": strings.Join(scopeReasons, "; ")},
			"reasons": scopeReasons,
		})
		return
	}
	structuralReasons := structuralProposalReasons(body.EntityType, normalizedPayload)
	if len(structuralReasons) > 0 {
		slog.Warn("agent.proposal.rejected", "project_id", projectID, "entity_type", body.EntityType, "reasons", structuralReasons)
		h.audit(projectID, "proposal.rejected", "denied", h.actor(c), agentPolicyVersion, "", map[string]any{"reasons": structuralReasons})
		c.JSON(http.StatusUnprocessableEntity, gin.H{
			"error":   gin.H{"code": "AGENT-PROPOSAL-SCOPE-VIOLATION", "message": strings.Join(structuralReasons, "; ")},
			"reasons": structuralReasons,
		})
		return
	}

	sandboxID := c.Param("sandboxId")
	h.store.mu.RLock()
	sandbox, ok := h.store.sandboxes[sandboxID]
	if !ok || sandbox.ProjectID != projectID {
		h.store.mu.RUnlock()
		agentError(c, http.StatusNotFound, "AGENT-SANDBOX-NOT-FOUND", "Sandbox not found.")
		return
	}
	if !h.requireSandboxClient(c, sandbox) {
		h.store.mu.RUnlock()
		return
	}
	sandboxClientID := sandbox.ClientID
	sandboxName := sandbox.Name
	sandboxBranch := sandbox.BranchName
	sandboxPolicyVersion := sandbox.PolicyVersion
	sandboxBaseCommit := sandbox.BaseCommitID
	h.store.mu.RUnlock()

	ctx := c.Request.Context()
	actor := h.actor(c)
	if _, err := h.pipeline.EnsureBranch(ctx, projectID, sandboxClientID, sandboxName); err != nil {
		h.logPipelineFailure(c, projectID, sandboxID, body.EntityType, err)
		agentError(c, http.StatusBadGateway, "AGENT-VERSIONING-UNAVAILABLE", "Could not ensure sandbox branch in versioning service.")
		return
	}
	slog.Debug("agent.proposal.pipeline.start",
		"project_id", projectID,
		"sandbox_id", sandboxID,
		"entity_type", body.EntityType,
		"branch", sandboxBranch,
		"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
	)
	commitID, applyErr := h.pipeline.ApplyCreate(ctx, ProposalCreateRequest{
		ProjectID:  projectID,
		Branch:     sandboxBranch,
		AuthorID:   actor,
		AuthorName: actor,
		EntityType: body.EntityType,
		Payload:    normalizedPayload,
	})
	if applyErr != nil {
		status := http.StatusBadGateway
		code := "AGENT-ONTOLOGY-UNAVAILABLE"
		message := applyErr.Error()
		if pipelineErr, ok := applyErr.(*PipelineError); ok {
			status = pipelineErr.Status
			code = pipelineErr.Code
			message = pipelineErr.Message
		}
		if status >= 400 && status < 500 {
			slog.Warn("agent.proposal.upstream_error",
				"project_id", projectID,
				"sandbox_id", sandboxID,
				"entity_type", body.EntityType,
				"branch", sandboxBranch,
				"upstream_status", status,
				"code", code,
			)
			h.audit(projectID, "proposal.rejected", "denied", actor, sandboxPolicyVersion, sandboxBaseCommit, map[string]any{"reasons": []string{message}})
			c.JSON(status, gin.H{
				"error":   gin.H{"code": code, "message": message},
				"reasons": []string{message},
			})
			return
		}
		h.logPipelineFailure(c, projectID, sandboxID, body.EntityType, applyErr)
		agentError(c, status, code, message)
		return
	}

	h.store.mu.Lock()
	sandbox, ok = h.store.sandboxes[sandboxID]
	if !ok || sandbox.ProjectID != projectID {
		h.store.mu.Unlock()
		agentError(c, http.StatusNotFound, "AGENT-SANDBOX-NOT-FOUND", "Sandbox not found.")
		return
	}
	now := h.now().UTC().Format(time.RFC3339)
	proposal := AgentProposal{
		ID:            randomID("prop"),
		SandboxID:     sandbox.ID,
		EntityType:    body.EntityType,
		Payload:       normalizedPayload,
		Status:        "draft",
		BranchName:    sandbox.BranchName,
		CommitID:      commitID,
		PolicyVersion: sandbox.PolicyVersion,
		BaseCommitID:  sandbox.BaseCommitID,
		CreatedAt:     now,
		UpdatedAt:     now,
	}
	sandbox.Proposals = append(sandbox.Proposals, proposal)
	h.store.mu.Unlock()
	slog.Info("agent.proposal.committed",
		"proposal_id", proposal.ID,
		"entity_type", proposal.EntityType,
		"branch", proposal.BranchName,
		"commit_id", proposal.CommitID,
		"trace_id", c.GetString(string(auth.CtxKeyTraceID)),
	)
	h.audit(projectID, "proposal.created", "allowed", actor, proposal.PolicyVersion, proposal.BaseCommitID, map[string]any{
		"proposal_id": proposal.ID, "sandbox_id": sandbox.ID, "entity_type": proposal.EntityType, "branch": proposal.BranchName, "commit_id": proposal.CommitID,
	})
	c.JSON(http.StatusCreated, proposal)
}

// HandleRunGate handles POST /projects/:id/agent/sandboxes/:sandboxId/gate.
func (h *AgentHandler) HandleRunGate(c *gin.Context) {
	projectID := c.Param("id")
	h.store.mu.Lock()
	sandbox, ok := h.store.sandboxes[c.Param("sandboxId")]
	if !ok || sandbox.ProjectID != projectID {
		h.store.mu.Unlock()
		agentError(c, http.StatusNotFound, "AGENT-SANDBOX-NOT-FOUND", "Sandbox not found.")
		return
	}
	if !h.requireSandboxClient(c, sandbox) {
		h.store.mu.Unlock()
		return
	}
	now := h.now().UTC().Format(time.RFC3339)
	reasons := make([]string, 0)
	passed := 0
	rejected := 0
	for i := range sandbox.Proposals {
		proposal := &sandbox.Proposals[i]
		if proposal.Status != "draft" {
			continue
		}
		proposalReasons := structuralProposalReasons(proposal.EntityType, proposal.Payload)
		decision := "passed"
		if len(proposalReasons) > 0 {
			decision = "rejected"
			proposal.Status = "gate_rejected"
			rejected++
			reasons = append(reasons, proposalReasons...)
		} else {
			// Structure is valid; no versioning merge happens here — the
			// proposal stays on its branch until human acceptance.
			proposal.Status = "gate_passed"
			passed++
		}
		proposal.GateDecision = &AgentGateDecision{
			Decision:      decision,
			Reasons:       proposalReasons,
			GateActor:     deterministicGateActor,
			PolicyVersion: proposal.PolicyVersion,
			BaseCommitID:  proposal.BaseCommitID,
			At:            now,
		}
		proposal.GateActor = deterministicGateActor
		proposal.UpdatedAt = now
	}
	sandbox.UpdatedAt = now
	proposals := append([]AgentProposal{}, sandbox.Proposals...)
	baseCommit := sandbox.BaseCommitID
	policyVersion := sandbox.PolicyVersion
	h.store.mu.Unlock()

	overall := "passed"
	if rejected > 0 {
		overall = "rejected"
	}
	agentGateDecisionsTotal.WithLabelValues(overall).Inc()
	h.audit(projectID, "gate.executed", overall, deterministicGateActor, policyVersion, baseCommit, map[string]any{
		"sandbox_id": sandbox.ID, "passed": passed, "rejected": rejected, "reasons": reasons,
	})
	status := http.StatusOK
	if overall == "rejected" {
		status = http.StatusUnprocessableEntity
	}
	c.JSON(status, gin.H{
		"decision":       overall,
		"reasons":        reasons,
		"gate_actor":     deterministicGateActor,
		"policy_version": policyVersion,
		"base_commit_id": baseCommit,
		"proposals":      proposals,
	})
}

// HandleAcceptProposal handles POST /projects/:id/agent/sandboxes/:sandboxId/proposals/:proposalId/accept.
func (h *AgentHandler) HandleAcceptProposal(c *gin.Context) {
	projectID := c.Param("id")
	acceptedBy := h.actor(c)
	h.store.mu.Lock()
	sandbox, ok := h.store.sandboxes[c.Param("sandboxId")]
	if !ok || sandbox.ProjectID != projectID {
		h.store.mu.Unlock()
		agentError(c, http.StatusNotFound, "AGENT-SANDBOX-NOT-FOUND", "Sandbox not found.")
		return
	}
	if !h.requireSandboxClient(c, sandbox) {
		h.store.mu.Unlock()
		return
	}
	var target *AgentProposal
	for i := range sandbox.Proposals {
		if sandbox.Proposals[i].ID == c.Param("proposalId") {
			target = &sandbox.Proposals[i]
			break
		}
	}
	if target == nil {
		h.store.mu.Unlock()
		agentError(c, http.StatusNotFound, "AGENT-PROPOSAL-NOT-FOUND", "Proposal not found.")
		return
	}
	if target.Status != "merged" && target.Status != "gate_passed" {
		status := target.Status
		h.store.mu.Unlock()
		agentError(c, http.StatusConflict, "AGENT-PROPOSAL-NOT-READY", "Proposal must pass the deterministic gate before acceptance (status: "+status+").")
		return
	}
	target.Status = "accepted"
	target.AcceptedBy = acceptedBy
	target.UpdatedAt = h.now().UTC().Format(time.RFC3339)
	accepted := *target
	h.store.mu.Unlock()
	h.audit(projectID, "proposal.accepted", "accepted", acceptedBy, accepted.PolicyVersion, accepted.BaseCommitID, map[string]any{
		"proposal_id": accepted.ID, "sandbox_id": sandbox.ID,
	})
	c.JSON(http.StatusOK, accepted)
}

// HandleGetPolicy handles GET /projects/:id/agent/policy.
func (h *AgentHandler) HandleGetPolicy(c *gin.Context) {
	projectID := c.Param("id")
	h.store.mu.RLock()
	policy := h.policyFor(projectID)
	copied := *policy
	copied.AllowedScopes = append([]string{}, policy.AllowedScopes...)
	copied.DeniedScopes = append([]string{}, policy.DeniedScopes...)
	h.store.mu.RUnlock()
	c.JSON(http.StatusOK, copied)
}

type updatePolicyBody struct {
	AllowedScopes []string `json:"allowed_scopes"`
	DeniedScopes  []string `json:"denied_scopes"`
}

// HandleUpdatePolicy handles PUT /projects/:id/agent/policy.
func (h *AgentHandler) HandleUpdatePolicy(c *gin.Context) {
	projectID := c.Param("id")
	var body updatePolicyBody
	if err := c.ShouldBindJSON(&body); err != nil {
		agentError(c, http.StatusBadRequest, "AGENT-INVALID-POLICY", "Invalid policy body.")
		return
	}
	allowed := body.AllowedScopes
	if len(allowed) == 0 {
		allowed = append([]string{}, agentAllowedScopes...)
	}
	for _, scope := range allowed {
		if auth.IsCapabilityDenied(scope) {
			agentError(c, http.StatusBadRequest, "AGENT-DENIED-SCOPE-GRANT", "Denied scope '"+scope+"' can never be granted.")
			return
		}
		if !auth.IsCapabilityAllowed(scope) {
			agentError(c, http.StatusBadRequest, "AGENT-UNKNOWN-SCOPE", "Unknown scope '"+scope+"'.")
			return
		}
	}
	policy := &AgentPolicy{
		ProjectID:     projectID,
		AllowedScopes: allowed,
		DeniedScopes:  append([]string{}, agentDeniedScopes...),
		Version:       agentPolicyVersion,
	}
	h.store.mu.Lock()
	h.store.policies[projectID] = policy
	h.store.mu.Unlock()
	h.audit(projectID, "policy.updated", "allowed", h.actor(c), policy.Version, "", map[string]any{"allowed_scopes": policy.AllowedScopes})
	c.JSON(http.StatusOK, policy)
}

// HandleAudit handles GET /projects/:id/agent/audit.
func (h *AgentHandler) HandleAudit(c *gin.Context) {
	projectID := c.Param("id")
	h.store.mu.RLock()
	entries := append([]AgentAuditEntry{}, h.store.audits[projectID]...)
	h.store.mu.RUnlock()
	c.JSON(http.StatusOK, gin.H{"entries": entries, "total": len(entries)})
}
