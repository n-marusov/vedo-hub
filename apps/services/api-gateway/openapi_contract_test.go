package main

// Validates: REQ-FR-api.contract.rest-gitlab-alignment
// Validates: US-api.docs.openapi
// Validates: ADR-DES.API.rest-gitlab-alignment
// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
// Validates: US-api.docs.openapi

import (
	"encoding/json"
	"os"
	"regexp"
	"strings"
	"testing"
)

type openAPIDoc map[string]any

func loadEmbeddedOpenAPI(t *testing.T) openAPIDoc {
	t.Helper()
	var doc openAPIDoc
	if err := json.Unmarshal(openAPISpec, &doc); err != nil {
		t.Fatalf("embedded OpenAPI spec is not valid JSON: %v", err)
	}
	return doc
}

func openAPIPaths(doc openAPIDoc) map[string]any {
	paths, _ := doc["paths"].(map[string]any)
	return paths
}

func openAPIComponents(doc openAPIDoc) map[string]any {
	components, _ := doc["components"].(map[string]any)
	return components
}

func openAPISchemas(doc openAPIDoc) map[string]any {
	schemas, _ := openAPIComponents(doc)["schemas"].(map[string]any)
	return schemas
}

func openAPIOperations(doc openAPIDoc) map[string]map[string]any {
	out := map[string]map[string]any{}
	for path, methodsRaw := range openAPIPaths(doc) {
		methods, _ := methodsRaw.(map[string]any)
		for method, opRaw := range methods {
			op, _ := opRaw.(map[string]any)
			if op == nil {
				continue
			}
			out[strings.ToUpper(method)+" "+path] = op
		}
	}
	return out
}

func TestOpenAPIEmbedded_Spec_ParsesAndMatchesIndexVersion(t *testing.T) {
	// given: the embedded OpenAPI spec and contracts INDEX
	doc := loadEmbeddedOpenAPI(t)

	// when: version and INDEX operations are inspected
	info, _ := doc["info"].(map[string]any)
	version, _ := info["version"].(string)
	indexRaw, err := os.ReadFile("../../../specs/contracts/INDEX.yaml")
	if err != nil {
		t.Fatalf("read contracts INDEX: %v", err)
	}
	indexText := string(indexRaw)

	// then: version is 0.7.0 and INDEX lists every operation with the same version
	if version != "0.7.0" {
		t.Fatalf("OpenAPI version = %q, want 0.7.0", version)
	}
	if !strings.Contains(indexText, "  version: 0.7.0\n") {
		t.Errorf("specs/contracts/INDEX.yaml must declare version 0.7.0")
	}
	ops := openAPIOperations(doc)
	for opName := range ops {
		if !strings.Contains(indexText, "- name: "+opName+"\n") {
			t.Errorf("INDEX.yaml operations missing %q", opName)
		}
	}
}

