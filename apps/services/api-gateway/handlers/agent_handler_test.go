package handlers

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

// Validates: US-agent.sandbox.create-draft
// Validates: US-agent.authoring.propose-changes
// Validates: US-agent.gate.run-deterministic-gate
// Validates: US-agent.autonomy.define-boundaries

func newAgentTestRouter(t *testing.T) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	h := NewAgentHandler()
	r := gin.New()
	r.Use(func(c *gin.Context) {
		c.Set(string(auth.CtxKeyUserID), c.GetHeader("X-User-Id"))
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
	return r
}

func agentRequest(r *gin.Engine, method, path, user, caps, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	if body != "" {
		req.Header.Set("Content-Type", "application/json")
	}
	if user != "" {
		req.Header.Set("X-User-Id", user)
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
	// given: a sandbox with a draft that has no label/id
	r := newAgentTestRouter(t)
	sandboxID := createTestSandbox(t, r, "proj-1")
	propW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/proposals", "agent-1", "read,propose:tbox", `{"entity_type":"class","payload":{"comment":"no id"}}`)
	if propW.Code != http.StatusCreated {
		t.Fatalf("proposal status=%d", propW.Code)
	}

	// when: the deterministic gate runs
	gateW := agentRequest(r, http.MethodPost, "/api/v1/projects/proj-1/agent/sandboxes/"+sandboxID+"/gate", "agent-1", "read,propose:tbox", "")

	// then: the gate rejects the draft with reasons
	if gateW.Code != http.StatusUnprocessableEntity || !strings.Contains(gateW.Body.String(), `"decision":"rejected"`) {
		t.Errorf("gate status=%d body=%s", gateW.Code, gateW.Body.String())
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
