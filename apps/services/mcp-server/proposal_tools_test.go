package main

// Validates: REQ-FR-agent.assist.propose-changes
// Validates: REQ-FR-agent.model.retrieve
// Validates: REQ-FR-integration.boundary.audit-log-content
// Validates: ADR-DES.DATA.mcp-audit-strategy
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

type capturedGatewayRequest struct {
	Method        string
	Path          string
	RawQuery      string
	Authorization string
	TraceID       string
	Body          map[string]any
}

func newCapturingMCP(
	t *testing.T,
	responder func(w http.ResponseWriter, r *http.Request),
) (*Server, http.Handler, *[]capturedGatewayRequest) {
	t.Helper()
	var mu sync.Mutex
	captured := make([]capturedGatewayRequest, 0)
	s, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		if r.Body != nil {
			raw, _ := io.ReadAll(r.Body)
			if len(raw) > 0 {
				_ = json.Unmarshal(raw, &body)
			}
		}
		mu.Lock()
		captured = append(captured, capturedGatewayRequest{
			Method:        r.Method,
			Path:          r.URL.Path,
			RawQuery:      r.URL.RawQuery,
			Authorization: r.Header.Get("Authorization"),
			TraceID:       r.Header.Get("X-Trace-Id"),
			Body:          body,
		})
		mu.Unlock()
		if responder != nil {
			responder(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"ok":true}`))
	})
	return s, handler, &captured
}

func callToolWithTrace(
	t *testing.T,
	handler http.Handler,
	token string,
	toolName string,
	args map[string]any,
	traceID string,
) map[string]any {
	t.Helper()
	encoded, _ := json.Marshal(map[string]any{
		"jsonrpc": "2.0",
		"id":      1,
		"method":  "tools/call",
		"params":  map[string]any{"name": toolName, "arguments": args},
	})
	req := httptest.NewRequest(http.MethodPost, "/mcp", strings.NewReader(string(encoded)))
	req.Header.Set("Content-Type", "application/json")
	if traceID != "" {
		req.Header.Set("X-Trace-Id", traceID)
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	w := httptest.NewRecorder()
	handler.ServeHTTP(w, req)
	var resp map[string]any
	if err := json.Unmarshal(w.Body.Bytes(), &resp); err != nil {
		t.Fatalf("invalid JSON-RPC response: %v (body=%s)", err, w.Body.String())
	}
	return resp
}

func rpcErrorCode(resp map[string]any) string {
	errObj, _ := resp["error"].(map[string]any)
	if errObj == nil {
		return ""
	}
	data, _ := errObj["data"].(map[string]any)
	if data == nil {
		return ""
	}
	code, _ := data["code"].(string)
	return code
}

func rpcErrorMessage(resp map[string]any) string {
	errObj, _ := resp["error"].(map[string]any)
	if errObj == nil {
		return ""
	}
	message, _ := errObj["message"].(string)
	return message
}

func machineToken(userID, clientID string, capabilities ...string) string {
	claims := map[string]any{
		"sub":               userID,
		"user_id":           userID,
		"vedo_client_id":    clientID,
		"tenant_id":         "org-001",
		"vedo_capabilities": capabilities,
	}
	return fakeToken(claims)
}

func TestMCP_ProposalToolsList_ExposesStrictCreateOnlySchemas(t *testing.T) {
	// given: an MCP server with a stub gateway
	_, handler, _ := newMCPTestServer(t, func(w http.ResponseWriter, _ *http.Request) {})

	// when: tools/list is requested
	resp, _ := callMCP(t, handler, "", map[string]any{"jsonrpc": "2.0", "id": 1, "method": "tools/list"})

	// then: the three proposal tools exist with strict schemas and mutating tools stay absent
	result, _ := resp["result"].(map[string]any)
	tools, _ := result["tools"].([]any)
	byName := make(map[string]map[string]any, len(tools))
	for _, item := range tools {
		tool, _ := item.(map[string]any)
		name, _ := tool["name"].(string)
		byName[name] = tool
	}
	expected := map[string][]string{
		"create_sandbox":       {"project_id", "name"},
		"create_proposal":      {"project_id", "sandbox_id", "entity_type", "payload"},
		"create_merge_request": {"project_id", "source_branch", "title"},
	}
	for toolName, requiredFields := range expected {
		tool, ok := byName[toolName]
		if !ok {
			t.Fatalf("missing tool %q", toolName)
		}
		schema, _ := tool["inputSchema"].(map[string]any)
		if schema == nil {
			t.Fatalf("%s missing inputSchema", toolName)
		}
		if additional, _ := schema["additionalProperties"].(bool); additional {
			t.Errorf("%s must set additionalProperties=false", toolName)
		}
		requiredRaw, _ := schema["required"].([]any)
		required := make(map[string]bool, len(requiredRaw))
		for _, entry := range requiredRaw {
			if field, ok := entry.(string); ok {
				required[field] = true
			}
		}
		for _, field := range requiredFields {
			if !required[field] {
				t.Errorf("%s required field %q missing", toolName, field)
			}
		}
		props, _ := schema["properties"].(map[string]any)
		for _, field := range requiredFields {
			if _, ok := props[field]; !ok {
				t.Errorf("%s property %q missing", toolName, field)
			}
		}
	}
	proposalSchema := byName["create_proposal"]["inputSchema"].(map[string]any)
	props := proposalSchema["properties"].(map[string]any)
	entityType := props["entity_type"].(map[string]any)
	enumRaw, _ := entityType["enum"].([]any)
	enumSet := map[string]bool{}
	for _, entry := range enumRaw {
		if value, ok := entry.(string); ok {
			enumSet[value] = true
		}
	}
	for _, allowed := range []string{"class", "property", "individual", "annotation"} {
		if !enumSet[allowed] {
			t.Errorf("create_proposal entity_type enum missing %q", allowed)
		}
	}
	for _, forbidden := range []string{"write_class", "delete_individual", "move_class", "merge_self", "publish_public"} {
		if _, ok := byName[forbidden]; ok {
			t.Errorf("mutating tool %q must not be exposed", forbidden)
		}
	}
}

func TestMCP_CreateSandbox_CapabilityMatrix(t *testing.T) {
	// given: a gateway stub that accepts create_sandbox
	cases := []struct {
		name         string
		capabilities []string
		allowed      bool
	}{
		{name: "read_only_denied", capabilities: []string{"read"}, allowed: false},
		{name: "propose_abox_allowed", capabilities: []string{"propose:abox"}, allowed: true},
		{name: "propose_tbox_allowed", capabilities: []string{"propose:tbox"}, allowed: true},
		{name: "mr_create_only_denied", capabilities: []string{"mr:create"}, allowed: false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", tc.capabilities...)

			// when: create_sandbox is called
			resp := callToolWithTrace(t, handler, token, "create_sandbox", map[string]any{
				"project_id": "proj-1", "name": "draft-one",
			}, "trace-sandbox")

			// then: the matrix decision matches and denied calls never reach the gateway
			if tc.allowed {
				if resp["error"] != nil {
					t.Fatalf("unexpected error: %v", resp["error"])
				}
				if len(*captured) != 1 {
					t.Fatalf("gateway calls = %d, want 1", len(*captured))
				}
			} else {
				if code := rpcErrorCode(resp); code != "FORBIDDEN_CAPABILITY_SCOPE" {
					t.Fatalf("error code = %q, want FORBIDDEN_CAPABILITY_SCOPE", code)
				}
				if len(*captured) != 0 {
					t.Fatalf("gateway must not be called on capability denial, got %d calls", len(*captured))
				}
			}
		})
	}
}

func TestMCP_CreateProposal_CapabilityMatrixByEntityType(t *testing.T) {
	// given: a matrix of single propose capabilities over entity types
	cases := []struct {
		name       string
		capability string
		entityType string
		payload    map[string]any
		allowed    bool
	}{
		{name: "tbox_class_allowed", capability: "propose:tbox", entityType: "class", payload: map[string]any{"id": "C1", "label": "Class One"}, allowed: true},
		{name: "tbox_property_allowed", capability: "propose:tbox", entityType: "property", payload: map[string]any{"id": "P1", "label": "Prop One", "property_type": "object", "domains": []string{"C1"}}, allowed: true},
		{name: "tbox_individual_denied", capability: "propose:tbox", entityType: "individual", payload: map[string]any{"id": "I1", "label": "Ind One", "class_id": "C1"}, allowed: false},
		{name: "tbox_annotation_denied", capability: "propose:tbox", entityType: "annotation", payload: map[string]any{"target_id": "C1", "property_iri": "rdfs:comment", "value": "note"}, allowed: false},
		{name: "abox_class_denied", capability: "propose:abox", entityType: "class", payload: map[string]any{"id": "C1", "label": "Class One"}, allowed: false},
		{name: "abox_property_denied", capability: "propose:abox", entityType: "property", payload: map[string]any{"id": "P1", "label": "Prop One", "property_type": "object", "domains": []string{"C1"}}, allowed: false},
		{name: "abox_individual_allowed", capability: "propose:abox", entityType: "individual", payload: map[string]any{"id": "I1", "label": "Ind One", "class_id": "C1"}, allowed: true},
		{name: "abox_annotation_allowed", capability: "propose:abox", entityType: "annotation", payload: map[string]any{"target_id": "C1", "property_iri": "rdfs:comment", "value": "note"}, allowed: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", tc.capability)

			// when: create_proposal is called for the entity type
			resp := callToolWithTrace(t, handler, token, "create_proposal", map[string]any{
				"project_id":  "proj-1",
				"sandbox_id":  "sb-1",
				"entity_type": tc.entityType,
				"payload":     tc.payload,
			}, "trace-proposal")

			// then: only the matching propose scope is accepted
			if tc.allowed {
				if resp["error"] != nil {
					t.Fatalf("unexpected error: %v", resp["error"])
				}
				if len(*captured) != 1 {
					t.Fatalf("gateway calls = %d, want 1", len(*captured))
				}
			} else {
				if code := rpcErrorCode(resp); code != "FORBIDDEN_CAPABILITY_SCOPE" {
					t.Fatalf("error code = %q, want FORBIDDEN_CAPABILITY_SCOPE", code)
				}
				if len(*captured) != 0 {
					t.Fatalf("gateway must not be called on capability denial, got %d calls", len(*captured))
				}
			}
		})
	}
}

func TestMCP_CreateMergeRequest_RequiresMRCreateScope(t *testing.T) {
	// given: a machine token without mr:create and one with mr:create
	_, handler, captured := newCapturingMCP(t, nil)
	withoutMR := machineToken("agent-1", "agent-1", "read", "propose:abox", "propose:tbox")
	withMR := machineToken("agent-1", "agent-1", "read", "mr:create")
	args := map[string]any{
		"project_id":    "proj-1",
		"source_branch": "branches/agent-1/draft-one",
		"title":         "Agent draft",
	}

	// when: create_merge_request is called with both tokens
	denied := callToolWithTrace(t, handler, withoutMR, "create_merge_request", args, "trace-mr-denied")
	allowed := callToolWithTrace(t, handler, withMR, "create_merge_request", args, "trace-mr-allowed")

	// then: only mr:create reaches the gateway
	if code := rpcErrorCode(denied); code != "FORBIDDEN_CAPABILITY_SCOPE" {
		t.Fatalf("denied code = %q, want FORBIDDEN_CAPABILITY_SCOPE", code)
	}
	if allowed["error"] != nil {
		t.Fatalf("unexpected error for mr:create: %v", allowed["error"])
	}
	if len(*captured) != 1 {
		t.Fatalf("gateway calls = %d, want 1", len(*captured))
	}
}

func TestMCP_DeniedCapabilities_RejectEvenReads(t *testing.T) {
	// given: tokens carrying each explicitly denied scope
	for _, deniedScope := range []string{"write:direct", "merge:self", "publish:public"} {
		t.Run(deniedScope, func(t *testing.T) {
			_, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", "read", deniedScope)

			// when: a read tool is called
			resp := callToolWithTrace(t, handler, token, "list_classes", map[string]any{
				"project_id": "proj-1",
			}, "trace-denied-scope")

			// then: the token is rejected and the gateway is never called
			if code := rpcErrorCode(resp); code != "FORBIDDEN_CAPABILITY_SCOPE" {
				t.Fatalf("error code = %q, want FORBIDDEN_CAPABILITY_SCOPE", code)
			}
			if len(*captured) != 0 {
				t.Fatalf("gateway must not be called for denied scope, got %d calls", len(*captured))
			}
		})
	}
}

func TestMCP_HumanTokenWithoutCapabilities_PassesToGateway(t *testing.T) {
	// given: a human token carrying no capability claims
	_, handler, captured := newCapturingMCP(t, nil)
	human := fakeToken(map[string]any{"sub": "human-1", "user_id": "human-1", "roles": []string{"Owner"}})

	// when: a read tool and an MR tool are called
	readResp := callToolWithTrace(t, handler, human, "list_classes", map[string]any{"project_id": "proj-1"}, "trace-human-read")
	mrResp := callToolWithTrace(t, handler, human, "create_merge_request", map[string]any{
		"project_id": "proj-1", "source_branch": "feature/human-branch", "title": "Human MR",
	}, "trace-human-mr")

	// then: both pass through to the gateway without machine namespace enforcement
	if readResp["error"] != nil {
		t.Fatalf("unexpected read error for human: %v", readResp["error"])
	}
	if mrResp["error"] != nil {
		t.Fatalf("unexpected MR error for human: %v", mrResp["error"])
	}
	if len(*captured) != 2 {
		t.Fatalf("gateway calls = %d, want 2", len(*captured))
	}
}

func TestMCP_ProposalTools_ForwardExactGatewayRequests(t *testing.T) {
	// given: a capturing gateway and a full agent token
	_, handler, captured := newCapturingMCP(t, nil)
	token := machineToken("agent-1", "agent-1", "read", "propose:abox", "propose:tbox", "mr:create")

	// when: sandbox, proposal and MR tools are called
	sandboxResp := callToolWithTrace(t, handler, token, "create_sandbox", map[string]any{
		"project_id": "proj-1", "name": "draft-one",
	}, "trace-1")
	proposalResp := callToolWithTrace(t, handler, token, "create_proposal", map[string]any{
		"project_id":  "proj-1",
		"sandbox_id":  "sb-1",
		"entity_type": "class",
		"payload":     map[string]any{"id": "C1", "label": "Class One", "parent": "Base"},
	}, "trace-2")
	mrResp := callToolWithTrace(t, handler, token, "create_merge_request", map[string]any{
		"project_id":    "proj-1",
		"source_branch": "branches/agent-1/draft-one",
		"title":         "Agent draft",
	}, "trace-3")

	// then: no errors and the gateway receives exact method/path/body, bearer token and trace id
	for name, resp := range map[string]map[string]any{"sandbox": sandboxResp, "proposal": proposalResp, "mr": mrResp} {
		if resp["error"] != nil {
			t.Fatalf("%s unexpected error: %v", name, resp["error"])
		}
	}
	if len(*captured) != 3 {
		t.Fatalf("gateway calls = %d, want 3", len(*captured))
	}
	requests := *captured

	sandboxReq := requests[0]
	if sandboxReq.Method != http.MethodPost || sandboxReq.Path != "/api/v1/projects/proj-1/agent/sandboxes" {
		t.Errorf("sandbox request = %s %s", sandboxReq.Method, sandboxReq.Path)
	}
	if name, _ := sandboxReq.Body["name"].(string); name != "draft-one" {
		t.Errorf("sandbox body name = %v, want draft-one", sandboxReq.Body["name"])
	}
	if _, hasClientID := sandboxReq.Body["client_id"]; hasClientID {
		t.Errorf("sandbox body must not let the client choose client_id: %v", sandboxReq.Body)
	}
	if sandboxReq.Authorization != "Bearer "+token {
		t.Errorf("sandbox authorization header was not forwarded")
	}
	if sandboxReq.TraceID != "trace-1" {
		t.Errorf("sandbox trace id = %q, want trace-1", sandboxReq.TraceID)
	}

	proposalReq := requests[1]
	if proposalReq.Method != http.MethodPost || proposalReq.Path != "/api/v1/projects/proj-1/agent/sandboxes/sb-1/proposals" {
		t.Errorf("proposal request = %s %s", proposalReq.Method, proposalReq.Path)
	}
	if entityType, _ := proposalReq.Body["entity_type"].(string); entityType != "class" {
		t.Errorf("proposal entity_type = %v, want class", proposalReq.Body["entity_type"])
	}
	payload, _ := proposalReq.Body["payload"].(map[string]any)
	parents, _ := payload["parents"].([]any)
	if len(parents) != 1 || parents[0] != "Base" {
		t.Errorf("proposal payload parents = %v, want normalized [Base]", payload["parents"])
	}
	if _, legacy := payload["parent"]; legacy {
		t.Errorf("proposal payload must normalize parent to parents: %v", payload)
	}
	if proposalReq.TraceID != "trace-2" {
		t.Errorf("proposal trace id = %q, want trace-2", proposalReq.TraceID)
	}

	mrReq := requests[2]
	if mrReq.Method != http.MethodPost || mrReq.Path != "/api/v1/projects/proj-1/merge_requests" {
		t.Errorf("mr request = %s %s", mrReq.Method, mrReq.Path)
	}
	if source, _ := mrReq.Body["source_branch"].(string); source != "branches/agent-1/draft-one" {
		t.Errorf("mr source_branch = %v", mrReq.Body["source_branch"])
	}
	if target, _ := mrReq.Body["target_branch"].(string); target != "main" {
		t.Errorf("mr target_branch = %v, want default main", mrReq.Body["target_branch"])
	}
	if title, _ := mrReq.Body["title"].(string); title != "Agent draft" {
		t.Errorf("mr title = %v", mrReq.Body["title"])
	}
	if mrReq.TraceID != "trace-3" {
		t.Errorf("mr trace id = %q, want trace-3", mrReq.TraceID)
	}
}

func TestMCP_CreateMergeRequest_ForeignSourceBranchRejectedBeforeGateway(t *testing.T) {
	// given: an agent whose client namespace is agent-1
	cases := []string{"branches/other-agent/draft-one", "feature/draft-one", "main"}
	for _, sourceBranch := range cases {
		t.Run(sourceBranch, func(t *testing.T) {
			_, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", "mr:create")

			// when: an MR is opened from outside branches/agent-1/
			resp := callToolWithTrace(t, handler, token, "create_merge_request", map[string]any{
				"project_id":    "proj-1",
				"source_branch": sourceBranch,
				"title":         "Foreign branch",
			}, "trace-ns")

			// then: the namespace pre-check rejects it before the gateway
			if code := rpcErrorCode(resp); code != "AGENT-BRANCH-NAMESPACE-VIOLATION" {
				t.Fatalf("error code = %q, want AGENT-BRANCH-NAMESPACE-VIOLATION", code)
			}
			if len(*captured) != 0 {
				t.Fatalf("gateway must not be called for foreign branch, got %d calls", len(*captured))
			}
		})
	}
}

func TestMCP_CreateProposal_ForbiddenPayloadOpsRejectedBeforeGateway(t *testing.T) {
	// given: an agent with propose:tbox
	for _, op := range []string{"delete", "move", "rename", "constraint", "merge", "reasoning"} {
		t.Run(op, func(t *testing.T) {
			s, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", "propose:tbox")

			// when: a class proposal carries a forbidden operation key
			resp := callToolWithTrace(t, handler, token, "create_proposal", map[string]any{
				"project_id":  "proj-1",
				"sandbox_id":  "sb-1",
				"entity_type": "class",
				"payload":     map[string]any{"id": "C1", "label": "Class One", op: true},
			}, "trace-forbidden")

			// then: the proposal is rejected with the scope violation before the gateway
			if code := rpcErrorCode(resp); code != "AGENT-PROPOSAL-SCOPE-VIOLATION" {
				t.Fatalf("error code = %q, want AGENT-PROPOSAL-SCOPE-VIOLATION", code)
			}
			if !strings.Contains(rpcErrorMessage(resp), "422") {
				t.Errorf("message = %q, want HTTP 422 semantics", rpcErrorMessage(resp))
			}
			if len(*captured) != 0 {
				t.Fatalf("gateway must not be called for forbidden payload, got %d calls", len(*captured))
			}
			records := s.audit.List(AuditFilter{})
			if len(records) != 1 || records[0].Status != "denied" {
				t.Errorf("audit records = %+v, want one denied record", records)
			}
		})
	}
}

func TestMCP_CreateProposal_StructuralViolationsRejectedBeforeGateway(t *testing.T) {
	cases := []struct {
		name       string
		entityType string
		payload    map[string]any
	}{
		{name: "class missing id", entityType: "class", payload: map[string]any{"label": "No Id"}},
		{name: "class missing label", entityType: "class", payload: map[string]any{"id": "C1"}},
		{name: "property missing id", entityType: "property", payload: map[string]any{"label": "No Id", "domains": []any{"C1"}}},
		{name: "property missing domain", entityType: "property", payload: map[string]any{"id": "P1", "label": "No Domain"}},
		{name: "individual missing class_id", entityType: "individual", payload: map[string]any{"id": "I1", "label": "No Class"}},
		{name: "annotation missing value", entityType: "annotation", payload: map[string]any{"target_id": "C1", "property_iri": "rdfs:comment"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			// given: an agent with propose:tbox
			s, handler, captured := newCapturingMCP(t, nil)
			token := machineToken("agent-1", "agent-1", "propose:abox", "propose:tbox")

			// when: an incomplete proposal is sent
			resp := callToolWithTrace(t, handler, token, "create_proposal", map[string]any{
				"project_id":  "proj-1",
				"sandbox_id":  "sb-1",
				"entity_type": tc.entityType,
				"payload":     tc.payload,
			}, "trace-structural")

			// then: it is rejected with 422 semantics before the gateway
			if code := rpcErrorCode(resp); code != "AGENT-PROPOSAL-SCOPE-VIOLATION" {
				t.Fatalf("error code = %q, want AGENT-PROPOSAL-SCOPE-VIOLATION", code)
			}
			if !strings.Contains(rpcErrorMessage(resp), "422") {
				t.Errorf("message = %q, want HTTP 422 semantics", rpcErrorMessage(resp))
			}
			if len(*captured) != 0 {
				t.Fatalf("gateway must not be called for invalid payload, got %d calls", len(*captured))
			}
			records := s.audit.List(AuditFilter{})
			if len(records) != 1 || records[0].Status != "denied" {
				t.Errorf("audit records = %+v, want one denied record", records)
			}
		})
	}
}

func TestMCP_UpstreamErrors_MapToStructuredMCPErrorCodes(t *testing.T) {
	// given: a gateway that answers with a domain error payload
	_, handler, _ := newCapturingMCP(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":{"code":"VER-BRANCH-NOT-FOUND","message":"branch not found"}}`))
	})
	token := machineToken("agent-1", "agent-1", "mr:create")

	// when: create_merge_request reaches the gateway and gets a domain error
	resp := callToolWithTrace(t, handler, token, "create_merge_request", map[string]any{
		"project_id":    "proj-1",
		"source_branch": "branches/agent-1/missing",
		"title":         "Agent draft",
	}, "trace-upstream")

	// then: the upstream domain error code is preserved
	if code := rpcErrorCode(resp); code != "VER-BRANCH-NOT-FOUND" {
		t.Fatalf("error code = %q, want VER-BRANCH-NOT-FOUND", code)
	}
}

