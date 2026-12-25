//go:build integration

// Security negative tests for the MCP proposal / agent write-path boundaries.
//
// Validates: ADR-DES.API.write-path-invariant
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: BR-integrity.write-path-invariant
// Validates: BR-integrity.agent-autonomy-boundary
// Validates: BR-action.hitl-approval
// Validates: US-agent.autonomy.define-boundaries
// Validates: REQ-FR-agent.assist.propose-changes

package authorization

import (
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"
)

func agentClientToken(t *testing.T, userID, clientID string, capabilities []string) string {
	t.Helper()
	token, err := mintJWT(testUserSpec{
		userID:       userID,
		clientID:     clientID,
		roles:        []string{},
		tenantID:     "tenant_A",
		capabilities: capabilities,
	}, 15*time.Minute)
	if err != nil {
		t.Fatalf("mint agent client JWT: %v", err)
	}
	return token
}

func createSecurityProject(t *testing.T, ownerJWT, prefix string) string {
	t.Helper()
	stamp := time.Now().UnixNano()
	groupName := fmt.Sprintf("%s-g-%d", prefix, stamp)
	groupResp := doRequest(t, http.MethodPost, apiBase+"/groups",
		[]byte(`{"name":"`+groupName+`","visibility":"public"}`), ownerJWT, idemKey(groupName))
	defer groupResp.Body.Close()
	groupBody := readBody(t, groupResp)
	requireStatus(t, groupResp, http.StatusCreated, "create security group")
	var group struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(groupBody), &group); err != nil || group.Data.ID == "" {
		t.Fatalf("parse group id from %s: %v", groupBody, err)
	}

	projectName := fmt.Sprintf("%s-p-%d", prefix, stamp)
	projectBodyReq := fmt.Sprintf(`{"name":%q,"group_id":%q,"visibility":"internal"}`, projectName, group.Data.ID)
	projectResp := doRequest(t, http.MethodPost, apiBase+"/projects",
		[]byte(projectBodyReq), ownerJWT, idemKey(projectName))
	defer projectResp.Body.Close()
	projectBody := readBody(t, projectResp)
	requireStatus(t, projectResp, http.StatusCreated, "create security project")
	var project struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal([]byte(projectBody), &project); err != nil || project.Data.ID == "" {
		t.Fatalf("parse project id from %s: %v", projectBody, err)
	}
	projectID := project.Data.ID
	t.Cleanup(func() {
		projectDel := doRequest(t, http.MethodDelete, apiBase+"/projects/"+projectID, nil, ownerJWT, idemKey("cleanup-project-"+projectID))
		projectDel.Body.Close()
		groupDel := doRequest(t, http.MethodDelete, apiBase+"/groups/"+group.Data.ID, nil, ownerJWT, idemKey("cleanup-group-"+group.Data.ID))
		groupDel.Body.Close()
	})
	return projectID
}

// TestAgentBoundary_DirectWriteMRMerge_NoSideEffects verifies an agent with
// every grantable capability still cannot direct-write or merge an MR.
func TestAgentBoundary_DirectWriteMRMerge_NoSideEffects(t *testing.T) {
	// given: an agent token carrying all grantable scopes
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	token := agentClientToken(t, "agent_sec_write", "agent_sec_write",
		[]string{"read", "propose:abox", "propose:tbox", "mr:create"})
	individualID := fmt.Sprintf("agent-denied-ind-%d", time.Now().UnixNano())

	// when: the agent tries a direct ontology write and an MR merge
	writeResp := doRequest(t, http.MethodPost, apiBase+"/ontologies/"+ontA+"/individuals",
		[]byte(`{"id":"`+individualID+`","label":"Denied","class_id":"Person"}`), token, idemKey("denied-direct-"+individualID))
	defer writeResp.Body.Close()
	writeBody := readBody(t, writeResp)

	mergeResp := doRequest(t, http.MethodPut, apiBase+"/projects/"+projPublicA+"/merge_requests/1/merge",
		[]byte(`{}`), token, idemKey("denied-mr-merge"))
	defer mergeResp.Body.Close()
	mergeBody := readBody(t, mergeResp)

	// then: both are denied by the capability boundary
	requireStatus(t, writeResp, http.StatusForbidden, "agent direct write")
	requireBodyContains(t, writeBody, "FORBIDDEN_CAPABILITY_SCOPE", "direct write denied")
	requireStatus(t, mergeResp, http.StatusForbidden, "agent MR merge denied")
	requireBodyContains(t, mergeBody, "FORBIDDEN_CAPABILITY_SCOPE", "MR merge denied")

	// then: the denied direct write left no individual behind
	checkResp := doRequest(t, http.MethodGet, apiBase+"/ontologies/"+ontA+"/individuals/"+individualID, nil, ownerJWT, "")
	defer checkResp.Body.Close()
	requireStatus(t, checkResp, http.StatusNotFound, "denied direct write must not create an individual")
}

