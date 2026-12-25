package handlers

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

type fakeAgentPipeline struct {
	mu             sync.Mutex
	ensureBranchFn func(ctx context.Context, projectID, clientID, sandboxName string) (BranchRef, error)
	applyCreateFn  func(ctx context.Context, req ProposalCreateRequest) (string, error)
	applyRequests  []ProposalCreateRequest
	ensureRequests int
}

func (f *fakeAgentPipeline) EnsureBranch(ctx context.Context, projectID, clientID, sandboxName string) (BranchRef, error) {
	f.mu.Lock()
	f.ensureRequests++
	f.mu.Unlock()
	if f.ensureBranchFn != nil {
		return f.ensureBranchFn(ctx, projectID, clientID, sandboxName)
	}
	return BranchRef{
		ID:   "branch-test",
		Name: "branches/" + sanitizeBranchSegment(clientID) + "/" + sanitizeBranchSegment(sandboxName),
	}, nil
}

func (f *fakeAgentPipeline) ApplyCreate(ctx context.Context, req ProposalCreateRequest) (string, error) {
	f.mu.Lock()
	f.applyRequests = append(f.applyRequests, req)
	f.mu.Unlock()
	if f.applyCreateFn != nil {
		return f.applyCreateFn(ctx, req)
	}
	return "commit-test-1", nil
}

func (f *fakeAgentPipeline) lastApplyRequest() ProposalCreateRequest {
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.applyRequests) == 0 {
		return ProposalCreateRequest{}
	}
	return f.applyRequests[len(f.applyRequests)-1]
}

// Validates: US-agent.sandbox.create-draft
// Validates: US-agent.authoring.propose-changes
// Validates: US-agent.gate.run-deterministic-gate
// Validates: US-agent.autonomy.define-boundaries

func newAgentTestRouter(t *testing.T) *gin.Engine {
	r, _ := newAgentTestRouterWithHandler(t)
	return r
}

func newAgentTestRouterWithHandler(t *testing.T) (*gin.Engine, *AgentHandler) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	h := NewAgentHandler(&fakeAgentPipeline{})
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(string(auth.CtxKeyUserID), c.GetHeader("X-User-Id"))
		if client := c.GetHeader("X-Test-Client-ID"); client != "" {
			c.Set(string(auth.CtxKeyClientID), client)
		}
		if caps := c.GetHeader("X-Test-Capabilities"); caps != "" {
			c.Set(string(auth.CtxKeyCapabilities), strings.Split(caps, ","))
		}
		c.Next()
	})
	r.GET("/api/v1/projects/:id/agent/sandboxes", h.HandleListSandboxes)
	r.POST("/api/v1/projects/:id/agent/sandboxes", h.HandleCreateSandbox)
	r.GET("/api/v1/projects/:id/agent/sandboxes/:sandboxId", h.HandleGetSandbox)
	r.POST("/api/v1/projects/:id/agent/sandboxes/:sandboxId/proposals", h.HandleCreateProposal)
	r.POST("/api/v1/projects/:id/agent/sandboxes/:sandboxId/proposals/:proposalId/accept", h.HandleAcceptProposal)
	r.POST("/api/v1/projects/:id/agent/sandboxes/:sandboxId/gate", h.HandleRunGate)
	r.GET("/api/v1/projects/:id/agent/policy", h.HandleGetPolicy)
	r.PUT("/api/v1/projects/:id/agent/policy", h.HandleUpdatePolicy)
	r.GET("/api/v1/projects/:id/agent/audit", h.HandleAudit)
	return r, h
}

func agentRequest(r *gin.Engine, method, path, user, caps, body string) *httptest.ResponseRecorder {
	return agentRequestWithClient(r, method, path, user, "", caps, body)
}

func agentRequestWithClient(r *gin.Engine, method, path, user, client, caps, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if user != "" {
		req.Header.Set("X-User-Id", user)
	}
	if client != "" {
		req.Header.Set("X-Test-Client-ID", client)
	}
	if caps != "" {
		req.Header.Set("X-Test-Capabilities", caps)
	}
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	return w
}

