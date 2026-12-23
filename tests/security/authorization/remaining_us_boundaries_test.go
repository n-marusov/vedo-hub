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
		{"direct_write", http.MethodPost, "/ontologies/" + ontA + "/individuals", `{"label":"X","class_id":"Person"}`},
		{"merge", http.MethodPost, "/projects/" + projPublicA + "/repository/branches/merge", `{}`},
		{"publish", http.MethodPost, "/projects/" + projPublicA + "/releases", `{"tag_name":"v1","commit_id":"abc"}`},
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
			assertStatus(t, resp, 403, tc.name)
			assertBodyContains(t, body, "FORBIDDEN_CAPABILITY_SCOPE", tc.name)
		})
	}
}

// TestAgentBoundary_CrossTenantSandbox_Denied verifies a sandbox created in one
// project cannot be read through another project path.
func TestAgentBoundary_CrossTenantSandbox_Denied(t *testing.T) {
	// given: an agent creates a sandbox in project A
	token := agentToken(t, "agent_boundary_2", []string{"read", "propose:abox", "propose:tbox"})
	createResp := doRequest(t, http.MethodPost, apiBase+"/projects/"+projPublicA+"/agent/sandboxes",
		[]byte(`{"name":"cross-tenant","client_id":"agent_boundary_2"}`), token, idemKey("agent-sandbox-create"))
	if createResp == nil {
		return
	}
	defer createResp.Body.Close()
	createBody := readBody(t, createResp)
	assertStatus(t, createResp, 201, "create sandbox")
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
	assertStatus(t, resp, 404, "cross-tenant sandbox read")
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
	assertStatus(t, resp, 403, "viewer audit access")
	assertBodyContains(t, body, "FORBIDDEN_ADMIN_ONLY", "audit admin-only")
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
	assertStatus(t, resp, 403, "mcp read scope violation")
	assertBodyContains(t, body, "FORBIDDEN_CAPABILITY_SCOPE", "read scope required")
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
		assertStatus(t, starResp, 200, "viewer star")
	}
	if issueResp != nil {
		defer issueResp.Body.Close()
		assertStatus(t, issueResp, 201, "viewer issue")
	}

	// when: the viewer tries to request a payout for another owner's commission
	payoutResp := doRequest(t, http.MethodPost, apiBase+"/commissions/com-alice-1/payout", nil, viewerJWT, idemKey("viewer-payout"))
	if payoutResp == nil {
		return
	}
	defer payoutResp.Body.Close()
	payoutBody := readBody(t, payoutResp)

	// then: the owner-scoped check denies it
	assertStatus(t, payoutResp, 403, "commission payout IDOR")
	assertBodyContains(t, payoutBody, "FORBIDDEN_NOT_OWNER", "payout owner check")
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
	assertStatus(t, resp, 404, "DOI on missing release")
}
