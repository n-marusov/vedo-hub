package main

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

// Validates: US-query.mcp.query-graph
// Validates: REQ-FR-agent.model.retrieve
// Validates: REQ-FR-integration.boundary.audit-log-content

func fakeToken(claims map[string]any) string {
	payload, _ := json.Marshal(claims)
	return "eyJhbGciOiJSUzI1NiJ9." + base64.RawURLEncoding.EncodeToString(payload) + ".sig"
}

func newMCPTestServer(t *testing.T, gateway http.HandlerFunc) (*Server, http.Handler, *httptest.Server) {
	t.Helper()
	gw := httptest.NewServer(gateway)
	t.Cleanup(gw.Close)
	s := &Server{
		gatewayURL:  gw.URL,
		httpClient:  gw.Client(),
		audit:       NewAuditStore(),
		maxLimit:    1000,
		toolTimeout: 2 * time.Second,
	}
	return s, s.routes(), gw
}

func callMCP(t *testing.T, handler http.Handler, token string, body map[string]any) (map[string]any, *httptest.ResponseRecorder) {
	t.Helper()
	encoded, _ := json.Marshal(body)
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(string(encoded)))
	req.Header.Set("Content-Type", "application/json")
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	var resp map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON-RPC response: %v (body=%s)", err, w.Body.String())
	}
	return resp, w
}

// TestMCP_ToolsList_ContainsReadOnlyTools verifies initialize and tools/list
// work over the transport.
func TestMCP_ToolsList_ContainsReadOnlyTools(t *testing.T) {
	// given: an MCP server with a stub gateway
	_, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusOK)
	})

	// when: tools/list is requested
	resp, w := callMCP(t, handler, "", map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})

	// then: the read-only tool surface is advertised
	if w.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", w.Code)
	}
	result, _ := resp["result"].(map[string]any)
	tools, _ := result["tools"].([]any)
	if len(tools) != 23 {
		t.Fatalf("tools count = %d, want 23 (20 read/query + 3 create-only proposal tools)", len(tools))
	}
	names := map[string]bool{}
	for _, item := range tools {
		tool, _ := item.(map[string]any)
		names[tool["name"].(string)] = true
	}
	for _, want := range []string{
		"list_classes", "get_fragment", "introspect_ontology", "run_sparql_readonly", "check_proposal",
		"create_sandbox", "create_proposal", "create_merge_request",
	} {
		if !names[want] {
			t.Errorf("missing tool %q", want)
		}
	}
	for _, forbidden := range []string{"write_class", "delete_individual", "merge_self", "publish_public"} {
		if names[forbidden] {
			t.Errorf("mutating tool %q must not be exposed", forbidden)
		}
	}
}