func TestOpenAPIEmbedded_RequiredMVPOperations_Present(t *testing.T) {
	// given: the embedded OpenAPI operations
	ops := openAPIOperations(loadEmbeddedOpenAPI(t))
	required := []string{
		"GET /health",
		"GET /ready",
		"GET /openapi.json",
		"GET /groups", "POST /groups", "GET /groups/{id}", "PUT /groups/{id}", "DELETE /groups/{id}",
		"GET /groups/{id}/projects",
		"GET /projects", "POST /projects", "GET /projects/{id}", "PUT /projects/{id}", "DELETE /projects/{id}",
		"GET /projects/{id}/members", "POST /projects/{id}/members", "PUT /projects/{id}/members/{userId}", "DELETE /projects/{id}/members/{userId}",
		"GET /projects/{id}/repository/branches", "POST /projects/{id}/repository/branches",
		"GET /projects/{id}/repository/branches/{name}", "DELETE /projects/{id}/repository/branches/{name}",
		"GET /projects/{id}/repository/commits", "POST /projects/{id}/repository/commits",
		"GET /projects/{id}/repository/commits/{sha}", "GET /projects/{id}/repository/commits/{sha}/diff",
		"GET /projects/{id}/merge_requests", "POST /projects/{id}/merge_requests",
		"GET /projects/{id}/merge_requests/{iid}", "PUT /projects/{id}/merge_requests/{iid}",
		"PUT /projects/{id}/merge_requests/{iid}/merge",
		"GET /projects/{id}/merge_requests/{iid}/diffs", "GET /projects/{id}/merge_requests/{iid}/checks",
		"POST /projects/{id}/merge_requests/{iid}/checks/rerun", "GET /projects/{id}/merge_requests/{iid}/approvals",
		"POST /projects/{id}/merge_requests/{iid}/approve", "POST /projects/{id}/merge_requests/{iid}/reviews",
		"GET /projects/{id}/merge_requests/{iid}/notes", "POST /projects/{id}/merge_requests/{iid}/notes",
		"GET /projects/{id}/agent/sandboxes", "POST /projects/{id}/agent/sandboxes",
		"GET /projects/{id}/agent/sandboxes/{sandboxId}",
		"POST /projects/{id}/agent/sandboxes/{sandboxId}/proposals",
		"POST /projects/{id}/agent/sandboxes/{sandboxId}/proposals/{proposalId}/accept",
		"POST /projects/{id}/agent/sandboxes/{sandboxId}/gate",
		"GET /projects/{id}/agent/policy", "PUT /projects/{id}/agent/policy",
		"GET /projects/{id}/agent/audit",
		"GET /projects/{id}/introspection",
		"GET /audit/mcp", "GET /audit/mcp/{auditId}", "POST /audit/mcp/export",
		"POST /ontologies/{id}/annotations",
		"POST /ontologies/{id}/generate-from-text",
		"POST /ontologies/{id}/documents/extract", "POST /ontologies/{id}/documents/extract/batch",
		"POST /ontologies/{id}/ai/suggest-classes", "POST /ontologies/{id}/ai/suggest-properties",
		"POST /ontologies/{id}/ai/suggest-relationships", "POST /ontologies/{id}/ai/complete",
		"POST /ontologies/{id}/ai/refine",
		"GET /ontologies/{id}/comments", "POST /ontologies/{id}/comments", "GET /comments/count",
		"POST /ontologies/{id}/validate", "PUT /ontologies/{id}/draft",
		"GET /projects/{id}/abox/individuals", "POST /projects/{id}/abox/individuals",
		"POST /projects/{id}/abox/bulk_edit", "POST /projects/{id}/abox/bulk_delete",
		"POST /sparql", "POST /cypher",
		"GET /projects/{id}/protected_branches", "POST /projects/{id}/protected_branches",
		"POST /projects/{id}/repository/branches/merge",
	}

	// when/then: every required MVP operation is documented by name
	for _, opName := range required {
		if _, ok := ops[opName]; !ok {
			t.Errorf("missing required MVP operation in OpenAPI: %s", opName)
		}
	}
}

func TestOpenAPIEmbedded_RequestSchemas_ContainRequiredFields(t *testing.T) {
	// given: embedded request schemas
	schemas := openAPISchemas(loadEmbeddedOpenAPI(t))
	expected := map[string][]string{
		"CreateClassRequest":        {"id", "label", "comment", "parents"},
		"CreatePropertyRequest":     {"id", "label", "property_type", "domains", "ranges", "xsd_type", "annotations"},
		"CreateIndividualRequest":   {"id", "label", "class_id", "literal_values", "reference_values"},
		"CreateCommitRequest":       {"branch_id", "message", "author_id", "author_name", "delta"},
		"CreateBranchRequest":       {"name", "ontology_id", "source_branch_id"},
		"CreateMergeRequestRequest": {"source_branch", "target_branch", "title", "description"},
		"CreateAnnotationRequest":   {"target_id", "property_iri", "value"},
	}

	// when/then: each schema declares every required request field
	for schemaName, fields := range expected {
		raw, ok := schemas[schemaName]
		if !ok {
			t.Errorf("missing schema %s", schemaName)
			continue
		}
		schema, _ := raw.(map[string]any)
		props, _ := schema["properties"].(map[string]any)
		for _, field := range fields {
			if _, ok := props[field]; !ok {
				t.Errorf("schema %s missing property %q", schemaName, field)
			}
		}
	}
}

