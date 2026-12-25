//go:build integration

// Security negative tests for agent, social, and MCP boundaries.
//
// Validates: ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: ADR-DES.DATA.mcp-audit-strategy
// Validates: US-agent.gate.run-deterministic-gate

package authorization

import (
	"net/http"
	"strings"
	"testing"
	"time"
)

// requireStatus fails the test immediately when the response status differs.
// Unlike the permissive shared helper, this is intentionally strict: a
// boundary test must never pass on an unexpected status code.
func requireStatus(t *testing.T, resp *http.Response, expected int, description string) {
	t.Helper()
	if resp == nil {
		t.Fatalf("%s: expected HTTP %d, got nil response", description, expected)
	}
	if resp.StatusCode != expected {
		t.Fatalf("%s: expected HTTP %d, got %d", description, expected, resp.StatusCode)
	}
}

func requireBodyContains(t *testing.T, body, needle, description string) {
	t.Helper()
	if !strings.Contains(body, needle) {
		t.Fatalf("%s: expected body to contain %q, got %s", description, needle, body)
	}
}

func requireBodyNotContains(t *testing.T, body, needle, description string) {
	t.Helper()
	if strings.Contains(body, needle) {
		t.Fatalf("%s: body must not contain %q, got %s", description, needle, body)
	}
}

func agentToken(t *testing.T, userID string, capabilities []string) string {
	t.Helper()
	token, err := mintJWT(testUserSpec{
		userID:       userID,
		roles:        []string{},
		tenantID:     "tenant_A",
		capabilities: capabilities,
	}, 15*time.Minute)
	if err != nil {
		t.Fatalf("mint agent JWT: %v", err)
	}
	return token
}

// TestAgentBoundary_DirectWriteMergePublish_Denied verifies an agent token
// with only allowed scopes cannot directly write, merge, or publish.
func TestAgentBoundary_DirectWriteMergePublish_Denied(t *testing.T) {
	// given: an agent token with read, propose:abox, mr:create
	token := agentToken(t, "agent_boundary_1", []string{"read", "propose:abox", "mr:create"})

	// when: direct write, merge, and publish are attempted
	cases := []struct {
		name   string
		method string
		path   string
		body   string
	}{
		{"direct_write", http.MethodPost, "/ontologies/" + ontA + "/individuals", `{"id":"agent-denied-individual","label":"X","class_id":"Person"}`},
		{"merge", http.MethodPost, "/projects/" + projPublicA + "/repository/branches/merge", `{}`},
		{"publish", http.MethodPost, "/projects/" + projPublicA + "/releases", `{"tag_name":"v-agent-denied","commit_id":"agent-denied-commit"}`},
		{"human_accept", http.MethodPost, "/projects/" + projPublicA + "/agent/sandboxes/sb1/proposals/p1/accept", `{}`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// then: each request is denied by the capability boundary and audited
			resp := doRequest(t, tc.method, apiBase+tc.path, []byte(tc.body), token, idemKey("agent-"+tc.name))
			if resp == nil {
				return
			}
			defer resp.Body.Close()
			body := readBody(t, resp)
			requireStatus(t, resp, 403, tc.name)
			requireBodyContains(t, body, "FORBIDDEN_CAPABILITY_SCOPE", tc.name)
		})
	}

	// then: the denied publish left no release behind
	maintainerJWT, ok := setupTest(t, userMaintainerA)
	if !ok {
		return
	}
	releasesResp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projPublicA+"/releases", nil, maintainerJWT, "")
	requireStatus(t, releasesResp, 200, "list releases after denied publish")
	defer releasesResp.Body.Close()
	requireBodyNotContains(t, readBody(t, releasesResp), "v-agent-denied",
		"denied publish must not create a release")

	// then: the denied direct write left no individual behind
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	individualResp := doRequest(t, http.MethodGet, apiBase+"/ontologies/"+ontA+"/individuals/agent-denied-individual", nil, ownerJWT, "")
	defer individualResp.Body.Close()
	requireStatus(t, individualResp, 404, "denied direct write must not create an individual")
}