func createTestSandbox(t *testing.T, r *gin.Engine, project string) string {
	t.Helper()
	w := agentRequest(r, http.MethodPost, "/api/v1/projects/"+project+"/agent/sandboxes", "agent-1", "read,propose:abox,propose:tbox", `{"name":"Draft One","client_id":"agent-1","base_commit_id":"base-1"}`)
	if w.Code != http.StatusCreated {
		t.Fatalf("create sandbox status=%d body=%s", w.Code, w.Body.String())
	}
	var body struct {
		ID         string `json:"id"`
		BranchName string `json:"branch_name"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	if body.BranchName != "branches/agent-1/draft-one" {
		t.Errorf("branch_name = %q", body.BranchName)
	}
	return body.ID
}

// TestAgentSandbox_CreateAndDetail_ReturnsBranchNamespace verifies sandbox
// creation and detail.
func TestAgentSandbox_CreateAndDetail_ReturnsBranchNamespace(t *testing.T) {
	// given: an agent handler
	r := newAgentTestRouter(t)

	// when: a sandbox is created and fetched
	sandboxID := createTestSandbox(t, r, "proj-1")
	detail := agentRequest(r, http.MethodGet, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID, "agent-1", "", "")
	list := agentRequest(r, http.MethodGet, "/api/v1/projects/proj-1/agent/sandboxes", "agent-1", "", "")

	// then: detail and list expose the sandbox
	if detail.Code != http.StatusOK || !strings.Contains(detail.Body.String(), "branches/agent-1/draft-one") {
		t.Errorf("detail status=%d body=%s", detail.Code, detail.Body.String())
	}
	if list.Code != http.StatusOK || !strings.Contains(list.Body.String(), `"total":1`) {
		t.Errorf("list status=%d body=%s", list.Code, list.Body.String())
	}
}

// TestAgentProposal_CreateOnlyEnforced verifies mutating proposal operations
// are rejected and entity-type capability scopes are checked.
func TestAgentProposal_CreateOnlyEnforced(t *testing.T) {
	// given: a sandbox
	r := newAgentTestRouter(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	path := "/api/v1/projects/proj-1/agent/sandboxes/" + sandboxID + "/proposals"

	// when: a proposal tries to delete an entity, and a class proposal uses only propose:abox
	deleteW := agentRequest(r, http.MethodPost, path, "agent-1", "read,propose:tbox", `{"entity_type":"class","payload":{"id":"C1","delete":true}}`)
	wrongScopeW := agentRequest(r, http.MethodPost, path, "agent-1", "read,propose:abox", `{"entity_type":"class","payload":{"id":"C1","label":"C1"}}`)
	okW := agentRequest(r, http.MethodPost, path, "agent-1", "read,propose:tbox", `{"entity_type":"class","payload":{"id":"C1","label":"C1"}}`)

	// then: delete is rejected, wrong scope is 403, valid create is 201
	if deleteW.Code != http.StatusUnprocessableEntity || !strings.Contains(deleteW.Body.String(), "AGENT-PROPOSAL-SCOPE-VIOLATION") {
		t.Errorf("delete proposal status=%d body=%s", deleteW.Code, deleteW.Body.String())
	}
	if wrongScopeW.Code != http.StatusForbidden {
		t.Errorf("wrong capability status=%d, want 403", wrongScopeW.Code)
	}
	if okW.Code != http.StatusCreated {
		t.Errorf("valid proposal status=%d body=%s", okW.Code, okW.Body.String())
	}
}

// TestAgentGate_PassesValidAndAuditsIdentityPolicyBaseCommit verifies the
// deterministic gate merges valid drafts and records gate identity.
func TestAgentGate_PassesValidAndAuditsIdentityPolicyBaseCommit(t *testing.T) {
	// given: a sandbox with one valid class draft
	r := newAgentTestRouter(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	propW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/proposals", "agent-1", "read,propose:tbox", `{"entity_type":"class","payload":{"id":"C1","label":"Class One"}}`)
	if propW.Code != http.StatusCreated {
		t.Fatalf("proposal status=%d", propW.Code)
	}

	// when: the deterministic gate runs
	gateW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/gate", "agent-1", "read,propose:tbox", "")

	// then: the gate passes with identity/policy/base commit and audits the decision
	if gateW.Code != http.StatusOK {
		t.Fatalf("gate status=%d body=%s", gateW.Code, gateW.Body.String())
	}
	var gate struct {
		Decision      string `json:"decision"`
		GateActor     string `json:"gate_actor"`
		PolicyVersion string `json:"policy_version"`
		BaseCommitID  string `json:"base_commit_id"`
	}
	_ = json.Unmarshal(gateW.Body.Bytes(), &gate)
	if gate.Decision != "passed" || gate.GateActor != deterministicGateActor || gate.PolicyVersion != "v1" || gate.BaseCommitID != "base-1" {
		t.Errorf("gate response = %+v", gate)
	}
	var proposals struct {
		Proposals []struct {
			Status     string `json:"status"`
			CommitID   string `json:"commit_id"`
			BranchName string `json:"branch_name"`
		} `json:"proposals"`
	}
	_ = json.Unmarshal(gateW.Body.Bytes(), &proposals)
	if len(proposals.Proposals) != 1 {
		t.Fatalf("gate proposals = %+v, want 1", proposals.Proposals)
	}
	if proposals.Proposals[0].Status != "gate_passed" {
		t.Errorf("gated proposal status = %q, want gate_passed", proposals.Proposals[0].Status)
	}
	if proposals.Proposals[0].CommitID == "" {
		t.Errorf("gated proposal missing real commit_id")
	}
	if proposals.Proposals[0].BranchName != "branches/agent-1/draft-one" {
		t.Errorf("gated proposal branch = %q", proposals.Proposals[0].BranchName)
	}
	auditW := agentRequest(r, http.MethodGet, "/api/v1/projects/proj-1/agent/audit", "agent-1", "", "")
	body := auditW.Body.String()
	for _, want := range []string{"gate.executed", "deterministic-gate", `"policy_version":"v1"`, `"base_commit_id":"base-1"`} {
		if !strings.Contains(body, want) {
			t.Errorf("audit missing %q: %s", want, body)
		}
	}
}

// TestAgentGate_RejectsInvalidProposal verifies invalid drafts are rejected.
func TestAgentGate_RejectsInvalidProposal(t *testing.T) {
	// given: a sandbox with a stored draft that has no id/label (bypassing creation validation)
	r, h := newAgentTestRouterWithHandler(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	h.store.mu.Lock()
	sandbox := h.store.sandboxes[sandboxID]
	sandbox.Proposals = append(sandbox.Proposals, AgentProposal{
		ID:            "prop-invalid",
		SandboxID:     sandboxID,
		EntityType:    "class",
		Payload:       map[string]any{"comment": "no id"},
		Status:        "draft",
		BranchName:    sandbox.BranchName,
		PolicyVersion: sandbox.PolicyVersion,
		BaseCommitID:  sandbox.BaseCommitID,
		CreatedAt:     sandbox.CreatedAt,
		UpdatedAt:     sandbox.UpdatedAt,
	})
	h.store.mu.Unlock()

	// when: the deterministic gate runs
	gateW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/gate", "agent-1", "read,propose:tbox", "")

	// then: the gate rejects the draft with reasons
	if gateW.Code != http.StatusUnprocessableEntity || !strings.Contains(gateW.Body.String(), `"decision":"rejected"`) {
		t.Errorf("gate status=%d body=%s", gateW.Code, gateW.Body.String())
	}
}

func TestAgentProposal_MissingIdOrLabelRejectedBeforeCommit(t *testing.T) {
	// given: a sandbox and an accept endpoint wired to a recording pipeline
	r, h := newAgentTestRouterWithHandler(t)
	sandboxID := createTestSandbox(t, r, "proj-1")

	cases := []struct {
		name       string
		entityType string
		payload    string
	}{
		{name: "class missing id", entityType: "class", payload: `{"label":"No Id"}`},
		{name: "class missing label", entityType: "class", payload: `{"id":"C1"}`},
		{name: "property missing id", entityType: "property", payload: `{"label":"No Id","domains":["C1"]}`},
		{name: "property missing domain", entityType: "property", payload: `{"id":"P1","label":"No Domain"}`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			body := `{"entity_type":"` + tc.entityType + `","payload":` + tc.payload + `}`
			w := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/proposals", "agent-1", "read,propose:tbox", body)
			if w.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status=%d body=%s", w.Code, w.Body.String())
			}
			if !strings.Contains(w.Body.String(), "AGENT-PROPOSAL-SCOPE-VIOLATION") {
				t.Fatalf("expected scope violation: %s", w.Body.String())
			}
			fake := h.pipeline.(*fakeAgentPipeline)
			fake.mu.Lock()
			applyCount := len(fake.applyRequests)
			fake.mu.Unlock()
			if applyCount != 0 {
				t.Fatalf("pipeline ApplyCreate called %d times", applyCount)
			}
		})
	}
}

// TestAgentAccept_RecordsResponsibleUser verifies human acceptance records the
// accepting user after a passed gate.
func TestAgentAccept_RecordsResponsibleUser(t *testing.T) {
	// given: a sandbox with a gated proposal
	r := newAgentTestRouter(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	propW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/proposals", "agent-1", "read,propose:tbox", `{"entity_type":"class","payload":{"id":"C1","label":"Class One"}}`)
	var proposal struct {
		ID string `json:"id"`
	}
	_ = json.Unmarshal(propW.Body.Bytes(), &proposal)
	_ = agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/gate", "agent-1", "read,propose:tbox", "")

	// when: a human accepts the proposal
	acceptW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/proposals/"+proposal.ID+"/accept", "human-owner", "", "")

	// then: acceptance records the responsible user
	if acceptW.Code != http.StatusOK {
		t.Fatalf("accept status=%d body=%s", acceptW.Code, acceptW.Body.String())
	}
	if !strings.Contains(acceptW.Body.String(), `"accepted_by":"human-owner"`) {
		t.Errorf("accept body = %s", acceptW.Body.String())
	}
}

// TestAgentSandbox_MachineClientIdentity_DerivedFromToken verifies machine
// sandboxes bind client_id to the token-derived identity and reject overrides.
func TestAgentSandbox_MachineClientIdentity_DerivedFromToken(t *testing.T) {
	// given: a machine principal whose client namespace is agent-1
	cases := []struct {
		name       string
		body       string
		header     string
		wantStatus int
		wantCode   string
		wantBranch string
		wantClient string
	}{
		{
			name:       "body_foreign_client_id_rejected",
			body:       `{"name":"Draft One","client_id":"other-agent"}`,
			wantStatus: http.StatusForbidden,
			wantCode:   "AGENT-CLIENT-MISMATCH",
		},
		{
			name:       "header_foreign_client_id_rejected",
			body:       `{"name":"Draft One"}`,
			header:     "other-agent",
			wantStatus: http.StatusForbidden,
			wantCode:   "AGENT-CLIENT-MISMATCH",
		},
		{
			name:       "absent_client_id_uses_token_client",
			body:       `{"name":"Draft One"}`,
			wantStatus: http.StatusCreated,
			wantBranch: "branches/agent-1/draft-one",
			wantClient: "agent-1",
		},
		{
			name:       "matching_client_id_allowed",
			body:       `{"name":"Draft One","client_id":"agent-1"}`,
			wantStatus: http.StatusCreated,
			wantBranch: "branches/agent-1/draft-one",
			wantClient: "agent-1",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := newAgentTestRouter(t)
			path := "/api/v1/projects/proj-1/agent/sandboxes"
			var w *httptest.ResponseRecorder
			if tc.header != "" {
				req := httptest.NewRequest(http.MethodPost, path, strings.NewReader(tc.body))
				req.Header.Set("Content-Type", "application/json")
				req.Header.Set("X-User-Id", "agent-1")
				req.Header.Set("X-Test-Client-ID", "agent-1")
				req.Header.Set("X-Agent-Client", tc.header)
				req.Header.Set("X-Test-Capabilities", "read,propose:abox,propose:tbox")
				w = httptest.NewRecorder()
				r.ServeHTTP(w, req)
			} else {
				w = agentRequestWithClient(r, http.MethodPost, path, "agent-1", "agent-1", "read,propose:abox,propose:tbox", tc.body)
			}

			// then: foreign overrides are refused; otherwise the branch is namespaced to the token client
			if w.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body=%s)", w.Code, tc.wantStatus, w.Body.String())
			}
			if tc.wantCode != "" && !strings.Contains(w.Body.String(), tc.wantCode) {
				t.Errorf("body = %s, want %s", w.Body.String(), tc.wantCode)
			}
			if tc.wantBranch != "" {
				var sandbox struct {
					ClientID   string `json:"client_id"`
					BranchName string `json:"branch_name"`
				}
				_ = json.Unmarshal(w.Body.Bytes(), &sandbox)
				if sandbox.BranchName != tc.wantBranch {
					t.Errorf("branch_name = %q, want %q", sandbox.BranchName, tc.wantBranch)
				}
				if sandbox.ClientID != tc.wantClient {
					t.Errorf("client_id = %q, want %q", sandbox.ClientID, tc.wantClient)
				}
			}
		})
	}
}

// TestAgentProposal_ForeignSandbox_ReturnsClientMismatch verifies another
// machine client cannot add proposals or run the gate on a foreign sandbox.
func TestAgentProposal_ForeignSandbox_ReturnsClientMismatch(t *testing.T) {
	// given: a sandbox owned by client agent-1
	r := newAgentTestRouter(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	proposalPath := "/api/v1/projects/proj-1/agent/sandboxes/" + sandboxID + "/proposals"
	gatePath := "/api/v1/projects/proj-1/agent/sandboxes/" + sandboxID + "/gate"

	// when: client agent-2 tries to add a proposal and run the gate
	proposalW := agentRequestWithClient(r, http.MethodPost, proposalPath, "agent-2", "agent-2", "read,propose:tbox", `{"entity_type":"class","payload":{"id":"C1","label":"C1"}}`)
	gateW := agentRequestWithClient(r, http.MethodPost, gatePath, "agent-2", "agent-2", "read,propose:tbox", "")

	// then: both are denied with a client mismatch
	for name, w := range map[string]*httptest.ResponseRecorder{"proposal": proposalW, "gate": gateW} {
		if w.Code != http.StatusForbidden {
			t.Errorf("%s status = %d, want 403 (body=%s)", name, w.Code, w.Body.String())
		}
		if !strings.Contains(w.Body.String(), "AGENT-CLIENT-MISMATCH") {
			t.Errorf("%s body = %s, want AGENT-CLIENT-MISMATCH", name, w.Body.String())
		}
	}
}

// TestAgentPolicy_DeniedScopeCannotBeGranted verifies policy updates reject
// denied scopes.
func TestAgentPolicy_DeniedScopeCannotBeGranted(t *testing.T) {
	// given: an agent handler
	r := newAgentTestRouter(t)

	// when: a policy tries to grant write:direct
	w := agentRequest(r, http.MethodPut, "/api/v1/projects/proj-1/agent/policy", "owner-1", "", `{"allowed_scopes":["read","write:direct"]}`)
	okW := agentRequest(r, http.MethodPut, "/api/v1/projects/proj-1/agent/policy", "owner-1", "", `{"allowed_scopes":["read","propose:abox"]}`)
	getW := agentRequest(r, http.MethodGet, "/api/v1/projects/proj-1/agent/policy", "owner-1", "", "")

	// then: denied scope is rejected and valid policy persists with denied list
	if w.Code != http.StatusBadRequest {
		t.Errorf("denied grant status=%d, want 400", w.Code)
	}
	if okW.Code != http.StatusOK {
		t.Errorf("valid policy status=%d body=%s", okW.Code, okW.Body.String())
	}
	if !strings.Contains(getW.Body.String(), `"denied_scopes":["write:direct","merge:self","publish:public"]`) {
		t.Errorf("policy body = %s", getW.Body.String())
	}
}
