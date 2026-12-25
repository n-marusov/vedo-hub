// @hlv:artifact agent-mr-guard implements ADR-DES.API.write-path-invariant
// @ctx: Machine-principal guard for POST /projects/:id/merge_requests.
//
// Machine principals may only open merge requests from their own branch
// namespace (`branches/{client}/*`) into a non-namespaced target branch
// (typically `main`). Author fields in the body are overwritten with the
// verified token identity so resolve_author() on versioning-service can never
// prefer a spoofed body author.
package handlers

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"

	"vedo-core/src/services/api-gateway/auth"
)

const (
	// maxMergeRequestBodyBytes bounds the buffered MR create body.
	maxMergeRequestBodyBytes = 1 << 20 // 1 MiB
	// ErrAgentBranchNamespaceViolation is returned when a machine principal
	// opens an MR outside its branches/{client}/ namespace.
	ErrAgentBranchNamespaceViolation = "AGENT-BRANCH-NAMESPACE-VIOLATION"
	// ErrAgentInvalidMergeRequest is returned for malformed machine MR bodies.
	ErrAgentInvalidMergeRequest = "AGENT-INVALID-MERGE-REQUEST"
)

// NewAgentMergeRequestGuard wraps the versioning proxy for MR creation.
// Human principals (no capability claims) pass through untouched. Machine
// principals must satisfy the branch namespace contract; the request body is
// rewritten with the token-derived author identity before forwarding.
func NewAgentMergeRequestGuard(next http.Handler) gin.HandlerFunc {
	return func(c *gin.Context) {
		capabilities := c.GetStringSlice(string(auth.CtxKeyCapabilities))
		if len(capabilities) == 0 {
			next.ServeHTTP(c.Writer, c.Request)
			return
		}

		projectID := c.Param("id")
		traceID := c.GetString(string(auth.CtxKeyTraceID))
		userID := c.GetString(string(auth.CtxKeyUserID))
		clientID := c.GetString(string(auth.CtxKeyClientID))
		if clientID == "" {
			clientID = auth.SanitizeClientID(userID)
		}

		rawBody, err := io.ReadAll(io.LimitReader(c.Request.Body, maxMergeRequestBodyBytes+1))
		if err != nil || len(rawBody) > maxMergeRequestBodyBytes {
			agentError(c, http.StatusBadRequest, ErrAgentInvalidMergeRequest, "Merge request body is unreadable or too large.")
			return
		}
		var payload map[string]any
		if err := json.Unmarshal(rawBody, &payload); err != nil || payload == nil {
			agentError(c, http.StatusBadRequest, ErrAgentInvalidMergeRequest, "Merge request body must be a JSON object.")
			return
		}

		sourceBranch := strings.TrimSpace(asString(payload["source_branch"]))
		targetBranch := strings.TrimSpace(asString(payload["target_branch"]))
		if sourceBranch == "" || targetBranch == "" {
			agentError(c, http.StatusBadRequest, ErrAgentInvalidMergeRequest, "source_branch and target_branch are required.")
			return
		}

		namespacePrefix := "branches/" + clientID + "/"
		if clientID == "" || !strings.HasPrefix(sourceBranch, namespacePrefix) {
			slog.Warn("agent.mr.namespace_denied",
				"trace_id", traceID,
				"user_id", userID,
				"client_id", clientID,
				"project_id", projectID,
				"source_branch", sourceBranch,
				"target_branch", targetBranch,
				"reason", "source_branch_outside_client_namespace",
			)
			agentError(c, http.StatusForbidden, ErrAgentBranchNamespaceViolation,
				"Machine principals may only open merge requests from branches/"+clientID+"/.")
			return
		}
		if strings.HasPrefix(targetBranch, "branches/") {
			slog.Warn("agent.mr.namespace_denied",
				"trace_id", traceID,
				"user_id", userID,
				"client_id", clientID,
				"project_id", projectID,
				"source_branch", sourceBranch,
				"target_branch", targetBranch,
				"reason", "target_branch_under_namespace",
			)
			agentError(c, http.StatusForbidden, ErrAgentBranchNamespaceViolation,
				"Merge request target branch must not be under branches/.")
			return
		}

		// Bind author fields to the verified token identity.
		authorID := userID
		if authorID == "" {
			authorID = clientID
		}
		payload["author_id"] = authorID
		payload["author_name"] = authorID
		rewritten, err := json.Marshal(payload)
		if err != nil {
			agentError(c, http.StatusBadRequest, ErrAgentInvalidMergeRequest, "Merge request body could not be rewritten.")
			return
		}
		c.Request.Body = io.NopCloser(bytes.NewReader(rewritten))
		c.Request.ContentLength = int64(len(rewritten))
		c.Request.Header.Set("Content-Type", "application/json")

		slog.Info("agent.mr.allowed",
			"trace_id", traceID,
			"project_id", projectID,
			"user_id", userID,
			"client_id", clientID,
			"source_branch", sourceBranch,
			"target_branch", targetBranch,
		)
		next.ServeHTTP(c.Writer, c.Request)
	}
}