// Validates: REQ-FR-api.contract.graphql-sparql
// Validates: REQ-FR-api.contract.cypher-query-language
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: US-projects.lifecycle.fork
func TestOpenAPIEmbedded_M7Contracts_MatchRuntimeShapes(t *testing.T) {
	// given: embedded M7 operations
	ops := openAPIOperations(loadEmbeddedOpenAPI(t))

	// when/then: SPARQL and CYPHER require an ontology scope
	for _, opName := range []string{"POST /sparql", "POST /cypher"} {
		op, ok := ops[opName]
		if !ok {
			t.Fatalf("missing operation %s", opName)
		}
		raw, _ := json.Marshal(op)
		for _, want := range []string{"ontologyId", "ontology_id", "anyOf"} {
			if !strings.Contains(string(raw), want) {
				t.Errorf("%s request schema must document %s", opName, want)
			}
		}
	}

	// when/then: draft endpoint documents the saved/changeCount response
	draftJSON, _ := json.Marshal(ops["PUT /ontologies/{id}/draft"])
	for _, want := range []string{"changes", "fields", "saved", "changeCount"} {
		if !strings.Contains(string(draftJSON), want) {
			t.Errorf("PUT /ontologies/{id}/draft must document %q", want)
		}
	}

	// when/then: dashboard exposes typed demoProjects and stable widget ids
	dashJSON, _ := json.Marshal(ops["GET /dashboard"])
	for _, want := range []string{"demoProjects", "classCount", "propertyCount", "review_requested", "waiting_for_me"} {
		if !strings.Contains(string(dashJSON), want) {
			t.Errorf("GET /dashboard must document %q", want)
		}
	}

	// when/then: group projects operation returns {projects: [...]}
	groupProjects, ok := ops["GET /groups/{id}/projects"]
	if !ok {
		t.Fatalf("missing operation GET /groups/{id}/projects")
	}
	groupJSON, _ := json.Marshal(groupProjects)
	for _, want := range []string{"listGroupProjects", "projects", "ProjectSummary"} {
		if !strings.Contains(string(groupJSON), want) {
			t.Errorf("GET /groups/{id}/projects must document %q", want)
		}
	}
}

func TestOpenAPIEmbedded_ProtectedOperations_DeclareBearerAuthAndAuthErrors(t *testing.T) {
	// given: embedded operations
	doc := loadEmbeddedOpenAPI(t)
	exempt := func(path string) bool {
		return path == "/health" || path == "/ready" || path == "/openapi.json" || strings.HasPrefix(path, "/public/")
	}

	// when/then: every protected operation declares bearerAuth and 401/403
	for path, methodsRaw := range openAPIPaths(doc) {
		methods, _ := methodsRaw.(map[string]any)
		for method, opRaw := range methods {
			op, _ := opRaw.(map[string]any)
			if op == nil {
				continue
			}
			opName := strings.ToUpper(method) + " " + path
			if exempt(path) {
				continue
			}
			securityRaw, _ := op["security"].([]any)
			hasBearer := false
			for _, entry := range securityRaw {
				if scheme, ok := entry.(map[string]any); ok {
					if _, ok := scheme["bearerAuth"]; ok {
						hasBearer = true
					}
				}
			}
			if !hasBearer {
				t.Errorf("%s missing bearerAuth security", opName)
			}
			responses, _ := op["responses"].(map[string]any)
			for _, code := range []string{"401", "403"} {
				if _, ok := responses[code]; !ok {
					t.Errorf("%s missing %s response", opName, code)
				}
			}
		}
	}

	// when/then: new agent error codes and gate statuses are documented
	ops := openAPIOperations(doc)
	mrCreateJSON, _ := json.Marshal(ops["POST /projects/{id}/merge_requests"])
	for _, code := range []string{"AGENT-BRANCH-NAMESPACE-VIOLATION", "VER-BRANCH-NOT-FOUND"} {
		if !strings.Contains(string(mrCreateJSON), code) {
			t.Errorf("POST /projects/{id}/merge_requests must document %s", code)
		}
	}
	proposalJSON, _ := json.Marshal(ops["POST /projects/{id}/agent/sandboxes/{sandboxId}/proposals"])
	if !strings.Contains(string(proposalJSON), "AGENT-PROPOSAL-SCOPE-VIOLATION") {
		t.Errorf("proposal operation must document AGENT-PROPOSAL-SCOPE-VIOLATION")
	}
	sandboxJSON, _ := json.Marshal(ops["POST /projects/{id}/agent/sandboxes"])
	if !strings.Contains(string(sandboxJSON), "AGENT-CLIENT-MISMATCH") {
		t.Errorf("sandbox operation must document AGENT-CLIENT-MISMATCH")
	}
	gateJSON, _ := json.Marshal(ops["POST /projects/{id}/agent/sandboxes/{sandboxId}/gate"])
	if !strings.Contains(string(gateJSON), "gate_passed") || !strings.Contains(string(gateJSON), "gate_rejected") {
		t.Errorf("gate operation must document gate_passed/gate_rejected statuses")
	}
}

