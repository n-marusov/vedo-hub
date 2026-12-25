# Implementation Plan: Close M6 — MCP Write/Proposal Tools and OpenAPI Documentation

Branch: feature/m6-mcp-write-proposal-tools
Created: 2026-12-25

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes
- Mode: full
- UI language: ru
- Artifact language: en

## Roadmap Linkage
Milestone: "M6: MCP Server & API Contract for MVP"
Rationale: closes the two remaining M6 items — "Write/proposal tools" and "OpenAPI documentation" — so M6 can be marked complete.

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary)

Goal:
- Keep the write-path invariant: `branch → commit → MR → review → merge`.
- Give machine principals only capability scopes `read`, `propose:abox`, `propose:tbox`, `mr:create`; never `write:direct`, `merge:self`, `publish:public`.
- Keep AI writes strictly inside `branches/{client}/*`; proposer ≠ approver ≠ publisher.

Constraints:
- Agent proposal contract is create-only: class, property, individual, annotation, parent/domain/range. Delete, move, rename, constraints, semantic reasoning are out of scope.
- MCP server is a thin proxy to API Gateway; no LLM client inside.
- Every MCP tool call is audited (masked parameters, truncated response, trace id, status).
- Project-scoped REST surface is `/api/v1/projects/{pid}/...`; legacy `/api/v1/ontologies/*` and `/api/v1/versioning/*` stay deprecated during migration.
- OpenAPI source of truth: `specs/contracts/rest/vedo-api.openapi.yaml` mirrored by `apps/services/api-gateway/docs/openapi.json`.

Decisions:
- Reuse API Gateway agent sandbox/proposal endpoints, but replace in-memory fake commits with real versioning branch + ontology-service commit + merge request.
- Machine client identity comes from verified JWT claims (`vedo_client_id` / `client_id` / `azp` / user fallback), never from request body.
- Existing agent gate (M16) remains structural-only and in-memory metadata; this plan only makes branch/commit/MR real.

Open questions (from project specs, not blocking this plan):
- `TBD-agent-mcp-surface` — exact MCP tool names remain open in specs; this plan fixes the initial surface to `create_sandbox`, `create_proposal`, `create_merge_request` and records it in OpenAPI/Antora.

## Current State and Gap Summary

- `apps/services/mcp-server`: exposes only read/query tools and local `check_proposal`; `rpc.go` gates every call on `read`; no proposal/commit/MR tools, no per-entity capability matrix.
- `apps/services/api-gateway/handlers/agent_handler.go`: sandbox/proposal/gate state is in-memory; `HandleCreateProposal` invents `randomID("commit")` and never calls ontology-service or versioning-service. Machine `client_id` is taken from request body/header without binding to the token.
- `apps/services/api-gateway/auth/auth.go`: machine capability middleware allows `POST /projects/*/agent/sandboxes*` and `POST /projects/*/merge_requests`, but does not enforce `branches/{client}/*` ownership for machine principals and does not expose client identity in context.
- `apps/services/ontology-service`: class/property/individual writes already record commits through versioning-service (`mutations::record_commit`) but validate references only against Neo4j main state; there is no annotation create endpoint.
- OpenAPI: `apps/services/api-gateway/docs/openapi.json` and `specs/contracts/rest/vedo-api.openapi.yaml` omit `/projects/{pid}/repository/commits|branches` and `/projects/{pid}/merge_requests*`; legacy request schemas drift from handlers; there is no contract test for MVP path coverage.

## Commit Plan

- **Commit 1** (after tasks 1–5): `feat(agent): enforce proposal boundaries and MR branch validation` — contract/security tests, test compose MCP exposure and agent JWT fixtures, auth client identity, branch namespace guard, MR branch validation.
- **Commit 2** (after tasks 6–9): `feat(mcp): implement create-only proposal and merge-request tools` — branch-aware reference validation, annotation endpoint, real branch→commit pipeline, MCP write/proposal tools.
- **Commit 3** (after tasks 10–12): `docs(api): complete M6 OpenAPI contract and traceability` — OpenAPI coverage, contract gates, Antora docs, traceability/manifest/index updates.

## Tasks

### Phase 1: Contract tests and security boundaries (TDD — expected RED)