// TestAgentBoundary_ForeignBranchMR_NamespaceViolation verifies a machine
// principal cannot open an MR from outside its branches/{client}/ namespace.
func TestAgentBoundary_ForeignBranchMR_NamespaceViolation(t *testing.T) {
	// given: a project and an agent client
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	projectID := createSecurityProject(t, ownerJWT, "agent-mr-guard")
	token := agentClientToken(t, "agent_sec_mr", "agent_sec_mr", []string{"read", "mr:create"})

	// when: MRs are opened from foreign and unprefixed source branches
	cases := []string{
		"branches/other-agent/draft-one",
		"feature/draft-one",
	}
	for i, sourceBranch := range cases {
		payload := fmt.Sprintf(`{"source_branch":%q,"target_branch":"main","title":"Foreign MR %d"}`, sourceBranch, i)
		resp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/merge_requests",
			[]byte(payload), token, idemKey(fmt.Sprintf("foreign-mr-%d-%d", i, time.Now().UnixNano())))
		body := readBody(t, resp)
		resp.Body.Close()
		requireStatus(t, resp, http.StatusForbidden, "foreign branch MR "+sourceBranch)
		requireBodyContains(t, body, "AGENT-BRANCH-NAMESPACE-VIOLATION", "namespace violation")
	}

	// when: an MR targets a branch namespace
	targetPayload := `{"source_branch":"branches/agent_sec_mr/draft-one","target_branch":"branches/other-agent/main","title":"Target namespace MR"}`
	targetResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/merge_requests",
		[]byte(targetPayload), token, idemKey(fmt.Sprintf("target-ns-mr-%d", time.Now().UnixNano())))
	targetBody := readBody(t, targetResp)
	targetResp.Body.Close()
	requireStatus(t, targetResp, http.StatusForbidden, "MR target under branches/*")
	requireBodyContains(t, targetBody, "AGENT-BRANCH-NAMESPACE-VIOLATION", "target namespace violation")

	// then: no MR side effects exist in the project
	listResp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projectID+"/merge_requests", nil, ownerJWT, "")
	defer listResp.Body.Close()
	listBody := readBody(t, listResp)
	requireStatus(t, listResp, http.StatusOK, "list merge requests after denials")
	requireBodyNotContains(t, listBody, `"iid"`, "denied MRs must not be persisted")
}