func TestMCP_GetCommitHistory_ResolvesBranchNameToBranchID(t *testing.T) {
	// given: a gateway exposing branch listing and commit history
	_, handler, captured := newCapturingMCP(t, func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/v1/projects/proj-1/repository/branches":
			_, _ = w.Write([]byte(`{"items":[{"id":"br-main","name":"main"},{"id":"br-agent","name":"branches/agent-1/draft-one"}],"total":2}`))
		case "/api/v1/projects/proj-1/repository/commits":
			_, _ = w.Write([]byte(`{"items":[{"id":"commit-1","branch_id":"br-agent"}],"total":1,"page":0,"per_page":20}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	})
	token := machineToken("agent-1", "agent-1", "read")

	// when: get_commit_history is called with a slash-containing branch name
	resp := callToolWithTrace(t, handler, token, "get_commit_history", map[string]any{
		"project_id": "proj-1",
		"branch":     "branches/agent-1/draft-one",
	}, "trace-history")

	// then: the branch is resolved via list+name and commits are requested by branch_id
	if resp["error"] != nil {
		t.Fatalf("unexpected error: %v", resp["error"])
	}
	if len(*captured) != 2 {
		t.Fatalf("gateway calls = %d, want 2", len(*captured))
	}
	requests := *captured
	if requests[0].Path != "/api/v1/projects/proj-1/repository/branches" {
		t.Errorf("first call path = %q, want branches list", requests[0].Path)
	}
	if requests[1].Path != "/api/v1/projects/proj-1/repository/commits" {
		t.Errorf("second call path = %q, want commits", requests[1].Path)
	}
	if !strings.Contains(requests[1].RawQuery, "branch_id=br-agent") {
		t.Errorf("commit query = %q, want branch_id=br-agent", requests[1].RawQuery)
	}
	text := toolResultText(t, resp)
	if !strings.Contains(text, "commit-1") {
		t.Errorf("result text = %q, want commit-1", text)
	}
}

func TestMCP_GetCommitHistory_UnknownBranchReturnsStructuredError(t *testing.T) {
	// given: a gateway whose branch list does not contain the requested branch
	_, handler, captured := newCapturingMCP(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"items":[{"id":"br-main","name":"main"}],"total":1}`))
	})
	token := machineToken("agent-1", "agent-1", "read")

	// when: get_commit_history asks for a missing branch
	resp := callToolWithTrace(t, handler, token, "get_commit_history", map[string]any{
		"project_id": "proj-1",
		"branch":     "branches/agent-1/missing",
	}, "trace-history-missing")

	// then: a structured branch-not-found error is returned and commits are not queried
	if code := rpcErrorCode(resp); code != "BRANCH_NOT_FOUND" {
		t.Fatalf("error code = %q, want BRANCH_NOT_FOUND", code)
	}
	if len(*captured) != 1 {
		t.Fatalf("gateway calls = %d, want 1 (branches list only)", len(*captured))
	}
}