- [x] **Task 1: Add E2E contract test for the MCP proposal flow**
  - Subtasks (ordered):
    1. Read MCP server source (`apps/services/mcp-server/tools.go`, `rpc.go`) and API Gateway agent handler source (`apps/services/api-gateway/handlers/agent_handler.go`) to derive expected transport paths and fields before writing assertions.
    2. Extend `tests/e2e/scripts/sign-jwt.js` and `tests/e2e/scripts/global-setup.ts` to emit `AGENT_JWT` and `AGENT_READONLY_JWT` into `tests/e2e/specs/jwt-tokens.ts`: `AGENT_JWT` carries `sub`/`user_id: "e2e-agent"`, `vedo_client_id: "e2e-agent"`, `tenant_id: "org-001"`, `vedo_capabilities: ["read","propose:abox","propose:tbox","mr:create"]`; `AGENT_READONLY_JWT` carries only `read`; update token validity checks so missing/expired agent tokens are regenerated.
    3. Expose the MCP server port for host-run Playwright API tests in `deploy/docker-compose.test.yml` (test profile only; default `18095:8095`) and verify `/health` reachability.
    4. Add a small JSON-RPC test helper `tests/e2e/fixtures/mcp-client.ts` (POST `/mcp`, bearer token, trace id, parse `result` / `error.data.code`).
    5. Create `tests/e2e/specs/api/rest/mcp-proposal-flow.spec.ts` following `tests/e2e/specs/api/rest/remaining-us-api.spec.ts` patterns. Cover: `tools/list` advertises `create_sandbox`, `create_proposal`, `create_merge_request` and exposes no `write_class` / `delete_individual` / `merge_self` / `publish_public`; `AGENT_JWT` creates a sandbox, class + property + individual proposals, receives real `branch_name` under `branches/e2e-agent/` and non-empty `commit_id`; commit is visible through `get_commit_history` with `branch`; MR is opened from the agent branch to `main`; delete/move/rename/constraint payloads fail with `422` before a commit; `AGENT_READONLY_JWT` gets `FORBIDDEN_CAPABILITY_SCOPE`; main branch does not contain the proposed entity.
    6. Run the spec and record the RED failures (expected: missing tools/endpoints).
  - BDD naming: `'should <expected> when <condition>'` (TypeScript); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `tests/e2e/scripts/sign-jwt.js`, `tests/e2e/scripts/global-setup.ts`, `tests/e2e/specs/jwt-tokens.ts` (generated), `deploy/docker-compose.test.yml`, `tests/e2e/fixtures/mcp-client.ts`, `tests/e2e/specs/api/rest/mcp-proposal-flow.spec.ts`.
  - Logging requirements: attach `X-Trace-Id` to every MCP and gateway call; on failure print tool name, JSON-RPC error code, HTTP status, trace id; no secrets/tokens in logs.
  - DoD: `AGENT_JWT`/`AGENT_READONLY_JWT` are generated with capability/client claims, MCP test port is reachable, and `mcp-proposal-flow.spec.ts` runs and records the expected RED failures.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-3); `US-agent.authoring.propose-changes` → `specs/user-stories/US-agent.authoring.propose-changes.feature`; `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`; `ADR-DES.INTEGRATION.agent-model-access` → `specs/adr/ADR-DES.INTEGRATION.agent-model-access.md`; `US-query.mcp.query-graph` → `specs/user-stories/US-query.mcp.query-graph.feature`; `specs/vision.md:1000-1005`.

- [x] **Task 2: Add failing MCP server transport tests for proposal tools and capability matrix**
  - Subtasks (ordered):
    1. Create `apps/services/mcp-server/proposal_tools_test.go` (table-driven, BDD names `[Condition]_[Action]_[ExpectedResult]`) covering: `tools/list` exact tool names and required input fields; `create_sandbox` requires `propose:abox` or `propose:tbox`; `create_proposal` requires `propose:tbox` for `class`/`property` and `propose:abox` for `individual`/`annotation`; `create_merge_request` requires `mr:create`; any token carrying `write:direct`, `merge:self`, or `publish:public` is denied even for reads; tokens without capability claims stay human and pass to the gateway; gateway receives exact method/path/body, bearer token, and `X-Trace-Id`; `create_merge_request` rejects `source_branch` outside `branches/{client}/` before calling the gateway; every allowed/denied/error call produces one audit record with masked parameters, truncated response, status, trace id; capability denial never reaches the gateway.
    2. Update `apps/services/mcp-server/server_test.go` count/name assertions for the expanded tool list while keeping the forbidden-tool assertions. Add a case for `get_commit_history` with `branch`: MCP resolves branch name to `branch_id` via gateway branches list and forwards `/repository/commits?branch_id=...`; unknown branch returns a structured error.
    3. Run `go test ./...` in `apps/services/mcp-server` and record expected RED results.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]`; anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/mcp-server/proposal_tools_test.go`, `apps/services/mcp-server/server_test.go`.
  - Logging requirements (implementation contract asserted by tests): DEBUG `mcp.capability.evaluate` with tool, principal type, required scope, granted scopes, decision; WARN `mcp.capability.denied` with tool, user id, client id, trace id; INFO `mcp.audit.recorded` for every call.
  - DoD: `proposal_tools_test.go` and updated `server_test.go` compile and fail for the intended missing behavior, covering tool schemas, capability matrix, denied scopes, audit records, MR namespace pre-check, and `get_commit_history` branch resolution.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-3); `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`; `REQ-FR-integration.boundary.audit-log-content` → `specs/fun-req/REQ-FR-integration.boundary.audit-log-content.yaml`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `specs/vision.md:1000-1005`.