// TestAgentBoundary_CrossTenantSandbox_Denied verifies a sandbox created in one
// project cannot be read through another project path.
func TestAgentBoundary_CrossTenantSandbox_Denied(t *testing.T) {
	// given: an agent creates a sandbox in project A (real project so the
	// versioning branch pipeline can ensure branches/{client}/* exists)
	ownerJWT, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}
	projectID := createSecurityProject(t, ownerJWT, "agent-cross-tenant")
	token := agentToken(t, "agent_boundary_2", []string{"read", "propose:abox", "propose:tbox"})
	createResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projectID+"/agent/sandboxes",
		[]byte(`{"name":"cross-tenant","client_id":"agent_boundary_2"}`), token, idemKey("agent-sandbox-create"))
	if createResp == nil {
		return
	}
	defer createResp.Body.Close()
	createBody := readBody(t, createResp)
	requireStatus(t, createResp, 201, "create sandbox")
	var sandboxID string
	if idx := strings.Index(createBody, `"id":"`); idx >= 0 {
		rest := createBody[idx+len(`"id":"`):]
		if end := strings.Index(rest, `"`); end >= 0 {
			sandboxID = rest[:end]
		}
	}
	if sandboxID == "" {
		t.Fatalf("sandbox id missing: %s", createBody)
	}

	// when: the sandbox is requested via a foreign project path
	resp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projPrivateB+"/agent/sandboxes/"+sandboxID, nil, token, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()

	// then: the foreign sandbox is not exposed (404)
	requireStatus(t, resp, 404, "cross-tenant sandbox read")
}

// TestMcpAuditApi_AdminOnly_BFLA verifies the MCP audit API denies non-admins.
func TestMcpAuditApi_AdminOnly_BFLA(t *testing.T) {
	// given: a viewer token
	viewerJWT, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}

	// when: the viewer lists MCP audit logs
	resp := doRequest(t, http.MethodGet, apiBase+"/audit/mcp", nil, viewerJWT, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: admin-only denial is returned
	requireStatus(t, resp, 403, "viewer audit access")
	requireBodyContains(t, body, "FORBIDDEN_ADMIN_ONLY", "audit admin-only")
}

// TestMcpScopeViolation_ModelRead_Denied verifies a machine token without the
// read capability cannot retrieve model fragments through the MCP read path.
func TestMcpScopeViolation_ModelRead_Denied(t *testing.T) {
	// given: an agent token with only propose:abox (no read)
	token := agentToken(t, "agent_boundary_3", []string{"propose:abox"})

	// when: it requests introspection
	resp := doRequest(t, http.MethodGet, apiBase+"/projects/"+projPublicA+"/introspection", nil, token, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	// then: capability scope denial is returned
	requireStatus(t, resp, 403, "mcp read scope violation")
	requireBodyContains(t, body, "FORBIDDEN_CAPABILITY_SCOPE", "read scope required")
}

// TestSocialBoundary_ViewerActionsAndOwnerPayout verifies viewer social actions
// are allowed while cross-user commission payout is denied.
func TestSocialBoundary_ViewerActionsAndOwnerPayout(t *testing.T) {
	// given: a viewer token
	viewerJWT, ok := setupTest(t, userViewerA)
	if !ok {
		return
	}

	// when: the viewer stars a project and creates an issue
	starResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projPublicA+"/star", nil, viewerJWT, idemKey("viewer-star"))
	issueResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projPublicA+"/issues",
		[]byte(`{"title":"Viewer issue","body":"created by viewer"}`), viewerJWT, idemKey("viewer-issue"))

	// then: both are allowed
	if starResp != nil {
		defer starResp.Body.Close()
		requireStatus(t, starResp, 200, "viewer star")
	}
	if issueResp != nil {
		defer issueResp.Body.Close()
		requireStatus(t, issueResp, 201, "viewer issue")
	}

	// when: a non-owner with a mutation role tries to request a payout for
	// another owner's commission (so the owner check, not the role gate, decides)
	editorJWT, ok := setupTest(t, userEditorA)
	if !ok {
		return
	}
	payoutResp := doRequest(t, http.MethodPost, apiBase+"/commissions/com-alice-1/payout", nil, editorJWT, idemKey("viewer-payout"))
	if payoutResp == nil {
		return
	}
	defer payoutResp.Body.Close()
	payoutBody := readBody(t, payoutResp)

	// then: the owner-scoped check denies it
	requireStatus(t, payoutResp, 403, "commission payout IDOR")
	requireBodyContains(t, payoutBody, "FORBIDDEN_NOT_OWNER", "payout owner check")
}

// TestDoiBoundary_UnpublishedRelease_Denied verifies DOI registration is only
// possible for existing published releases.
func TestDoiBoundary_UnpublishedRelease_Denied(t *testing.T) {
	// given: a maintainer token
	maintainerJWT, ok := setupTest(t, userMaintainerA)
	if !ok {
		return
	}

	// when: DOI registration targets an unknown/unpublished release
	resp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projPublicA+"/releases/missing-release/doi", nil, maintainerJWT, idemKey("doi-missing"))
	if resp == nil {
		return
	}
	defer resp.Body.Close()

	// then: the release is rejected as not found
	requireStatus(t, resp, 404, "DOI on missing release")
}