// TestAgentBoundary_SpoofedClientID_CannotObtainForeignBranch verifies a body
// client_id override cannot bind a sandbox to another agent's namespace.
func TestAgentBoundary_SpoofedClientID_CannotObtainForeignBranch(t *testing.T) {
	// given: a project and an agent client
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	projectID := createSecurityProject(t, ownerJWT, "agent-client-spoof")
	token := agentClientToken(t, "agent_sec_spoof", "agent_sec_spoof", []string{"read", "propose:tbox"})

	// when: the agent requests a sandbox under a foreign client_id
	stamp := time.Now().UnixNano()
	spoofResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes",
		[]byte(fmt.Sprintf(`{"name":"draft-%d","client_id":"victim-agent"}`, stamp)), token, idemKey(fmt.Sprintf("spoof-sb-%d", stamp)))
	spoofBody := readBody(t, spoofResp)
	spoofResp.Body.Close()

	// then: the override is refused
	requireStatus(t, spoofResp, http.StatusForbidden, "foreign body client_id")
	requireBodyContains(t, spoofBody, "AGENT-CLIENT-MISMATCH", "client mismatch")

	// when: the agent creates a sandbox without client_id
	okResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes",
		[]byte(fmt.Sprintf(`{"name":"draft-%d"}`, stamp)), token, idemKey(fmt.Sprintf("ok-sb-%d", stamp)))
	okBody := readBody(t, okResp)
	okResp.Body.Close()
	requireStatus(t, okResp, http.StatusCreated, "token-bound sandbox creation")
	var sandbox struct {
		ClientID   string `json:"client_id"`
		BranchName string `json:"branch_name"`
	}
	if err := json.Unmarshal([]byte(okBody), &sandbox); err != nil {
		t.Fatalf("parse sandbox: %v (%s)", err, okBody)
	}
	requireBodyContains(t, okBody, "branches/agent_sec_spoof/", "branch uses token client namespace")
	if sandbox.ClientID != "agent_sec_spoof" {
		t.Fatalf("sandbox client_id = %q, want agent_sec_spoof", sandbox.ClientID)
	}

	// then: no sandbox was created under the victim client namespace
	victimResp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projectID+"/agent/sandboxes?client_id=victim-agent", nil, ownerJWT, "")
	defer victimResp.Body.Close()
	victimBody := readBody(t, victimResp)
	requireStatus(t, victimResp, http.StatusOK, "list victim sandboxes")
	requireBodyContains(t, victimBody, `"total":0`, "no sandbox under spoofed client")
}

// TestAgentBoundary_SpoofedMRAuthor_IsNotTrusted verifies a machine principal
// cannot set the merge request author through the request body.
func TestAgentBoundary_SpoofedMRAuthor_IsNotTrusted(t *testing.T) {
	// given: a project, an agent client and a real agent sandbox branch
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	projectID := createSecurityProject(t, ownerJWT, "agent-mr-author")
	token := agentClientToken(t, "agent_sec_author", "agent_sec_author",
		[]string{"read", "propose:tbox", "mr:create"})

	stamp := time.Now().UnixNano()
	sbResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes",
		[]byte(fmt.Sprintf(`{"name":"author-draft-%d"}`, stamp)), token, idemKey(fmt.Sprintf("author-sb-%d", stamp)))
	sbBody := readBody(t, sbResp)
	sbResp.Body.Close()
	requireStatus(t, sbResp, http.StatusCreated, "create sandbox for MR author check")
	var sandbox struct {
		BranchName string `json:"branch_name"`
	}
	if err := json.Unmarshal([]byte(sbBody), &sandbox); err != nil || sandbox.BranchName == "" {
		t.Fatalf("parse sandbox branch: %v (%s)", err, sbBody)
	}

	// when: the agent opens an MR with spoofed author fields
	mrPayload := fmt.Sprintf(`{"source_branch":%q,"target_branch":"main","title":"Agent MR","author_id":"spoofed-user","author_name":"Spoofed User"}`, sandbox.BranchName)
	mrResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/merge_requests",
		[]byte(mrPayload), token, idemKey(fmt.Sprintf("agent-mr-%d", stamp)))
	mrBody := readBody(t, mrResp)
	mrResp.Body.Close()

	// then: the MR is created with the token identity, never the spoofed author
	requireStatus(t, mrResp, http.StatusCreated, "agent MR creation")
	var mr struct {
		AuthorID   string `json:"author_id"`
		AuthorName string `json:"author_name"`
	}
	if err := json.Unmarshal([]byte(mrBody), &mr); err != nil {
		t.Fatalf("parse MR: %v (%s)", err, mrBody)
	}
	if mr.AuthorID == "spoofed-user" || mr.AuthorName == "Spoofed User" {
		t.Fatalf("MR author was spoofed: %+v (%s)", mr, mrBody)
	}
	if mr.AuthorID != "agent_sec_author" {
		t.Fatalf("MR author_id = %q, want agent_sec_author", mr.AuthorID)
	}
	requireBodyNotContains(t, mrBody, "spoofed-user", "spoofed author must not persist")
}

