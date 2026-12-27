//go:build integration

// M7 Task 11 — API guardrails: critical destructive/merge operations require
// Idempotency-Key before reaching upstream services.
//
// Validates: BR-action.merge-request-workflow
// Validates: ADR-DES.SECURITY.destructive-command-guardrails
// Validates: REQ-FR-ui.experience.dangerous-actions-recovery

package authorization

import (
	"net/http"
	"testing"
)

// TestM7Guardrails_MergeWithoutIdempotencyKey_Returns400 verifies the MR merge
// endpoint rejects a request without Idempotency-Key with 400.
func TestM7Guardrails_MergeWithoutIdempotencyKey_Returns400(t *testing.T) {
	jwt, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}

	resp := doRequest(t, http.MethodPut, apiBase+"/projects/"+projPrivateA+"/merge_requests/1/merge", []byte(`{}`), jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	assertStatusStrict(t, resp, http.StatusBadRequest, "M7 guardrail: MR merge without Idempotency-Key")
	assertBodyContainsStrict(t, body, errInvalidIdempotencyKey, "M7 guardrail: MR merge error code")
}

// TestM7Guardrails_BranchDeleteWithoutIdempotencyKey_Returns400 verifies
// branch deletion requires Idempotency-Key.
func TestM7Guardrails_BranchDeleteWithoutIdempotencyKey_Returns400(t *testing.T) {
	jwt, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}

	resp := doRequest(t, http.MethodDelete, apiBase+"/projects/"+projPrivateA+"/repository/branches/feature-x", nil, jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	assertStatusStrict(t, resp, http.StatusBadRequest, "M7 guardrail: branch delete without Idempotency-Key")
	assertBodyContainsStrict(t, body, errInvalidIdempotencyKey, "M7 guardrail: branch delete error code")
}

// TestM7Guardrails_SavedQueryDeleteWithoutIdempotencyKey_Returns400 verifies
// saved-query deletion requires Idempotency-Key.
func TestM7Guardrails_SavedQueryDeleteWithoutIdempotencyKey_Returns400(t *testing.T) {
	jwt, ok := setupTest(t, userOwnerA)
	if !ok {
		return
	}

	resp := doRequest(t, http.MethodDelete, apiBase+"/projects/"+projPrivateA+"/saved_queries/query-1", nil, jwt, "")
	if resp == nil {
		return
	}
	defer resp.Body.Close()
	body := readBody(t, resp)

	assertStatusStrict(t, resp, http.StatusBadRequest, "M7 guardrail: saved query delete without Idempotency-Key")
	assertBodyContainsStrict(t, body, errInvalidIdempotencyKey, "M7 guardrail: saved query delete error code")
}
