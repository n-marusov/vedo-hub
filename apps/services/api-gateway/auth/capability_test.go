package auth

// Validates: US-agent.autonomy.define-boundaries
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: REQ-NFR-security.security.llm-write-human-approval

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"github.com/golang-jwt/jwt/v5"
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

func TestMachineCapability_RepositoryWritesAndMRMerge_AreDenied(t *testing.T) {
	// given: a machine token carrying every grantable capability
	token := signTestToken(&AuthClaims{
		UserID:       "agent-1",
		VedoClientID: "agent-1",
		Capabilities: []string{CapabilityRead, CapabilityProposeABox, CapabilityProposeTBox, CapabilityMRCreate},
	})

	// when: the agent tries branch creation, commit creation and MR merge
	cases := map[string]struct {
		method string
		path   string
	}{
		"branch_create": {http.MethodPost, "/api/v1/projects/1/repository/branches"},
		"commit_create": {http.MethodPost, "/api/v1/projects/1/repository/commits"},
		"mr_merge":      {http.MethodPut, "/api/v1/projects/1/merge_requests/1/merge"},
	}

	// then: each machine write beyond the proposal surface is denied
	for name, tc := range cases {
		w := execMiddleware(defaultConfig(), tc.method, tc.path, token)
		if w.Code != http.StatusForbidden {
			t.Errorf("%s status = %d, want 403 (body=%s)", name, w.Code, w.Body.String())
		}
		if !containsString(w.Body.String(), ErrCapabilityScope) {
			t.Errorf("%s body = %s, want %s", name, w.Body.String(), ErrCapabilityScope)
		}
	}
}

func TestResolveClientID_ClaimsPriority_ResolvesInOrder(t *testing.T) {
	// given: tokens with overlapping client identity claims
	cases := []struct {
		name   string
		claims AuthClaims
		want   string
		source string
	}{
		{
			name:   "vedo_client_id_highest",
			claims: AuthClaims{UserID: "user-1", RegisteredClaims: jwt.RegisteredClaims{Subject: "sub-1"}, VedoClientID: "client-a", ClientID: "client-b", AZP: "client-c"},
			want:   "client-a",
			source: "vedo_client_id",
		},
		{
			name:   "client_id_next",
			claims: AuthClaims{UserID: "user-1", RegisteredClaims: jwt.RegisteredClaims{Subject: "sub-1"}, ClientID: "client-b", AZP: "client-c"},
			want:   "client-b",
			source: "client_id",
		},
		{
			name:   "azp_next",
			claims: AuthClaims{UserID: "user-1", RegisteredClaims: jwt.RegisteredClaims{Subject: "sub-1"}, AZP: "client-c"},
			want:   "client-c",
			source: "azp",
		},
		{
			name:   "user_id_fallback",
			claims: AuthClaims{UserID: "user-1", RegisteredClaims: jwt.RegisteredClaims{Subject: "sub-1"}},
			want:   "user-1",
			source: "user_id",
		},
		{
			name:   "sub_fallback",
			claims: AuthClaims{RegisteredClaims: jwt.RegisteredClaims{Subject: "sub-1"}},
			want:   "sub-1",
			source: "sub",
		},
		{
			name:   "empty_claims",
			claims: AuthClaims{},
			want:   "",
			source: "",
		},
	}

	// when: ResolveClientID is evaluated
	// then: the documented claim priority wins
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, source := ResolveClientID(&tc.claims)
			if got != tc.want || source != tc.source {
				t.Errorf("ResolveClientID = (%q, %q), want (%q, %q)", got, source, tc.want, tc.source)
			}
		})
	}
}

func TestMiddleware_MachineToken_SetsClientIDContext(t *testing.T) {
	// given: a machine token carrying vedo_client_id
	token := signTestToken(&AuthClaims{
		UserID:       "user-agent-1",
		VedoClientID: "e2e-agent",
		Capabilities: []string{CapabilityRead},
	})

	// when: the request traverses the auth middleware
	clientID, status := execMiddlewareClientID(defaultConfig(), http.MethodGet, "/api/v1/projects/1/introspection", token)

	// then: the resolved client identity is exposed to downstream handlers
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200", status)
	}
	if clientID != "e2e-agent" {
		t.Errorf("CtxKeyClientID = %q, want e2e-agent", clientID)
	}
}

func TestMiddleware_HumanToken_LeavesClientIDEmpty(t *testing.T) {
	// given: a human token without client identity claims
	token := signTestToken(&AuthClaims{UserID: "human-1", Roles: []string{"Owner"}})

	// when: the request traverses the auth middleware
	clientID, status := execMiddlewareClientID(defaultConfig(), http.MethodGet, "/api/v1/dashboard", token)

	// then: no machine client identity is set
	if status != http.StatusOK {
		t.Fatalf("status = %d, want 200", status)
	}
	if clientID != "" {
		t.Errorf("CtxKeyClientID = %q, want empty for human token", clientID)
	}
}

func execMiddlewareClientID(cfg *Config, method, path, token string) (string, int) {
	gin.SetMode(gin.TestMode)
	engine := gin.New()
	engine.Use(NewMiddleware(cfg))
	engine.Any("/*path", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"client_id": c.GetString(string(CtxKeyClientID))})
	})
	req, _ := http.NewRequestWithContext(context.Background(), method, path, nil)
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("X-Trace-Id", "test-client-trace")
	w := httptest.NewRecorder()
	engine.ServeHTTP(w, req)
	var body struct {
		ClientID string `json:"client_id"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &body)
	return body.ClientID, w.Code
}

func containsString(haystack, needle string) bool {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return true
		}
	}
	return false
}