- [x] **Task 3: Add failing gateway auth, handler, and security integration tests for client binding and branch namespace**
  - Subtasks (ordered):
    1. Read handler source (`apps/services/api-gateway/auth/auth.go`, `apps/services/api-gateway/handlers/agent_handler.go`, `apps/services/versioning-service/src/handlers/merge_request_handler.rs`) and derive expectations before writing assertions.
    2. Extend `apps/services/api-gateway/auth/capability_test.go`: client-id claim extraction priority (`vedo_client_id` → `client_id` → `azp` → `user_id`/`sub`); machine `POST /projects/1/merge_requests` reaches the route with `mr:create`; machine branch creation, commit creation, branch merge, and MR merge remain denied; denied scopes reject even reads.
    3. Add `apps/services/api-gateway/handlers/agent_mr_guard_test.go`: machine MR creation with `source_branch=branches/{client}/x` is forwarded to versioning; foreign `branches/other/x` or `feature/x` returns `403 AGENT-BRANCH-NAMESPACE-VIOLATION`; target under `branches/*` is rejected; machine-supplied `author_id`/`author_name` are stripped or rejected (no author spoofing); human tokens are unaffected.
    4. Extend `apps/services/api-gateway/handlers/agent_handler_test.go`: machine sandbox ignores/refuses a body-supplied foreign `client_id`; body/header `client_id` mismatch returns `403 AGENT-CLIENT-MISMATCH`; absent `client_id` uses the token client; proposal access to a foreign sandbox is denied.
    5. Add `mcpBase` (env `MCP_BASE_URL`, default `http://localhost:18095`) and a small JSON-RPC helper in `tests/security/authorization/rbac_test_helpers.go` / `mcp_proposal_boundaries_test.go`, then add `tests/security/authorization/mcp_proposal_boundaries_test.go` (`//go:build integration`) dispatching real HTTP requests. Cover: agent direct write `/ontologies/{id}/individuals` → 403; `PUT /projects/{pid}/merge_requests/{iid}/merge` → 403; `POST /projects/{pid}/merge_requests` from foreign branch → 403; spoofed `client_id` cannot obtain a foreign branch; spoofed MR author is ignored/rejected; proposal on a foreign sandbox → 403/404; MCP `create_proposal` with a read-only token → `FORBIDDEN_CAPABILITY_SCOPE`; verify no branch/commit/MR side effects.
    6. Run unit tests and the security integration suite (expected RED for new cases).
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]`; anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Depends on: Task 1 (MCP port exposure and `AGENT_JWT` / `AGENT_READONLY_JWT` fixtures).
  - Files: `apps/services/api-gateway/auth/capability_test.go`, `apps/services/api-gateway/handlers/agent_mr_guard_test.go`, `apps/services/api-gateway/handlers/agent_handler_test.go`, `tests/security/authorization/rbac_test_helpers.go`, `tests/security/authorization/mcp_proposal_boundaries_test.go`.
  - Logging requirements: denied MR namespace attempts log WARN `agent.mr.namespace_denied` with trace_id, user_id, client_id, source_branch, target_branch; security tests assert error code and absence of side effects, not log text.
  - DoD: new gateway unit tests and `mcp_proposal_boundaries_test.go` real-HTTP cases exist and fail for the new boundaries; expectations are derived from handler source; production code is unchanged.
  - Spec: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `BR-integrity.write-path-invariant` → `specs/business-rules/BR-integrity.write-path-invariant.yaml`; `BR-integrity.agent-autonomy-boundary` → `specs/business-rules/BR-integrity.agent-autonomy-boundary.yaml`; `BR-action.hitl-approval` → `specs/business-rules/BR-action.hitl-approval.yaml`; `US-agent.autonomy.define-boundaries` → `specs/user-stories/US-agent.autonomy.define-boundaries.feature`; `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-2, AC-3).

**Phase 1 DoD:** tests specify the full MCP proposal contract and negative security matrix; `REQ-FR-agent.assist.propose-changes` AC-1/AC-2/AC-3 and `ADR-DES.API.write-path-invariant` have executable failing checks before implementation.

### Phase 2: Gateway and ontology write path implementation

- [x] **Task 4: Enforce token-bound client identity and branch namespace in API Gateway**
  - Subtasks (ordered):
    1. Confirm Task 3 auth/handler tests are RED.
    2. Extend `AuthClaims` in `apps/services/api-gateway/auth/auth.go` with client identity claims (`vedo_client_id`, `client_id`, `azp` fallback) and add `CtxKeyClientID` set by middleware; add `ResolveMachineClientID` helper using sanitized id.
    3. Add `handlers/agent_mr_handler.go` guard for `POST /projects/:id/merge_requests`: for machine principals (effective capability claims present) parse a bounded body, require `source_branch` prefix `branches/{client}/` and reject `target_branch` under `branches/`; return `403 AGENT-BRANCH-NAMESPACE-VIOLATION`; strip/override `author_id` and `author_name` from the body to the token identity (or reject `403` when they conflict) so `resolve_author` cannot prefer a spoofed body author; restore the body and delegate to the existing versioning proxy. Human principals pass through unchanged.
    4. Update `handlers/agent_handler.go`: sandbox `client_id` is derived from the authenticated context for machine principals; ignore body/header `client_id`; if a body/header `client_id` is present and differs from the token client, return `403 AGENT-CLIENT-MISMATCH`; if absent, use the token client. Reject access to sandboxes/proposals belonging to another client. Update `routes.go` to wire the MR guard and pass the actor/client identity.
    5. Run `go test ./...` in `apps/services/api-gateway` and the Task 3 security cases.
  - Files: `apps/services/api-gateway/auth/auth.go`, `apps/services/api-gateway/auth/capability_test.go`, `apps/services/api-gateway/handlers/agent_mr_handler.go` (new), `apps/services/api-gateway/handlers/agent_handler.go`, `apps/services/api-gateway/routes.go`, tests.
  - Logging requirements: DEBUG `auth.client.resolved` (user_id, client_id, source_claim, trace_id); INFO `agent.mr.allowed` (project_id, client_id, source_branch, target_branch, trace_id); WARN `agent.mr.namespace_denied` and `agent.sandbox.client_override_ignored`; never log bearer tokens.
  - DoD: token-derived client identity, `CtxKeyClientID`, MR namespace guard, author-field stripping, deterministic `AGENT-CLIENT-MISMATCH` handling, and sandbox/proposal client isolation are implemented; Task 3 gateway/security tests pass; `go test ./...` in api-gateway is green; required auth/denial logs are emitted.
  - Depends on: Task 3.
  - Spec: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-2).

