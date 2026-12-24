package auth

// Validates: US-agent.autonomy.define-boundaries
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: REQ-NFR-security.security.llm-write-human-approval

import (
	"net/http"
	"testing"
)

func TestMachineCapability_ReadScope_AllowsGetAndQuery(t *testing.T) {
	// given: a machine token with only the read capability
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		Roles:        []string{},
		Capabilities: []string{CapabilityRead},
	})

	// when: GET introspection and POST sparql are dispatched
	getW := execMiddleware(defaultConfig(), http.MethodGet, "/api/v1/projects/1/introspection", token)
	queryW := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/sparql", token)

	// then: both are allowed
	if getW.Code != http.StatusOK {
		t.Errorf("GET introspection status = %d, want 200", getW.Code)
	}
	if queryW.Code != http.StatusOK {
		t.Errorf("POST sparql status = %d, want 200", queryW.Code)
	}
}

func TestMachineCapability_DirectWriteAndPublish_AreDeniedAndAudited(t *testing.T) {
	// given: a machine token claiming read, propose:abox, mr:create
	audit := &testAuditLogger{}
	cfg := defaultConfig()
	cfg.AuditWriter = audit
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		Capabilities: []string{CapabilityRead, CapabilityProposeABox, CapabilityMRCreate},
	})

	// when: the agent attempts direct ontology write, publish, and merge
	writeW := execMiddleware(cfg, http.MethodPost, "/api/v1/ontologies/o1/individuals", token)
	publishW := execMiddleware(cfg, http.MethodPost, "/api/v1/projects/1/releases", token)
	mergeW := execMiddleware(cfg, http.MethodPost, "/api/v1/projects/1/repository/branches/merge", token)

	// then: all are denied with the capability scope error and audited
	for name, w := range map[string]struct {
		code int
		body string
	}{
		"write":   {writeW.Code, writeW.Body.String()},
		"publish": {publishW.Code, publishW.Body.String()},
		"merge":   {mergeW.Code, mergeW.Body.String()},
	} {
		if w.code != http.StatusForbidden {
			t.Errorf("%s status = %d, want 403", name, w.code)
		}
		if !containsString(w.body, ErrCapabilityScope) {
			t.Errorf("%s body = %s, want %s", name, w.body, ErrCapabilityScope)
		}
	}
	if len(audit.events) < 3 {
		t.Fatalf("audit events = %d, want >= 3", len(audit.events))
	}
	for _, event := range audit.events {
		if event.Reason != ErrCapabilityScope {
			t.Errorf("audit reason = %q, want %q", event.Reason, ErrCapabilityScope)
		}
	}
}

func TestMachineCapability_MergeRequestScope_AllowsMRCreate(t *testing.T) {
	// given: a machine token with mr:create
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		Capabilities: []string{CapabilityRead, CapabilityMRCreate},
	})

	// when: the agent opens a merge request
	w := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/projects/1/merge_requests", token)

	// then: the capability gate allows it to reach the route
	if w.Code != http.StatusOK {
		t.Errorf("POST merge_requests status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
}

func TestMachineCapability_ProposeScope_AllowsSandboxWritesOnly(t *testing.T) {
	// given: a machine token with propose:abox only
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		Capabilities: []string{CapabilityRead, CapabilityProposeABox},
	})

	// when: the agent creates a sandbox and a proposal, but tries human acceptance
	sandboxW := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/projects/1/agent/sandboxes", token)
	proposalW := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/projects/1/agent/sandboxes/sb1/proposals", token)
	acceptW := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/projects/1/agent/sandboxes/sb1/proposals/p1/accept", token)

	// then: sandbox/proposal are allowed and acceptance is denied
	if sandboxW.Code != http.StatusOK {
		t.Errorf("sandbox status = %d, want 200", sandboxW.Code)
	}
	if proposalW.Code != http.StatusOK {
		t.Errorf("proposal status = %d, want 200", proposalW.Code)
	}
	if acceptW.Code != http.StatusForbidden {
		t.Errorf("accept status = %d, want 403", acceptW.Code)
	}
}

func TestMachineCapability_DeniedScopeClaim_RejectsEvenReads(t *testing.T) {
	// given: a token that attempts to carry a denied scope
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		Capabilities: []string{CapabilityRead, CapabilityWriteDirect},
	})

	// when: even a read request is dispatched
	w := execMiddleware(defaultConfig(), http.MethodGet, "/api/v1/projects/1/introspection", token)

	// then: the token is rejected
	if w.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", w.Code)
	}
}

func TestHumanToken_StandardOIDCScope_TreatedAsHuman(t *testing.T) {
	// given: a Keycloak access token carries the standard OIDC scope claim
	token := signTestToken(&AuthClaims{
		UserID: "human-1",
		Roles:  []string{"Viewer"},
		Scope:  "openid profile email",
	})

	// when: the human performs a read
	w := execMiddleware(defaultConfig(), http.MethodGet, "/api/v1/dashboard", token)

	// then: it is authorized by role, not rejected as a machine principal
	if w.Code != http.StatusOK {
		t.Errorf("GET dashboard status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
}

func TestMachineCapability_ScopeClaim_ReadAllowsGet(t *testing.T) {
	// given: a machine token that carries its capability in the OAuth scope claim
	token := signTestToken(&AuthClaims{
		UserID: "agent-1",
		Roles:  []string{},
		Scope:  "read openid",
	})

	// when: the agent performs a read
	w := execMiddleware(defaultConfig(), http.MethodGet, "/api/v1/dashboard", token)

	// then: the read capability is honored
	if w.Code != http.StatusOK {
		t.Errorf("GET dashboard status = %d, want 200 (body=%s)", w.Code, w.Body.String())
	}
}

func TestHumanToken_NoCapabilities_RemainsAllowed(t *testing.T) {
	// given: a human token with Owner role and no capability claims
	token := signTestToken(&AuthClaims{UserID: "human-1", Roles: []string{"Owner"}})

	// when: the human performs a release publish
	w := execMiddleware(defaultConfig(), http.MethodPost, "/api/v1/projects/1/releases", token)

	// then: role-based authorization is unchanged
	if w.Code != http.StatusOK {
		t.Errorf("human publish status = %d, want 200", w.Code)
	}
}

func containsString(haystack, needle string) bool {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return true
		}
	}
	return false
}