func TestOpenAPIEmbedded_Paths_OmitAPIV1Prefix(t *testing.T) {
	// given: embedded path keys
	doc := loadEmbeddedOpenAPI(t)

	// when/then: every key is relative to servers[].url (/api/v1)
	for path := range openAPIPaths(doc) {
		if strings.HasPrefix(path, "/api/v1") {
			t.Errorf("path key %q must not include the /api/v1 prefix", path)
		}
		if !strings.HasPrefix(path, "/") {
			t.Errorf("path key %q must start with /", path)
		}
	}
}

func TestOpenAPIEmbedded_PlannedStubs_Return501WithPlannedHeader(t *testing.T) {
	// given: embedded planned stub operations
	ops := openAPIOperations(loadEmbeddedOpenAPI(t))
	planned := []string{
		"GET /projects/{id}/protected_branches",
		"POST /projects/{id}/protected_branches",
		"POST /projects/{id}/repository/branches/merge",
	}

	// when/then: each stub declares x-vedo-status planned and a 501 response with header
	for _, opName := range planned {
		op, ok := ops[opName]
		if !ok {
			t.Fatalf("missing planned operation %s", opName)
		}
		if op["x-vedo-status"] != "planned" {
			t.Errorf("%s x-vedo-status = %v, want planned", opName, op["x-vedo-status"])
		}
		responses, _ := op["responses"].(map[string]any)
		resp501, _ := responses["501"].(map[string]any)
		if resp501 == nil {
			t.Errorf("%s missing 501 response", opName)
			continue
		}
		headers, _ := resp501["headers"].(map[string]any)
		if _, ok := headers["x-vedo-status"]; !ok {
			t.Errorf("%s 501 response missing x-vedo-status header", opName)
		}
	}
}