- [x] **Task 5: Validate merge request branches and project scoping in versioning-service**
  - Depends on: Task 4.
  - Subtasks (ordered):
    1. Read `apps/services/versioning-service/src/handlers/merge_request_handler.rs`, `src/repositories/merge_request_repo.rs` (`create`, `branch_id_by_name`), and existing versioning tests; derive status codes and error codes before writing assertions.
    2. Write Rust tests first: MR creation with nonexistent `source_branch` or `target_branch` returns `404`/`422` with `VER-BRANCH-NOT-FOUND`; a branch belonging to another project is rejected; valid project-scoped branches create `201` MR; empty branch names remain rejected.
    3. Update `create_merge_request_handler` to resolve both branches with `branch_id_by_name(project_id, name)` before `repo.create`; add the error variant/code in `src/error.rs` if needed; use only the path `project_id` for project scoping.
    4. Run `cargo test` in `apps/services/versioning-service`.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]` (Rust); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/versioning-service/src/handlers/merge_request_handler.rs`, `apps/services/versioning-service/src/error.rs` (if new error code), `apps/services/versioning-service/src/repositories/merge_request_repo.rs`, existing/new Rust tests.
  - Logging requirements: DEBUG `merge_request.create.validating` (project_id, source_branch, target_branch); WARN `merge_request.create.branch_not_found` with branch name and project_id; INFO `merge_request.created` (project_id, iid, source_branch, target_branch); no secrets.
  - DoD: `create_merge_request_handler` rejects nonexistent or foreign-project source/target branches with `VER-BRANCH-NOT-FOUND` and creates valid project-scoped MRs; versioning tests pass; `cargo test` is green.
  - Spec: `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1).

- [x] **Task 6: Make ontology-service reference validation branch-aware and fix slash branch resolution**
  - Subtasks (ordered):
    1. Write Rust tests first: `ensure_branch` resolves an existing `branches/{client}/*` branch through project branches list+name match without creating a duplicate/orphan; creating a class/property/individual on a non-main branch succeeds when parent/domain/range/class references were created earlier in the same branch (versioning branch commits contain those subjects); unknown references still fail; main-branch behavior is unchanged; duplicate IDs already present in the branch are rejected; versioning lookup failure on a non-main branch fails closed.
    2. Extend `apps/services/ontology-service/src/versioning_client.rs`: add `resolve_branch_id(ontology_id, branch_name)` using `GET /api/v1/projects/{pid}/repository/branches` list+match (never a raw `:name` path segment for slash names); call it in `ensure_branch` before attempting creation, create only when missing; add branch reference lookup that paginates commits (`per_page=100` until `total` reached) and extracts created entity IDs from `added_triples` (`rdf:type` subjects for class/property/individual).
    3. Use the helper in `classes.rs`, `properties.rs`, `individuals.rs` existence checks (`repo.exists` / `class_exists` OR branch-created IDs) when `params.branch_name() != "main"`; include duplicate-ID check against branch-created IDs. Add a shared `target_exists_in_branch` helper (Class/Property/Individual + branch IDs) in `mutations.rs` for Task 7.
    4. Run `cargo test` in `apps/services/ontology-service`.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]` (Rust); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/ontology-service/src/versioning_client.rs`, `apps/services/ontology-service/src/mutations.rs`, `classes.rs`, `properties.rs`, `individuals.rs`, their tests.
  - Logging requirements: DEBUG `versioning.branch.resolve` (ontology_id, branch, branch_id, found); DEBUG `versioning.branch_refs.loaded` (ontology_id, branch, commit_count, id_count); WARN `versioning.branch_refs.failed` with status/error and fail-closed error returned; INFO commit recorded as today.
  - DoD: `resolve_branch_id` resolves existing slash branches via list+match, `ensure_branch` reuses them without duplicates/orphans, branch-aware reference checks pass for class/property/individual scaffolding, versioning failures fail closed, and `target_exists_in_branch` is available for Task 7; `cargo test` is green.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1); `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `BR-integrity.agent-autonomy-boundary` → `specs/business-rules/BR-integrity.agent-autonomy-boundary.yaml`.

- [x] **Task 7: Add create-only annotation endpoint and materialization in ontology-service**
  - Depends on: Task 6.
  - Subtasks (ordered):
    1. Write Rust unit tests first: annotation request validation, delta contains `target_id` → `vedo:annotation:{property_iri}` → `value`, commit is recorded through the mocked versioning client with `ref`/author params and returned in `x-commit-id`, missing target returns `422 ONT-ANNOTATION-TARGET-NOT-FOUND`, state materialization keeps annotation payloads on class/property/individual nodes.
    2. Implement `AnnotationRequest { target_id, property_iri, value }` and `create_annotation_handler` (new `apps/services/ontology-service/src/annotations.rs` or adjacent module): validate non-empty fields and target existence via the Task 6 branch-aware helper across Class/Property/Individual; build `CommitDelta`; call `mutations::record_commit` with message `Annotation created: {target_id}`; return `201` JSON with `commit_id` plus `x-commit-id`. Register `POST /api/v1/ontologies/:ontology_id/annotations` in `apps/services/ontology-service/src/lib.rs`.
    3. Extend `apps/services/ontology-service/src/handlers/state_handler.rs` to collect `VEDO_ANNOTATION_PREFIX` triples into the `annotations` JSON for `Class` and `Individual` nodes (property path already collects them) so annotations survive merge materialization.
    4. Expose optional `annotations` on class/individual REST read models and Neo4j read queries (`classes.rs`, `individuals.rs`) so a created annotation is observable after merge; if the existing response contract cannot add fields, document diff/export-only observability in Task 10/11.
    5. Run `cargo test` in `apps/services/ontology-service`.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]` (Rust); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/ontology-service/src/annotations.rs` (new), `apps/services/ontology-service/src/lib.rs`, `apps/services/ontology-service/src/handlers/state_handler.rs`, `classes.rs`, `individuals.rs`, existing/new Rust tests.
  - Logging requirements: DEBUG `annotations.create.started` (ontology_id, target_id, property_iri, ref, trace_id); INFO `annotations.create.committed` (ontology_id, target_id, commit_id); WARN `annotations.create.rejected` with reason; ERROR on versioning failure; use existing `tracing` structured context.
  - DoD: annotations endpoint is registered, validates targets via the Task 6 helper, records commits and returns `201` with `commit_id`/`x-commit-id`, state materialization preserves annotations on Class/Property/Individual, read-back is exposed or documented, and `cargo test` is green.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-3); `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md` (§5 creation contract); `specs/vision.md:1000-1005`.

- [x] **Task 8: Implement real branch → commit proposal pipeline in API Gateway**
  - Depends on: Tasks 6 and 7.
  - Subtasks (ordered):
    1. Write unit tests in `apps/services/api-gateway/handlers/agent_proposal_pipeline_test.go` with `httptest` stub versioning/ontology servers: `EnsureBranch` reuses an existing branch, creates a missing `branches/{client}/{name}` from `main` by sending `{name, ontology_id: projectID, source_branch_id: mainBranchID}`, and returns 502 without calling ontology on versioning failure; entity mapping for class (`parents`), property (`property_type`, `domains`, `ranges`, `xsd_type`, `annotations`), individual (`literal_values`, `reference_values`), and annotation (`target_id`, `property_iri`, `value`); scalar/array payload aliases (`parent`/`parents`, `domain`/`domains`, `range`/`ranges`) are normalized; query params `ref`, `author_id`, `author_name`; commit id from `x-commit-id` or body; upstream 409/422 propagated; forbidden operations rejected before any upstream call.
    2. Add `handlers/agent_proposal_pipeline.go` with versioning/ontology clients and configurable URLs (`VERSIONING_SERVICE_URL`, `ONTOLOGY_SERVICE_URL`; default existing service URLs). Implement `EnsureBranch(projectID, clientID, sandboxName)` and `ApplyCreate(projectID, branch, author, entityType, payload)`.
    3. Wire the pipeline into `NewAgentHandler` / `routes.go` (no global mutable state; injectable for tests). Replace fake commit generation in `HandleCreateSandbox` (create/reuse real branch, set base commit from branch head) and `HandleCreateProposal` (strict allowlist validation with array/scalar normalization, ensure branch, apply create, persist real `commit_id`, `branch_name`, status `draft`; map upstream errors; record audit).
    4. Fix `structuralProposalReasons` so canonical array fields (`parents`, `domains`, `ranges`) are accepted alongside legacy scalar aliases; change `HandleRunGate` status to `gate_passed`/`gate_rejected` (do not label a proposal `merged` when no versioning merge happened) while keeping human `accept` working for `gate_passed`; update existing gate/accept tests.
    5. Remove/replace in-memory-only assumptions in `agent_handler.go` tests; keep deterministic gate tests meaningful with real commit ids.
    6. Run `go test ./...` in `apps/services/api-gateway`.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]` (Go); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/api-gateway/handlers/agent_proposal_pipeline.go` (new), `apps/services/api-gateway/handlers/agent_handler.go`, `apps/services/api-gateway/handlers/agent_proposal_pipeline_test.go` (new), `apps/services/api-gateway/routes.go`, `apps/services/api-gateway/handlers/agent_handler_test.go`.
  - Logging requirements: DEBUG `agent.proposal.pipeline.start` (project_id, sandbox_id, entity_type, branch, trace_id); INFO `agent.branch.ensured` (branch, source_branch_id, created/reused); INFO `agent.proposal.committed` (proposal_id, entity_type, branch, commit_id); WARN `agent.proposal.rejected` (reasons) and `agent.proposal.upstream_error` (status); ERROR `agent.pipeline.unavailable`; never log payload secrets.
  - DoD: pipeline ensures `branches/{client}/*` from `main` with `ontology_id`/`source_branch_id`, maps and normalizes all allowed entity types, stores real commit IDs (fake `randomID("commit")` removed), gate statuses are `gate_passed`/`gate_rejected`, and `go test ./...` in api-gateway is green.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-3); `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `BR-integrity.write-path-invariant` → `specs/business-rules/BR-integrity.write-path-invariant.yaml`.

- [x] **Task 9: Implement MCP proposal tools with per-tool capability gating and audit**
  - Depends on: Tasks 4 and 8 (plus Task 1 for the E2E run).
  - Subtasks (ordered):
    1. Confirm Task 2 MCP tests are RED.
    2. Extend `apps/services/mcp-server/auth.go`: capability constants (`read`, `propose:abox`, `propose:tbox`, `mr:create`, denied `write:direct`, `merge:self`, `publish:public`), effective/denied checks mirroring the gateway, client-id extraction priority, and per-tool required-scope resolution (`create_proposal` by `entity_type`, `create_sandbox` propose scopes, `create_merge_request` `mr:create`, read tools `read`).
    3. Update `rpc.go` `handleToolCall`: reject denied scopes first; allow tokens with no capability claims as human principals; enforce the per-tool required scope before invoking `executeTool`; audit denied calls with `FORBIDDEN_CAPABILITY_SCOPE`; keep all existing audit fields.
    4. Create `apps/services/mcp-server/proposal_tools.go` (keep `tools.go` below the 800-line ceiling): tool definitions and strict input schemas — `create_sandbox {project_id, name}`; `create_proposal {project_id, sandbox_id, entity_type, payload}`; `create_merge_request {project_id, source_branch, title, target_branch? (default "main"), description?}`; strict structural validator shared with `check_proposal` (create-only fields, forbidden `delete/move/rename/constraint/merge/reasoning`, scalar/array payload normalization); namespace pre-check for MR `source_branch`; executors forwarding to gateway `/projects/{pid}/agent/sandboxes`, `/projects/{pid}/agent/sandboxes/{sandboxId}/proposals`, `/projects/{pid}/merge_requests`; pass bearer token and trace id; never send caller-controlled `client_id` for machine principals. Also fix `get_commit_history` in `tools.go`: when a `branch` argument is present, resolve it to `branch_id` via the gateway project branches list and forward `/projects/{pid}/repository/commits?branch_id=...`; an unknown branch returns a structured NOT_FOUND error and must not fall back to an unscoped commit listing.
    5. Run `go test ./...` in `apps/services/mcp-server`; run the E2E spec from Task 1.
  - Files: `apps/services/mcp-server/auth.go`, `apps/services/mcp-server/rpc.go`, `apps/services/mcp-server/tools.go`, `apps/services/mcp-server/proposal_tools.go` (new), tests.
  - Logging requirements: DEBUG `mcp.tool.execute` (tool, project_id, principal type, required scope, trace_id); INFO `mcp.audit.recorded`; WARN `mcp.capability.denied` and `mcp.namespace.denied` (tool, user_id, client_id, trace_id); ERROR `mcp.gateway.call_failed`; masked parameters only.
  - DoD: MCP exposes the three proposal tools with the exact input schemas, per-tool capability gating and audit, namespace pre-check, and branch-bound `get_commit_history`; `go test ./...` in mcp-server and `mcp-proposal-flow.spec.ts` are green.
  - Spec: `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml` (AC-1, AC-3); `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`; `REQ-FR-integration.boundary.audit-log-content` → `specs/fun-req/REQ-FR-integration.boundary.audit-log-content.yaml`; `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `specs/vision.md:965-1005`.

**Phase 2 DoD:** agents can create only the allowed entity types in `branches/{client}/*`, each action produces a real versioning commit and a merge request; MR creation rejects nonexistent or foreign-project branches; direct writes and agent merge remain impossible; annotation and branch-local scaffolding references work end to end; `REQ-FR-agent.assist.propose-changes` AC-1/AC-2/AC-3 and `ADR-DES.API.write-path-invariant` pass.

### Phase 3: OpenAPI documentation and contract gates

- [x] **Task 10: Complete OpenAPI contract for MVP and align the embedded gateway spec**
  - Subtasks (ordered):
    1. Add expected MVP operation checks first (in `apps/services/api-gateway/openapi_contract_test.go`, detailed in Task 11) or list expected operations in the task; edit `specs/contracts/rest/vedo-api.openapi.yaml` first (contract-first), then mirror into `apps/services/api-gateway/docs/openapi.json`; bump both versions identically (`0.6.0` → `0.7.0`).
    2. Add missing project-scoped operations with request/response schemas and auth. Keep path keys relative to the `servers[].url` base `/api/v1` (existing convention: `/projects/{id}/...`, `/ontologies/{id}/...`; no `/api/v1` prefix in keys):
       - `/projects/{id}/repository/branches` (GET, POST), `/projects/{id}/repository/branches/{name}` (GET, DELETE);
       - `/projects/{id}/repository/commits` (GET, POST), `/projects/{id}/repository/commits/{sha}` (GET), `/projects/{id}/repository/commits/{sha}/diff` (GET);
       - `/projects/{id}/merge_requests` (GET, POST), `/projects/{id}/merge_requests/{iid}` (GET, PUT), `/projects/{id}/merge_requests/{iid}/merge` (PUT), `/projects/{id}/merge_requests/{iid}/diffs`, `/projects/{id}/merge_requests/{iid}/checks`, `/projects/{id}/merge_requests/{iid}/checks/rerun`, `/projects/{id}/merge_requests/{iid}/approvals`, `/projects/{id}/merge_requests/{iid}/approve`, `/projects/{id}/merge_requests/{iid}/reviews`, `/projects/{id}/merge_requests/{iid}/notes`.
    3. Fix schema drift on existing paths: `CreateClassRequest` (`id`, `label`, `comment`, `parents`), `CreatePropertyRequest` (`property_type`, `domains`, `ranges`, `xsd_type`, `characteristics`, `annotations`), `CreateIndividualRequest` (`id`, `label`, `comment`, `class_id`, `literal_values`, `reference_values`), `CreateCommitRequest` (`branch_id`, `message`, `author_id`, `author_name`, `delta`), `CreateBranchRequest` (`name`, `ontology_id`, `source_branch_id`), plus annotations endpoint `/ontologies/{id}/annotations`.
    4. Update agent sandbox/proposal/gate/policy/audit operation schemas to reflect real `branch_name`, `commit_id`, token-bound `client_id`, and new errors (`AGENT-BRANCH-NAMESPACE-VIOLATION`, `AGENT-PROPOSAL-SCOPE-VIOLATION`, `VER-BRANCH-NOT-FOUND`).
    5. Document auth on every protected operation (`bearerAuth`, role requirements, machine capability scopes, 401/403 responses); mark legacy `/ontologies/*` and `/versioning/*` operations `deprecated: true` and document `Deprecation`/`Sunset` headers; ensure core MVP endpoints (groups/projects/members, ABox, SPARQL/CYPHER, introspection, MCP audit, health/ready/openapi) are covered.
    6. Add the remaining MVP endpoints currently absent from OpenAPI (see `apps/services/api-gateway/routes.go:416-421,504-532`): AI/document extraction (`POST /ontologies/{id}/generate-from-text`, `/documents/extract`, `/documents/extract/batch`, `/ai/suggest-classes`, `/ai/suggest-properties`, `/ai/suggest-relationships`, `/ai/complete`, `/ai/refine`), comments (`GET/POST /ontologies/{id}/comments`, `GET /comments/count`), validation (`POST /ontologies/{id}/validate`), and deprecated draft (`PUT /ontologies/{id}/draft`); document planned stubs (`GET/POST /projects/{id}/protected_branches`, `POST /projects/{id}/repository/branches/merge`) with `501` and `x-vedo-status: planned` per stub policy.
    7. Update `specs/contracts/INDEX.yaml` operation list and align its contract version with the new OpenAPI version (currently `0.3.0` while the spec is `0.6.0`).
  - Files: `specs/contracts/rest/vedo-api.openapi.yaml`, `apps/services/api-gateway/docs/openapi.json`, `specs/contracts/INDEX.yaml`.
  - Logging requirements: no new runtime logging; keep `openapi.spec.valid` startup log (path count) and make contract tests report missing operations/schemas by name; YAML/JSON parse failures must fail the check loudly.
  - DoD: contract YAML and embedded JSON contain the full MVP operations/schemas/auth/deprecation with no `/api/v1` path-key prefix, both are version `0.7.0`, `INDEX.yaml` operations and version match, and both files parse cleanly.
  - Spec: `REQ-FR-api.contract.rest-gitlab-alignment` → `specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml` (AC-6); `US-api.docs.openapi` → `specs/user-stories/US-api.docs.openapi.feature`; `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`.

- [x] **Task 11: Add OpenAPI contract gates, ADR boundary check, and Antora documentation**
  - Depends on: Task 10.
  - Subtasks (ordered):
    1. Add `apps/services/api-gateway/openapi_contract_test.go`: assert embedded OpenAPI contains required MVP operations (project-scoped repository commits/branches, merge requests, agent sandbox/proposal endpoints, introspection, MCP audit, annotation endpoint, AI/document extraction, comments, validation, deprecated draft, planned stubs with `501`/`x-vedo-status: planned`), required request schema fields, `bearerAuth` security on protected operations, and absence of forbidden machine capabilities (`write:direct`, `merge:self`, `publish:public`) as allowed operations; verify path keys omit the `/api/v1` prefix. Add an explicit allowlist for post-MVP routes not yet documented (public browse M11, metrics KI-046, docs) so route-vs-OpenAPI drift is deterministic.
    2. Cross-check the ADR forbidden list and E2E boundary spec against OpenAPI per skill rule: compare `ADR-DES.API.rest-gitlab-alignment` endpoint table, `ADR-DES.SECURITY.agent-autonomy-boundary` forbidden scopes, and `tests/e2e/specs/api/rest/remaining-us-api.spec.ts` boundary cases; add any missing operations/auth notes and record BOLA/BFLA endpoint classes (AC-5).
    3. Ensure `tools/scripts/check-openapi-drift.sh` passes (parity of operations, schemas, version between contract YAML and embedded JSON); keep it wired into the existing validation path and note the contract-first CI check in the testing docs if missing.
    4. Update Antora: `docs/antora/integrator-guide/modules/ROOT/pages/agent-and-mcp.adoc` (new MCP tools and their input schemas, capability matrix, branch namespace, commit/MR behavior, `get_commit_history` branch binding, forbidden ops, audit, error codes) and `docs/antora/integrator-guide/modules/ROOT/pages/api-reference.adoc` (project-scoped versioning/MR/agent surface, capability scopes, deprecation headers, OpenAPI link).
    5. Run `go test ./...` in `apps/services/api-gateway`, `bash tools/scripts/check-openapi-drift.sh`, and the Antora build (`cd docs/antora && npx antora antora-playbook.yml`).
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]` (Go); anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Files: `apps/services/api-gateway/openapi_contract_test.go` (new), `docs/antora/integrator-guide/modules/ROOT/pages/agent-and-mcp.adoc`, `docs/antora/integrator-guide/modules/ROOT/pages/api-reference.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` (only if gate command is missing).
  - Logging requirements: contract/drift failures print the exact missing operation/schema name and exit non-zero; Antora build failures fail the checkpoint; no silent fallback.
  - DoD: `openapi_contract_test.go` passes, `tools/scripts/check-openapi-drift.sh` exits 0, ADR boundary cross-check shows no missing operations, Antora docs describe the MCP/REST surfaces, and Antora build passes.
  - Spec: `US-api.docs.openapi` → `specs/user-stories/US-api.docs.openapi.feature`; `REQ-FR-api.contract.rest-gitlab-alignment` → `specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml` (AC-5, AC-6); `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`.

**Phase 3 DoD:** `US-api.docs.openapi` scenario (integrator finds endpoint and request/response structure) is satisfied; `REQ-FR-api.contract.rest-gitlab-alignment` AC-5/AC-6 pass; contract drift and Antora build are green.

### Phase 4: Traceability and validation gates

- [x] **Task 12: Update traceability.yaml and regenerate specs manifest/index**
  - Depends on: Tasks 1–11.
  - Subtasks (ordered):
    1. Add `vdo:TestSuite` entries and `vdo:validates` triples in `specs/traceability.yaml` for every new/changed test file: `apps/services/mcp-server/proposal_tools_test.go`, `apps/services/api-gateway/handlers/agent_mr_guard_test.go`, `apps/services/api-gateway/handlers/agent_proposal_pipeline_test.go`, `apps/services/api-gateway/openapi_contract_test.go`, `tests/security/authorization/mcp_proposal_boundaries_test.go`, `tests/e2e/specs/api/rest/mcp-proposal-flow.spec.ts`, new versioning-service MR validation tests, and new ontology Rust tests; add/update entries for the MCP server tool surface, API Gateway endpoints, ontology annotation endpoint, and updated OpenAPI contract; remove stale triples for renamed/deleted tests.
    2. Run specs validators and regeneration: `python3 scripts/ci/build_manifest.py`, `python3 scripts/ci/build_index.py`, `python3 scripts/ci/validate_yaml.py`, `python3 scripts/ci/validate_markdown.py`; fix any failures.
    3. Commit changes inside the `specs/` git submodule (contract YAML, `traceability.yaml`, generated `manifest.json`, `index/`), then update the parent repository's submodule pointer in a separate commit per `.gitmodules`.
  - Files: `specs/traceability.yaml`, `specs/manifest.json`, `specs/index/` (generated), `specs/contracts/rest/vedo-api.openapi.yaml`, `specs/contracts/INDEX.yaml`.
  - Logging requirements: commands print explicit failure reasons and exit non-zero; do not suppress validator output; no runtime logging changes.
  - DoD: traceability entries/triples cover all new tests and artifacts, all four specs validators pass, manifest/index are regenerated, and `specs/` submodule commit plus parent pointer update are recorded.
  - Spec: `REQ-FR-integration.boundary.audit-log-content` → `specs/fun-req/REQ-FR-integration.boundary.audit-log-content.yaml`; `US-agent.authoring.propose-changes` → `specs/user-stories/US-agent.authoring.propose-changes.feature`; `.ai-factory/RULES.md` Traceability §1; `specs/traceability.yaml`; `AGENTS.md` contracts for SDD artifact writing.

**Phase 4 DoD:** `specs/traceability.yaml`, `specs/manifest.json`, and `specs/index/` reflect all new tests and artifacts; all SDD validators pass with no drift.

## Acceptance Criteria

**All Acceptance Criteria below are mandatory: every item must be satisfied and checked before the plan can be considered complete. Do not mark the plan or milestone done with any unchecked item.**

- [x] All tests pass: `go test ./...` (`apps/services/api-gateway`, `apps/services/mcp-server`), `cargo test` (`apps/services/ontology-service`, `apps/services/versioning-service`), `tests/security/authorization` integration suite, and `tests/e2e/specs/api/rest/mcp-proposal-flow.spec.ts`.
- [x] Test Quality Score (TQS) ≥ bronze (6.0)
- [x] No B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [x] Traceability annotations present (`// Validates: REQ-...`)
- [x] New tests meet minimum quality (TQS ≥ bronze) for MCP server / gateway / ontology test suites.
- [x] `MCP` tools `create_sandbox`, `create_proposal`, `create_merge_request` work end to end through the gateway; every proposal produces a real commit in `branches/{client}/*`, and MR creation is possible without agent merge/publish capability.
- [x] Delete, move, rename, constraints, merge, publish remain rejected/absent for agents; direct writes to main remain impossible.
- [x] MR creation rejects nonexistent or foreign-project branches (`VER-BRANCH-NOT-FOUND`); `get_commit_history` is bound to the requested branch.
- [x] `tools/scripts/check-openapi-drift.sh` returns 0; `go test` OpenAPI contract test passes; Antora build passes; OpenAPI path keys remain relative to `/api/v1` and `specs/contracts/INDEX.yaml` version matches.
- [x] `specs/traceability.yaml`, `specs/manifest.json`, and `specs/index/` are regenerated and validators pass.
- [x] Docs checkpoint completed via `$aif-docs` workflow (OpenAPI contract + Antora integrator guide).

## Risks and Mitigations

| Risk | Mitigation |
|------|------------|
| Ontology-service validates references against Neo4j main and rejects branch-local scaffolding | Task 6 adds branch-aware reference lookup from versioning commits; tests cover class→property→individual chains in one branch |
| Slash-containing branch names (`branches/{client}/*`) break URL path lookups in versioning | Branch resolution uses list-by-name / `branch_id` and creates branches through project-scoped body endpoints; no raw `:name` path for slash names |
| Machine token spoofs `client_id` to write into another agent's branch namespace | Task 4 derives client id from verified token claims, ignores body overrides for machine principals, and guards MR source branch namespace |
| MR references nonexistent or cross-project branches | Task 5 validates both branches against the path project before creating the MR |
| Agent E2E tokens lack capability claims and are treated as human | Task 1 generates `AGENT_JWT` / `AGENT_READONLY_JWT` with `vedo_capabilities` and `vedo_client_id` and refreshes them in global setup |
| OpenAPI drift between contract YAML and embedded JSON | Edit contract first, mirror both, enforce `check-openapi-drift.sh` + Go contract test in CI |
| Existing in-memory sandbox/proposal metadata lost on gateway restart | Concern tracked by KI-044 (M7); this plan makes branch/commit/MR durable in versioning-service while keeping sandbox metadata as M16 scope; do not mark KI-044 closed |
