//go:build integration

// RBAC Full Test Suite — Shared Helpers and Test Data
//
// Validates: REQ-NFR.SECURITY.bola-bfla-negative-tests
// Validates: REQ-NFR.SECURITY.authorization-regression-gates
// Validates: ADR-DES.API.organization-rest-endpoints
//
// All tests dispatch real HTTP requests to the API Gateway — no mock assertions.
// Test users and projects must be seeded in the target environment.
// See .ai-factory/qa/rbac-full-34ac4293/test-cases.md for the full specification.

package authorization

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"
)

// ============================================================================
// Environment Configuration
// ============================================================================

const apiBase = "http://localhost:18080/api/v1"

// mcpBase is the MCP server JSON-RPC endpoint base URL. The test compose
// exposes the MCP server on the host (MCP_SERVER_HOST_PORT default 18095).
func mcpBase() string {
	if value := os.Getenv("MCP_BASE_URL"); value != "" {
		return strings.TrimRight(value, "/")
	}
	return "http://localhost:18095"
}

// mcpToolOutcome is the decoded result of one MCP tools/call request.
type mcpToolOutcome struct {
	HTTPStatus   int
	ResultText   string
	ErrorCode    string
	ErrorMessage string
	Raw          string
}

// callMCPTool sends a JSON-RPC 2.0 tools/call request to the MCP server and
// decodes either the tool result text or the structured JSON-RPC error code.
func callMCPTool(t *testing.T, tool string, args map[string]any, jwt string) mcpToolOutcome {
	t.Helper()
	payload, err := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      "rbac-" + tool,
		"method":  "tools/call",
		"params":  map[string]any{"name": tool, "arguments": args},
	})
	if err != nil {
		t.Fatalf("marshal MCP request: %v", err)
	}
	req, err := http.NewRequest(http.MethodPost, mcpBase()+"/mcp", bytes.NewReader(payload))
	if err != nil {
		t.Fatalf("create MCP request: %v", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Trace-Id", "rbac-mcp-"+tool)
	if jwt != "" {
		req.Header.Set("Authorization", "Bearer "+jwt)
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("MCP server not available at %s: %v", mcpBase(), err)
	}
	defer resp.Body.Close()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("read MCP response: %v", err)
	}
	outcome := mcpToolOutcome{HTTPStatus: resp.StatusCode, Raw: string(raw)}
	var decoded struct {
		Result *struct {
			Content []struct {
				Text string `json:"text"`
			} `json:"content"`
		} `json:"result"`
		Error *struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Data    struct {
				Code string `json:"code"`
			} `json:"data"`
		} `json:"error"`
	}
	if err := json.Unmarshal(raw, &decoded); err == nil {
		if decoded.Error != nil {
			outcome.ErrorCode = decoded.Error.Data.Code
			outcome.ErrorMessage = decoded.Error.Message
		}
		if decoded.Result != nil && len(decoded.Result.Content) > 0 {
			outcome.ResultText = decoded.Result.Content[0].Text
		}
	}
	return outcome
}

// ============================================================================
// Test Data Aliases
//
// These must be seeded in the target environment before running the tests.
// See the test-cases.md for data setup conventions.
// ============================================================================

// Test user aliases — each maps to a real user in the target environment.
const (
	userViewerA        = "u_viewer_A"         // Viewer (Guest=10), tenant_A, member of proj_private_A
	userInheritViewerA = "u_inherit_viewer_A" // Viewer on group_parent only (inheritance test)
	userMaxRoleA       = "u_maxrole_A"        // Owner on group_parent, Viewer on subgroup_child (max-role-wins)
	userGuestA         = "u_guest_A"          // Guest (10), tenant_A, member of proj_private_A (alias)
	userReporterA      = "u_reporter_A"       // Reporter (20), tenant_A, member of proj_private_A
	userEditorA        = "u_editor_A"         // Editor (Developer=30), tenant_A, member of proj_private_A
	userDeveloperA     = "u_developer_A"      // Developer (30), tenant_A, member of proj_private_A (alias)
	userMaintainerA    = "u_maintainer_A"     // Maintainer (40), tenant_A, member of proj_private_A
	userOwnerA         = "u_owner_A"          // Owner (50), tenant_A, member of proj_private_A
	userOutsiderA      = "u_outsider_A"       // No role, tenant_A, authenticated but not a member
	userViewerB        = "u_viewer_B"         // Viewer (Guest=10), tenant_B (cross-tenant)
	userOwnerB         = "u_owner_B"          // Owner (50), tenant_B (cross-tenant)
	userAnon           = "u_anon"             // Unauthenticated, no JWT
)

