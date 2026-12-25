package handlers

// Validates: ADR-DES.API.write-path-invariant
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: BR-integrity.agent-autonomy-boundary
// Validates: REQ-FR-agent.assist.propose-changes

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

type forwardedMR struct {
	Method string
	Path   string
	Body   map[string]any
	Called bool
}

func newMRGuardRouter(t *testing.T, forwarded *forwardedMR) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	next := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		forwarded.Called = true
		forwarded.Method = r.Method
		forwarded.Path = r.URL.Path
		raw, _ := io.ReadAll(r.Body)
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &forwarded.Body)
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusCreated)
		_, _ = w.Write([]byte(`{"iid":1,"state":"opened"}`))
	})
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
	r.POST("/api/v1/projects/:id/merge_requests", NewAgentMergeRequestGuard(next))
	return r
}

func dispatchMRGuard(r *gin.Engine, user, client, caps, body string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/merge_requests", strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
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

func TestAgentMRGuard_MachineBranchInNamespace_ForwardsWithTokenIdentity(t *testing.T) {
	// given: a machine principal whose client namespace is agent-1
	forwarded := &forwardedMR{}
	r := newMRGuardRouter(t, forwarded)
	body := `{"source_branch":"branches/agent-1/draft-one","target_branch":"main","title":"Agent draft","description":"d","author_id":"spoofed","author_name":"Spoofed User"}`

	// when: an MR is opened from the agent's own branch with spoofed author fields
	w := dispatchMRGuard(r, "agent-1", "agent-1", "read,mr:create", body)

	// then: the request is forwarded with token-derived author identity, never the spoofed one
	if w.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body=%s)", w.Code, w.Body.String())
	}
	if !forwarded.Called {
		t.Fatalf("versioning handler was not called")
	}
	if forwarded.Method != http.MethodPost || forwarded.Path != "/api/v1/projects/proj-1/merge_requests" {
		t.Errorf("forwarded %s %s", forwarded.Method, forwarded.Path)
	}
	if got, _ := forwarded.Body["source_branch"].(string); got != "branches/agent-1/draft-one" {
		t.Errorf("source_branch = %q", got)
	}
	if got, _ := forwarded.Body["author_id"].(string); got != "agent-1" {
		t.Errorf("author_id = %q, want token identity agent-1", got)
	}
	if got, _ := forwarded.Body["author_name"].(string); got != "agent-1" {
		t.Errorf("author_name = %q, want token identity agent-1", got)
	}
}

func TestAgentMRGuard_ForeignOrUnprefixedSourceBranch_ReturnsNamespaceViolation(t *testing.T) {
	// given: machine principals in the agent-1 namespace
	cases := []string{"branches/other-agent/draft-one", "feature/draft-one", "main", ""}
	for _, sourceBranch := range cases {
		t.Run("source_"+sourceBranch, func(t *testing.T) {
			forwarded := &forwardedMR{}
			r := newMRGuardRouter(t, forwarded)
			body := `{"source_branch":"` + sourceBranch + `","target_branch":"main","title":"Agent draft"}`

			// when: an MR is opened from outside branches/agent-1/
			w := dispatchMRGuard(r, "agent-1", "agent-1", "mr:create", body)

			// then: the guard rejects it and the versioning handler never runs
			if w.Code != http.StatusForbidden && sourceBranch != "" {
				t.Fatalf("status = %d, want 403 (body=%s)", w.Code, w.Body.String())
			}
			if sourceBranch == "" && w.Code != http.StatusBadRequest {
				t.Fatalf("empty source_branch status = %d, want 400 (body=%s)", w.Code, w.Body.String())
			}
			if forwarded.Called {
				t.Fatalf("versioning handler must not be called for source_branch %q", sourceBranch)
			}
			if sourceBranch != "" && !strings.Contains(w.Body.String(), "AGENT-BRANCH-NAMESPACE-VIOLATION") {
				t.Errorf("body = %s, want AGENT-BRANCH-NAMESPACE-VIOLATION", w.Body.String())
			}
		})
	}
}

func TestAgentMRGuard_TargetUnderBranches_ReturnsNamespaceViolation(t *testing.T) {
	// given: a machine principal opening an MR into a branch namespace
	cases := []string{"branches/agent-1/main", "branches/other-agent/main"}
	for _, targetBranch := range cases {
		t.Run("target_"+targetBranch, func(t *testing.T) {
			forwarded := &forwardedMR{}
			r := newMRGuardRouter(t, forwarded)
			body := `{"source_branch":"branches/agent-1/draft-one","target_branch":"` + targetBranch + `","title":"Agent draft"}`

			// when: the target branch sits under branches/
			w := dispatchMRGuard(r, "agent-1", "agent-1", "mr:create", body)

			// then: the guard rejects the MR before forwarding
			if w.Code != http.StatusForbidden {
				t.Fatalf("status = %d, want 403 (body=%s)", w.Code, w.Body.String())
			}
			if !strings.Contains(w.Body.String(), "AGENT-BRANCH-NAMESPACE-VIOLATION") {
				t.Errorf("body = %s, want AGENT-BRANCH-NAMESPACE-VIOLATION", w.Body.String())
			}
			if forwarded.Called {
				t.Fatalf("versioning handler must not be called for target %q", targetBranch)
			}
		})
	}
}

func TestAgentMRGuard_HumanToken_PassesThroughUnchanged(t *testing.T) {
	// given: a human principal without capability claims
	forwarded := &forwardedMR{}
	r := newMRGuardRouter(t, forwarded)
	body := `{"source_branch":"feature/human-work","target_branch":"main","title":"Human MR","author_id":"alice","author_name":"Alice"}`

	// when: the human opens an MR from a regular feature branch
	w := dispatchMRGuard(r, "alice", "", "", body)

	// then: the guard forwards the body unchanged
	if w.Code != http.StatusCreated {
		t.Fatalf("status = %d, want 201 (body=%s)", w.Code, w.Body.String())
	}
	if !forwarded.Called {
		t.Fatalf("versioning handler was not called")
	}
	if got, _ := forwarded.Body["source_branch"].(string); got != "feature/human-work" {
		t.Errorf("source_branch = %q, want feature/human-work", got)
	}
	if got, _ := forwarded.Body["author_id"].(string); got != "alice" {
		t.Errorf("author_id = %q, want unchanged alice", got)
	}
	if got, _ := forwarded.Body["author_name"].(string); got != "Alice" {
		t.Errorf("author_name = %q, want unchanged Alice", got)
	}
}

func TestAgentMRGuard_MalformedMachineBody_ReturnsBadRequest(t *testing.T) {
	// given: a machine principal sending malformed JSON
	forwarded := &forwardedMR{}
	r := newMRGuardRouter(t, forwarded)

	// when: the request body cannot be parsed
	w := dispatchMRGuard(r, "agent-1", "agent-1", "mr:create", `{"source_branch":`)

	// then: the guard rejects it with 400 and never forwards
	if w.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400 (body=%s)", w.Code, w.Body.String())
	}
	if forwarded.Called {
		t.Fatalf("versioning handler must not be called for malformed body")
	}
}