func TestOpenAPIEmbedded_ForbiddenMachineCapabilities_NotAllowed(t *testing.T) {
	// given: embedded capability matrix and operations
	doc := loadEmbeddedOpenAPI(t)
	forbidden := []string{"write:direct", "merge:self", "publish:public"}
	matrix, _ := doc["x-vedo-capability-matrix"].(map[string]any)
	allowedRaw, _ := matrix["allowed"].([]any)
	deniedRaw, _ := matrix["denied"].([]any)
	allowedSet := map[string]bool{}
	for _, entry := range allowedRaw {
		if scope, ok := entry.(string); ok {
			allowedSet[scope] = true
		}
	}
	deniedSet := map[string]bool{}
	for _, entry := range deniedRaw {
		if scope, ok := entry.(string); ok {
			deniedSet[scope] = true
		}
	}

	// then: forbidden scopes are never allowed and are explicitly denied
	for _, scope := range forbidden {
		if allowedSet[scope] {
			t.Errorf("forbidden machine scope %q must not be allowed", scope)
		}
		if !deniedSet[scope] {
			t.Errorf("forbidden machine scope %q must be listed in denied", scope)
		}
	}
	for _, scope := range []string{"read", "propose:abox", "propose:tbox", "mr:create"} {
		if !allowedSet[scope] {
			t.Errorf("grantable machine scope %q missing from allowed", scope)
		}
	}

	// then: no operation grants a forbidden machine scope
	for opName, op := range openAPIOperations(doc) {
		scopesRaw, _ := op["x-vedo-machine-capability-scopes"].([]any)
		for _, entry := range scopesRaw {
			if scope, ok := entry.(string); ok && deniedSet[scope] {
				t.Errorf("%s grants forbidden machine scope %q", opName, scope)
			}
		}
	}

	// then: no schema enum allows a forbidden capability
	for schemaName, schemaRaw := range openAPISchemas(doc) {
		encoded, _ := json.Marshal(schemaRaw)
		text := string(encoded)
		for _, scope := range forbidden {
			if strings.Contains(text, `"`+scope+`"`) && strings.Contains(text, `"enum"`) {
				// The denied_scopes array in AgentPolicy is documentary; allow it only
				// when the schema does not enumerate allowed scopes.
				if schemaName == "AgentPolicy" {
					continue
				}
				t.Errorf("schema %s enum mentions forbidden scope %q", schemaName, scope)
			}
		}
	}
}

var undocumentedRouteAllowlist = map[string]string{
	"GET /metrics/ontologies":                "KI-046 metrics-service (M13)",
	"GET /metrics/ontologies/{ontology_id}":  "KI-046 metrics-service (M13)",
	"GET /public/ontologies":                 "public browse M11",
	"GET /public/ontologies/{id}":            "public browse M11",
	"GET /public/ontologies/{id}/class-tree": "public browse M11",
	"GET /public/search":                     "public browse M11",
	"GET /docs":                              "Swagger UI dev-only",
	"GET /docs/{filepath}":                   "Swagger UI dev-only",
	"GET /documentation":                     "Antora documentation proxy (static site)",
	"GET /documentation/{filepath}":          "Antora documentation proxy (static site)",
	"ANY /graphql":                           "GraphQL endpoint documented in API reference",
	"POST /inbox/{id}/read":                  "compatibility alias of PUT /inbox/{id}/read",
	"POST /inbox/{id}/done":                  "compatibility alias of PUT /inbox/{id}/done",
}

func TestOpenAPIEmbedded_RoutesVsContract_DriftIsDeterministic(t *testing.T) {
	// given: gateway route registrations and embedded OpenAPI operations
	routeSource, err := os.ReadFile("routes.go")
	if err != nil {
		t.Fatalf("read routes.go: %v", err)
	}
	ops := openAPIOperations(loadEmbeddedOpenAPI(t))

	ginVarPattern := regexp.MustCompile(`(?m)(?:api|orgWrite|ontologyDeprecated|versioningDeprecated)\.(GET|POST|PUT|DELETE|PATCH)\("([^"]+)"`)
	plannedPattern := regexp.MustCompile(`(?m)registerPlannedStub\(http\.Method(Get|Post|Put|Delete|Patch),\s*"([^"]+)"`)
	anyPattern := regexp.MustCompile(`(?m)api\.Any\("([^"]+)"`)
	paramPattern := regexp.MustCompile(`[:*]([A-Za-z0-9_]+)`)

	normalizePath := func(path string) string {
		return paramPattern.ReplaceAllString(path, "{$1}")
	}
	routes := map[string]bool{}
	for _, match := range ginVarPattern.FindAllStringSubmatch(string(routeSource), -1) {
		routes[strings.ToUpper(match[1])+" "+normalizePath(match[2])] = true
	}
	for _, match := range plannedPattern.FindAllStringSubmatch(string(routeSource), -1) {
		routes[strings.ToUpper(match[1])+" "+normalizePath(match[2])] = true
	}
	for _, match := range anyPattern.FindAllStringSubmatch(string(routeSource), -1) {
		routes["ANY "+normalizePath(match[1])] = true
	}

	// when/then: each registered route is documented or explicitly allowlisted
	usedAllowlist := map[string]bool{}
	for route := range routes {
		if _, documented := ops[route]; documented {
			continue
		}
		if _, allowed := undocumentedRouteAllowlist[route]; allowed {
			usedAllowlist[route] = true
			continue
		}
		t.Errorf("route %q is neither documented in OpenAPI nor in the post-MVP allowlist", route)
	}
	for route := range undocumentedRouteAllowlist {
		if !usedAllowlist[route] {
			t.Errorf("stale allowlist entry %q no longer matches any undocumented route", route)
		}
	}
}