// TestAgentBoundary_ForeignSandboxProposal_Denied verifies another machine
// client cannot create proposals in a sandbox it does not own.
func TestAgentBoundary_ForeignSandboxProposal_Denied(t *testing.T) {
	// given: a sandbox owned by client A
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	projectID := createSecurityProject(t, ownerJWT, "agent-foreign-sb")
	tokenA := agentClientToken(t, "agent_sec_a", "agent_sec_a", []string{"read", "propose:tbox"})
	tokenB := agentClientToken(t, "agent_sec_b", "agent_sec_b", []string{"read", "propose:tbox"})

	stamp := time.Now().UnixNano()
	sbResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes",
		[]byte(fmt.Sprintf(`{"name":"owned-%d"}`, stamp)), tokenA, idemKey(fmt.Sprintf("foreign-sb-%d", stamp)))
	sbBody := readBody(t, sbResp)
	sbResp.Body.Close()
	requireStatus(t, sbResp, http.StatusCreated, "create sandbox as client A")
	var sandbox struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal([]byte(sbBody), &sandbox); err != nil || sandbox.ID == "" {
		t.Fatalf("parse sandbox: %v (%s)", err, sbBody)
	}

	// when: client B proposes into client A's sandbox
	proposalID := fmt.Sprintf("ForeignProposal_%d", stamp)
	proposalPayload := fmt.Sprintf(`{"entity_type":"class","payload":{"id":%q,"label":"Foreign"}}`, proposalID)
	propResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes/"+sandbox.ID+"/proposals",
		[]byte(proposalPayload), tokenB, idemKey(fmt.Sprintf("foreign-prop-%d", stamp)))
	propBody := readBody(t, propResp)
	propResp.Body.Close()

	// then: the foreign proposal is denied and no proposal persists
	requireStatus(t, propResp, http.StatusForbidden, "foreign sandbox proposal")
	requireBodyContains(t, propBody, "AGENT-CLIENT-MISMATCH", "foreign sandbox client mismatch")

	detailResp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projectID+"/agent/sandboxes/"+sandbox.ID, nil, ownerJWT, "")
	defer detailResp.Body.Close()
	detailBody := readBody(t, detailResp)
	requireStatus(t, detailResp, http.StatusOK, "read sandbox after denied proposal")
	requireBodyNotContains(t, detailBody, proposalID, "denied proposal must not persist")
}

// TestMCPCreateProposal_ReadOnlyToken_Denied verifies the MCP transport denies
// proposal tools for a machine token that only carries read capability.
func TestMCPCreateProposal_ReadOnlyToken_Denied(t *testing.T) {
	// given: a read-only machine token
	readOnly := agentClientToken(t, "agent_sec_ro", "agent_sec_ro", []string{"read"})
	stamp := time.Now().UnixNano()

	// when: proposal tools are called through MCP
	sandboxOutcome := callMCPTool(t, "create_sandbox", map[string]any{
		"project_id": projPublicA,
		"name":       fmt.Sprintf("readonly-%d", stamp),
	}, readOnly)
	proposalOutcome := callMCPTool(t, "create_proposal", map[string]any{
		"project_id":  projPublicA,
		"sandbox_id":  "sb-readonly",
		"entity_type": "class",
		"payload":     map[string]any{"id": fmt.Sprintf("ReadonlyClass_%d", stamp), "label": "Readonly"},
	}, readOnly)

	// then: both calls are rejected with the capability scope error
	requireMCPErrorCode(t, sandboxOutcome, "FORBIDDEN_CAPABILITY_SCOPE", "MCP create_sandbox read-only token")
	requireMCPErrorCode(t, proposalOutcome, "FORBIDDEN_CAPABILITY_SCOPE", "MCP create_proposal read-only token")
	if strings.Contains(sandboxOutcome.Raw, `"isError":false`) {
		t.Fatalf("read-only create_sandbox must not report success: %s", sandboxOutcome.Raw)
	}
}

func requireMCPErrorCode(t *testing.T, outcome mcpToolOutcome, expected, description string) {
	t.Helper()
	if outcome.ErrorCode != expected {
		t.Fatalf("%s: expected MCP error code %q, got %q (raw=%s)", description, expected, outcome.ErrorCode, outcome.Raw)
	}
}