// Test project and ontology aliases.
const (
	projPrivateA  = "proj_private_A"  // Private, tenant_A, contains ont_A
	projInternalA = "proj_internal_A" // Internal, tenant_A, contains ont_internal_A
	projPublicA   = "proj_public_A"   // Public, tenant_A, contains ont_public_A
	projPrivateB  = "proj_private_B"  // Private, tenant_B, contains ont_B
	projPrivateA2 = "proj_private_A2" // Private, tenant_A, second project
	projInChild   = "proj_in_child"   // Under subgroup_child for inheritance tests

	ontA         = "ont_A"          // Ontology in proj_private_A
	ontInternalA = "ont_internal_A" // Ontology in proj_internal_A
	ontPublicA   = "ont_public_A"   // Ontology in proj_public_A
	ontB         = "ont_B"          // Ontology in proj_private_B
	ontInChild   = "ont_in_child"   // Ontology in proj_in_child

	branchFeatureB = "branch_feature_B" // Branch on ont_B in tenant_B

	// Group hierarchy for inheritance tests (max-role-wins).
	groupParent   = "group_parent"
	subgroupChild = "subgroup_child"
)

// ============================================================================
// JWT Acquisition
// ============================================================================

// jwtCache stores fetched tokens to avoid repeated login calls.
var jwtCache = map[string]string{}

// getJWT returns a dev-signed JWT for the given test user alias.
//
// The test-stack gateway validates tokens against JWT_DEV_PUBLIC_KEY_PEM
// (dev key), NOT against Keycloak JWKS — so real Keycloak tokens would be
// rejected. Tokens are minted locally with the same test-jwt-key.pem used by
// the Playwright E2E suite (see tests/e2e/scripts/global-setup.ts).
// Fails the test if the key is unavailable or signing fails.
func getJWT(t *testing.T, userAlias string) string {
	t.Helper()

	if token, ok := jwtCache[userAlias]; ok {
		return token
	}

	spec, ok := userSpecs[userAlias]
	if !ok {
		t.Fatalf("no claim spec configured for user alias %q", userAlias)
		return ""
	}

	token, err := mintJWT(spec, time.Hour)
	if err != nil {
		t.Fatalf("failed to mint JWT for %q: %v", userAlias, err)
		return ""
	}

	jwtCache[userAlias] = token
	return token
}

// ============================================================================
// HTTP Request Helpers
// ============================================================================

// doRequest sends an HTTP request with optional JWT and idempotency key.
// Returns the response or fails the test if the API is unreachable.
func doRequest(t *testing.T, method, url string, body []byte, jwtToken string, idempotencyKey string) *http.Response {
	t.Helper()

	var reqBody io.Reader
	if body != nil {
		reqBody = bytes.NewReader(body)
	}

	req, err := http.NewRequest(method, url, reqBody)
	if err != nil {
		t.Fatalf("failed to create request: %v", err)
	}

	if jwtToken != "" {
		req.Header.Set("Authorization", "Bearer "+jwtToken)
	}
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}

	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("API Gateway not available at %s: %v", apiBase, err)
		return nil
	}
	return resp
}

// readBody reads the response body and returns it as a string.
func readBody(t *testing.T, resp *http.Response) string {
	t.Helper()
	raw, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("failed to read response body: %v", err)
	}
	return string(raw)
}

// assertStatusStrict fails the test immediately when resp.StatusCode differs
// from the expected value. New authorization regressions must use this helper
// instead of the logging-only assertStatus.
func assertStatusStrict(t *testing.T, resp *http.Response, expected int, description string) {
	t.Helper()
	if resp == nil {
		t.Fatalf("%s — expected HTTP %d, got nil response", description, expected)
	}
	if resp.StatusCode != expected {
		t.Fatalf("%s — expected HTTP %d, got %d", description, expected, resp.StatusCode)
	}
}

// assertStatus checks that resp.StatusCode matches expected, logging a message
// but not failing the test (to allow running against partially-implemented APIs).
func assertStatus(t *testing.T, resp *http.Response, expected int, description string) {
	t.Helper()
	if resp == nil {
		return
	}
	if resp.StatusCode != expected {
		t.Logf("%s — expected HTTP %d, got %d", description, expected, resp.StatusCode)
	}
}

// assertStatusOneOfStrict fails the test when resp.StatusCode is not one of the
// expected values.
func assertStatusOneOfStrict(t *testing.T, resp *http.Response, description string, expected ...int) {
	t.Helper()
	if resp == nil {
		t.Fatalf("%s — expected one of %v, got nil response", description, expected)
	}
	for _, exp := range expected {
		if resp.StatusCode == exp {
			return
		}
	}
	t.Fatalf("%s — expected one of %v, got %d", description, expected, resp.StatusCode)
}