func TestMCP_GetCommitHistory_WithoutBranchSkipsResolution(t *testing.T) {
	// given: a gateway stub for commit listing
	_, handler, captured := newCapturingMCP(t, func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"items":[],"total":0,"page":0,"per_page":20}`))
	})
	token := machineToken("agent-1", "agent-1", "read")

	// when: get_commit_history is called without a branch
	resp := callToolWithTrace(t, handler, token, "get_commit_history", map[string]any{
		"project_id": "proj-1",
	}, "trace-history-main")

	// then: only the commits endpoint is called and no branch_id filter is added
	if resp["error"] != nil {
		t.Fatalf("unexpected error: %v", resp["error"])
	}
	if len(*captured) != 1 || (*captured)[0].Path != "/api/v1/projects/proj-1/repository/commits" {
		t.Fatalf("captured = %+v, want single commits call", *captured)
	}
	if strings.Contains((*captured)[0].RawQuery, "branch_id=") {
		t.Errorf("query = %q, must not contain branch_id without branch arg", (*captured)[0].RawQuery)
	}
}

func TestMCP_ProposalToolCalls_RecordAuditRecords(t *testing.T) {
	// given: an MCP server with a capturing gateway
	s, handler, _ := newCapturingMCP(t, nil)
	token := machineToken("agent-1", "agent-1", "read", "propose:abox", "propose:tbox", "mr:create")

	// when: an allowed proposal tool call and a denied capability call occur
	allowed := callToolWithTrace(t, handler, token, "create_sandbox", map[string]any{
		"project_id": "proj-1", "name": "draft-one",
	}, "trace-audit-1")
	denied := callToolWithTrace(t, handler, machineToken("agent-1", "agent-1", "read"),
		"create_proposal", map[string]any{
			"project_id": "proj-1", "sandbox_id": "sb-1", "entity_type": "class",
			"payload": map[string]any{"id": "C1", "label": "Class One"},
		}, "trace-audit-2")

	// then: both calls are audited with their outcome
	if allowed["error"] != nil {
		t.Fatalf("unexpected allowed error: %v", allowed["error"])
	}
	if denied["error"] == nil {
		t.Fatalf("expected denied error")
	}
	records := s.audit.List(AuditFilter{})
	if len(records) != 2 {
		t.Fatalf("audit count = %d, want 2", len(records))
	}
	byTool := map[string]AuditRecord{}
	for _, record := range records {
		byTool[record.ToolName] = record
	}
	if record, ok := byTool["create_proposal"]; !ok || record.Status != "denied" {
		t.Errorf("denied audit record = %+v", record)
	}
	if record, ok := byTool["create_sandbox"]; !ok || record.Status != "ok" {
		t.Errorf("allowed audit record = %+v", record)
	}
}

func toolResultText(t *testing.T, resp map[string]any) string {
	t.Helper()
	result, _ := resp["result"].(map[string]any)
	content, _ := result["content"].([]any)
	if len(content) == 0 {
		return ""
	}
	first, _ := content[0].(map[string]any)
	text, _ := first["text"].(string)
	return text
}