func TestOpenAPIEmbedded_ADRBoundaryCrossCheck(t *testing.T) {
	// given: the embedded OpenAPI document and the two boundary ADRs
	doc := loadEmbeddedOpenAPI(t)
	ops := openAPIOperations(doc)
	securityADR, err := os.ReadFile("../../../specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md")
	if err != nil {
		t.Fatalf("read agent autonomy ADR: %v", err)
	}
	apiADR, err := os.ReadFile("../../../specs/adr/ADR-DES.API.rest-gitlab-alignment.md")
	if err != nil {
		t.Fatalf("read REST alignment ADR: %v", err)
	}

	// then: forbidden scopes from the security ADR are denied, never allowed
	matrix, _ := doc["x-vedo-capability-matrix"].(map[string]any)
	allowedJSON, _ := json.Marshal(matrix["allowed"])
	for _, scope := range []string{"write:direct", "merge:self", "publish:public"} {
		if !strings.Contains(string(securityADR), scope) {
			t.Fatalf("security ADR no longer mentions forbidden scope %s", scope)
		}
		if strings.Contains(string(allowedJSON), `"`+scope+`"`) {
			t.Errorf("OpenAPI allowed capability matrix contains forbidden scope %s", scope)
		}
	}

	// then: core endpoints from the REST alignment ADR exist in OpenAPI
	if !strings.Contains(string(apiADR), "/api/v1/projects/{pid}/merge_requests/{merge_request_iid}/merge") {
		t.Fatalf("REST alignment ADR table changed; update the cross-check")
	}
	adrEndpoints := []string{
		"GET /projects", "POST /projects", "GET /projects/{id}", "PUT /projects/{id}", "DELETE /projects/{id}",
		"GET /projects/{id}/repository/commits", "GET /projects/{id}/repository/commits/{sha}/diff",
		"GET /projects/{id}/repository/branches", "POST /projects/{id}/repository/branches",
		"GET /projects/{id}/merge_requests", "POST /projects/{id}/merge_requests",
		"PUT /projects/{id}/merge_requests/{iid}/merge",
		"GET /projects/{id}/releases", "POST /projects/{id}/protected_branches", "POST /projects/{id}/fork",
	}
	for _, opName := range adrEndpoints {
		if _, ok := ops[opName]; !ok {
			t.Errorf("ADR endpoint missing from OpenAPI: %s", opName)
		}
	}

	// then: BOLA/BFLA endpoint classes are recorded for AC-5
	classes, _ := doc["x-vedo-endpoint-security-classes"].(map[string]any)
	bola, _ := classes["bola"].([]any)
	bfla, _ := classes["bfla"].([]any)
	if len(bola) == 0 || len(bfla) == 0 {
		t.Errorf("x-vedo-endpoint-security-classes must record non-empty bola and bfla lists")
	}

	// then: MCP audit and agent policy boundary cases from the E2E spec are documented
	boundarySpec, err := os.ReadFile("../../../tests/e2e/specs/api/rest/remaining-us-api.spec.ts")
	if err != nil {
		t.Fatalf("read remaining US E2E spec: %v", err)
	}
	if !strings.Contains(string(boundarySpec), "/audit/mcp") {
		t.Fatalf("E2E boundary spec no longer covers /audit/mcp; update the cross-check")
	}
	for _, opName := range []string{"GET /audit/mcp", "GET /projects/{id}/agent/policy"} {
		if _, ok := ops[opName]; !ok {
			t.Errorf("boundary operation missing from OpenAPI: %s", opName)
		}
	}
}