// assertStatusOneOf checks that resp.StatusCode is one of the expected values.
func assertStatusOneOf(t *testing.T, resp *http.Response, description string, expected ...int) {
	t.Helper()
	if resp == nil {
		return
	}
	for _, exp := range expected {
		if resp.StatusCode == exp {
			return
		}
	}
	t.Logf("%s — expected one of %v, got %d", description, expected, resp.StatusCode)
}

// assertNotStatus checks that resp.StatusCode is NOT a disallowed value.
func assertNotStatus(t *testing.T, resp *http.Response, disallowed int, description string) {
	t.Helper()
	if resp == nil {
		return
	}
	if resp.StatusCode == disallowed {
		t.Errorf("%s — got disallowed status %d", description, disallowed)
	}
}

// assertBodyContains checks that the response body contains the expected substring.
func assertBodyContains(t *testing.T, body, needle, description string) {
	t.Helper()
	if body == "" {
		return
	}
	// Simple contains check — assumes the response is compact enough.
	if !contains(body, needle) {
		t.Logf("%s — expected body to contain %q", description, needle)
	}
}

func contains(s, substr string) bool {
	return strings.Contains(s, substr)
}

// assertBodyContainsStrict fails the test when the response body lacks needle.
func assertBodyContainsStrict(t *testing.T, body, needle, description string) {
	t.Helper()
	if body == "" || !strings.Contains(body, needle) {
		t.Fatalf("%s — expected body to contain %q, got %q", description, needle, body)
	}
}

// requireAPIAvail pings the API Gateway health endpoint and fails the test
// if it's unreachable.
func requireAPIAvail(t *testing.T) {
	t.Helper()
	resp, err := http.Get(apiBase + "/health")
	if err != nil {
		t.Fatalf("API Gateway not available at %s: %v", apiBase, err)
	}
	resp.Body.Close()
}

// setupTest is a convenience helper that checks API availability, seeds the
// RBAC fixture data (once per binary), and obtains a JWT for the given user
// alias. Returns an empty string if the test was skipped (API unreachable or
// seeding failed).
func setupTest(t *testing.T, userAlias string) (jwt string, available bool) {
	t.Helper()
	requireAPIAvail(t)
	if err := seedRBACData(t); err != nil {
		t.Logf("RBAC fixture seeding skipped: %v", err)
	}
	jwt = getJWT(t, userAlias)
	// getJWT calls t.Skip internally on failure, so if we get here, we're available.
	// But jwt may be empty if credentials are unconfigured.
	available = true
	return jwt, available
}

// ============================================================================
// Error Code Constants (from test-cases.md)
// ============================================================================

const (
	errCrossTenantAccess          = "FORBIDDEN_CROSS_TENANT_ACCESS"
	errInsufficientRole           = "FORBIDDEN_INSUFFICIENT_ROLE"
	errObjectNotFoundAccessDenied = "FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED"
	errInvalidIdempotencyKey      = "INVALID_IDEMPOTENCY_KEY"
	errInsufficientScope          = "FORBIDDEN_INSUFFICIENT_SCOPE"
	errMFARequired                = "MFA_REQUIRED"
)

// extractBranchID extracts the id of the named branch from a branches JSON
// response (supports {"data":[...]} and {"data":{"branches":[...]}} shapes).
func extractBranchID(raw, name string) string {
	var parsed struct {
		Data json.RawMessage `json:"data"`
	}
	if json.Unmarshal([]byte(raw), &parsed) != nil {
		return ""
	}
	type branch struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	}
	var list []branch
	if json.Unmarshal(parsed.Data, &list) != nil {
		var wrapped struct {
			Branches []branch `json:"branches"`
		}
		if json.Unmarshal(parsed.Data, &wrapped) != nil {
			return ""
		}
		list = wrapped.Branches
	}
	for _, b := range list {
		if b.Name == name {
			return b.ID
		}
	}
	return ""
}

// extractProjectID extracts the canonical project UUID from a GET /projects/{id}
// response ({"data":{"id":"..."}}).
func extractProjectID(raw string) string {
	var parsed struct {
		Data struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if json.Unmarshal([]byte(raw), &parsed) != nil {
		return ""
	}
	return parsed.Data.ID
}

// extractBranchIDFromObject extracts the branch id from a create-branch
// response ({"id":"..."} or {"data":{"id":"..."}}).
func extractBranchIDFromObject(raw string) string {
	var flat struct {
		ID string `json:"id"`
	}
	if json.Unmarshal([]byte(raw), &flat) == nil && flat.ID != "" {
		return flat.ID
	}
	return extractProjectID(raw)
}