// TestMCP_ToolCall_ForwardsToGatewayAndAudits verifies a read tool proxies to
// the gateway and creates an audit row.
func TestMCP_ToolCall_ForwardsToGatewayAndAudits(t *testing.T) {
	// given: a gateway stub and a read-capability machine token
	var seenPath, seenAuth string
	s, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		seenPath = r.URL.Path
		seenAuth = r.Header.Get("Authorization")
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"items":[{"id":"Person","label":"Person"}],"total":1}`))
	})
	token := fakeToken(map[string]any{"user_id": "agent-1", "vedo_capabilities": []string{"read"}})

	// when: list_classes is called
	resp, _ := callMCP(t, handler, token, map[string]any{
		"jsonrpc": "2.0", "id": 2, "method": "tools/call",
		"params": map[string]any{"name": "list_classes", "arguments": map[string]any{"project_id": "proj-1"}},
	})

	// then: the gateway received the call and an audit row exists
	if resp["error"] != nil {
		t.Fatalf("unexpected RPC error: %v", resp["error"])
	}
	if seenPath != "/api/v1/ontologies/proj-1/classes" {
		t.Errorf("gateway path = %q", seenPath)
	}
	if !strings.HasPrefix(seenAuth, "Bearer ") {
		t.Errorf("missing forwarded bearer token")
	}
	if s.audit.Count() != 1 {
		t.Fatalf("audit count = %d, want 1", s.audit.Count())
	}
	records := s.audit.List(AuditFilter{})
	if records[0].ToolName != "list_classes" || records[0].Status != "ok" || records[0].UserID != "agent-1" {
		t.Errorf("audit record = %+v", records[0])
	}
	if records[0].ResponseTruncated == "" || records[0].ResponseFullURL == "" {
		t.Errorf("audit record missing response preview/url: %+v", records[0])
	}
}

// TestMCP_RunSparqlReadonly_MutationRejectedAndLimitInjected verifies read-only
// enforcement and mandatory LIMIT injection.
func TestMCP_RunSparqlReadonly_MutationRejectedAndLimitInjected(t *testing.T) {
	// given: a gateway stub capturing the forwarded query
	var forwarded string
	_, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		forwarded, _ = body["query"].(string)
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"columns":["s"],"rows":[["Person"]],"total":1,"executionTimeMs":3}`))
	})
	token := fakeToken(map[string]any{"user_id": "agent-1", "vedo_capabilities": []string{"read"}})

	// when: a mutating query is submitted
	mutResp, _ := callMCP(t, handler, token, map[string]any{
		"jsonrpc": "2.0", "id": 3, "method": "tools/call",
		"params": map[string]any{"name": "run_sparql_readonly", "arguments": map[string]any{
			"project_id": "proj-1", "query": "DELETE WHERE { ?s ?p ?o }",
		}},
	})

	// then: the mutation is rejected with a structured error
	errObj, _ := mutResp["error"].(map[string]any)
	if errObj == nil {
		t.Fatalf("expected error for mutation query, got %v", mutResp)
	}
	data, _ := errObj["data"].(map[string]any)
	if data["code"] != "SPARQL_READONLY_VIOLATION" {
		t.Errorf("error data = %v, want SPARQL_READONLY_VIOLATION", data)
	}
	if forwarded != "" {
		t.Errorf("mutation query must not reach gateway, got %q", forwarded)
	}

	// when: a read query without LIMIT is submitted
	okResp, _ := callMCP(t, handler, token, map[string]any{
		"jsonrpc": "2.0", "id": 4, "method": "tools/call",
		"params": map[string]any{"name": "run_sparql_readonly", "arguments": map[string]any{
			"project_id": "proj-1", "query": "SELECT ?s WHERE { ?s ?p ?o }",
		}},
	})

	// then: a LIMIT is injected before forwarding
	if okResp["error"] != nil {
		t.Fatalf("unexpected error for read query: %v", okResp["error"])
	}
	if !strings.Contains(forwarded, "LIMIT 100") {
		t.Errorf("forwarded query = %q, want injected LIMIT 100", forwarded)
	}
}

// TestMCP_CapabilityDenied_ReturnsStructuredError verifies machine tokens
// without the read scope are denied and audited.
func TestMCP_CapabilityDenied_ReturnsStructuredError(t *testing.T) {
	// given: a token with only propose:abox
	s, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, _ *http.Request) {
		t.Error("gateway must not be called for a capability-denied request")
	})
	token := fakeToken(map[string]any{"user_id": "agent-2", "vedo_capabilities": []string{"propose:abox"}})

	// when: a read tool is called
	resp, _ := callMCP(t, handler, token, map[string]any{
		"jsonrpc": "2.0", "id": 5, "method": "tools/call",
		"params": map[string]any{"name": "list_projects", "arguments": map[string]any{}},
	})

	// then: a structured capability error is returned and audited
	errObj, _ := resp["error"].(map[string]any)
	if errObj == nil {
		t.Fatalf("expected capability error, got %v", resp)
	}
	data, _ := errObj["data"].(map[string]any)
	if data["code"] != "FORBIDDEN_CAPABILITY_SCOPE" {
		t.Errorf("error data = %v, want FORBIDDEN_CAPABILITY_SCOPE", data)
	}
	records := s.audit.List(AuditFilter{})
	if len(records) != 1 || records[0].Status != "denied" {
		t.Errorf("audit records = %+v, want one denied record", records)
	}
}

// TestMCP_UnknownTool_ReturnsToolNotFound verifies unknown/mutating tool names
// are rejected.
func TestMCP_UnknownTool_ReturnsToolNotFound(t *testing.T) {
	// given: a valid read token
	_, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, _ *http.Request) {
		t.Error("gateway must not be called for an unknown tool")
	})
	token := fakeToken(map[string]any{"user_id": "agent-1", "vedo_capabilities": []string{"read"}})

	// when: an unknown tool is called
	resp, _ := callMCP(t, handler, token, map[string]any{
		"jsonrpc": "2.0", "id": 6, "method": "tools/call",
		"params": map[string]any{"name": "delete_everything", "arguments": map[string]any{}},
	})

	// then: TOOL_NOT_FOUND is returned
	errObj, _ := resp["error"].(map[string]any)
	if errObj == nil {
		t.Fatalf("expected error, got %v", resp)
	}
	data, _ := errObj["data"].(map[string]any)
	if data["code"] != "TOOL_NOT_FOUND" {
		t.Errorf("error data = %v, want TOOL_NOT_FOUND", data)
	}
}
