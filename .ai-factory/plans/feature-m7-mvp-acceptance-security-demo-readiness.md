# Implementation Plan: M7 — MVP Acceptance, Security & Demo Readiness

Branch: feature/m7-mvp-acceptance-security-demo-readiness
Created: 2026-12-25

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: Closes all open M7 items (E2E demo chain, authorization regression, destructive-action safety, UI state completeness, UI known issues KI-050–KI-068, smoke tests, operator runbook, KI-007/044/048/049) and stabilizes the minimal MVP demo chain for showcase.

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary)

Goal:
- Stabilize the MVP demo chain and close acceptance/security gaps before 1.0 productization.

Constraints:
- Write-path invariant: no direct writes to ontology; all ontology mutations must go branch → commit → MR → merge (ADR-DES.API.write-path-invariant).
- REST surface is GitLab-aligned under `/projects/{pid}/...`; legacy `/ontologies/*` stays guarded with deprecation headers until M10/M11 removal.
- Demo projects are the template mechanism (templates-via-forks); 5 `VEDO Demos` projects and `POST /api/v1/projects/{id}/fork` are the onboarding path.
- MCP is read-only plus create-only proposals in `branches/{client}/*`; no direct writes, auto-merge, or publish.

Decisions:
- BOLA/BFLA policy requires 403 (never 404/500) with audit rows; tests must dispatch real HTTP requests, not mock assertions.
- Every UI page must cover loading skeleton → error + Retry → empty state (CTA where safe); use shared `Skeleton`/`ErrorState`/`EmptyState` primitives and `describeApiError`.
- Dev service state must persist across container restarts via PostgreSQL, reusing existing schemas where present.
- Functional plan anchors live in `specs/` (submodule); design contract in `design/` is canonical for UI components.
- Test stack uses a deterministic test-only LLM/extractor provider for document generation (Task 2); landing demos in `publish-browse-ui/src/data/demos.ts` stay static and only author-profile links use seeded project IDs (Task 21).

Open questions:
- None — resolved by Tasks 2 and 21.

## Commit Plan
- **Commit 1** (after tasks 1-5): "test(e2e): add MVP demo chain smoke, deterministic extractor mode, and test-stack seed"
- **Commit 2** (after tasks 6-8): "fix(authz): enforce 403 never-404 BOLA/BFLA semantics and strict regression tests"
- **Commit 3** (after tasks 9-11): "feat(ui,api): add destructive-action confirmations and API guardrails"
- **Commit 4** (after tasks 12-15): "fix(ui): normalize loading/error/empty states across pages with E2E coverage"
- **Commit 5** (after tasks 16-17): "fix(ui): close open UI known issues KI-050–KI-068"
- **Commit 6** (after tasks 18-21): "fix(ki): reconcile UC registry, dedupe comments, persist social state, align author profiles"
- **Commit 7** (after tasks 22-24): "feat(persistence): persist gateway, mcp, and publisher state across restarts"
- **Commit 8** (after tasks 25-26): "docs(ops): add operator runbook and vedo-cli diagnose support"
- **Commit 9** (after task 27): "chore(specs): update traceability and close M7 known issues"

## Tasks

### Phase 1: E2E Demo Chain & Smoke Foundation

- [x] **Task 1: Add demo seed support to the test stack**
  - Deliverable: `make seed-test` seeds the five `VEDO Demos` projects into the isolated test stack idempotently (re-run makes no duplicates), using the real API write path; `ensure-dbs.sh` works for both dev and test environments; the test compose file provides the one-shot seed service; CI and acceptance run the seed before E2E.
  - Files: `deploy/docker-compose.test.yml` (one-shot `dev-seed` service under `profiles: ["seed"]`, JWT key mount, `depends_on: service_healthy` for api-gateway/ontology/versioning/commenting/publisher/mcp), `deploy/seeds/dev/ensure-dbs.sh` (parameterize `ENV_FILE` / `COMPOSE_FILE`, restart services when tables are missing), `deploy/seeds/dev/seed.mjs` (test env support, summary output), `Makefile` (`seed-test` using `config/.env.test` + `deploy/docker-compose.test.yml`), `deploy/ci/gitlab-ci.yml` (`e2e-playwright` runs `make seed-test` before `run-ci.sh`), `tools/scripts/verify-acceptance.sh` (run `make seed-test` on the fresh test stack before security/Playwright phases).
  - Verification: `make docker-up-test` then `make seed-test` twice; query `GET /api/v1/projects` and confirm exactly 5 `VEDO Demos` projects and paired ontologies; CI job and acceptance script seed before E2E.
  - Spec anchors: `ADR-DES.PROCESS.templates-via-forks` → `specs/adr/ADR-DES.PROCESS.templates-via-forks.md`; `US-projects.lifecycle.fork` → `specs/user-stories/US-projects.lifecycle.fork.feature`; `REQ-FR-process.workflow.e2e-testing` → `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`.
  - Logging requirements: seed script logs structured lines per step (`step`, `project key`, `project.id`, `ontology_id`, `outcome`); `ensure-dbs.sh` logs each DB name and result; failures exit non-zero with the HTTP status and response body.
  - Depends on: none.

- [x] **Task 2: Add deterministic LLM/extractor test mode for the test stack**
  - Deliverable: test-only deterministic provider/mode returns a validated `OntologyBuildSequence` fixture for uploaded MD/TXT without an external LLM, so the real-stack demo-chain document/NL step works without `LLM_API_KEY`; enabled only in `docker-compose.test.yml` (e.g. `LLM_PROVIDER=stub` and/or `DOC_EXTRACTOR_TEST_MODE=true`); production defaults unchanged (provider still requires credentials); no whole-UI route mocking for apply/commit — only the LLM response is deterministic.
  - Files: `apps/services/document-extractor/config.py`, `apps/services/document-extractor/llm/client.py` (stub provider branch or separate module), `apps/services/document-extractor/api/routes.py` (if bypassing policy/usage is required in stub mode), `apps/services/document-extractor/llm/client_test.py` (or new test), `apps/services/shared/llm/providers/` and `apps/services/ai-orchestration-service/` only if the NL→OWL path is exercised, `deploy/docker-compose.test.yml` (test env flags), `config/.env.test` (non-secret test flags).
  - Spec anchors: `REQ-FR-api.contract.doc-extract-flow` → `specs/fun-req/REQ-FR-api.contract.doc-extract-flow.yaml`; `US-io.document.preview-sequence` → `specs/user-stories/US-io.document.preview-sequence.feature`; `REQ-FR-process.workflow.e2e-testing` → `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`.
  - Logging requirements: provider logs active mode (`stub`) and trace/request id at INFO; stub never logs prompt/response secrets; test asserts no external HTTP calls are made and `LLM_API_KEY` is absent.
  - Testing note: Python/Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: none.

- [x] **Task 3: Add M7 Playwright config and real-stack MVP demo-chain spec (initial RED)**
  - Deliverable: a dedicated real-stack smoke suite covering the MVP chain: public landing → group → project → members → fork demo / document generation → TBox/ABox edit → class/TBox/ABox navigation → commit/history/diff → MR create/approve/merge → REST verification. Run via `make test-e2e-mvp-smoke`; included in the E2E CI gate as a smoke phase and in `verify-acceptance.sh`.
  - Files: `tests/e2e/config/playwright.m7.demo.config.ts`, `tests/e2e/specs/m7/demo-chain.spec.ts`, `tests/e2e/package.json`, `Makefile`, `tests/e2e/scripts/run-ci.sh`, `deploy/ci/gitlab-ci.yml`, `tools/scripts/verify-acceptance.sh`, `specs/qa/TC-platform.mvp.demo-chain.feature` (valid `TC-<domain>.<subdomain>.<action>` name; tags `@TC-platform.mvp.demo-chain @US-projects.lifecycle.fork @REQ-FR-process.workflow.e2e-testing`; regenerate manifest/index and run specs validators).
  - Test subtasks sequence: (1) write the spec asserting each chain step and the Gherkin TC anchored to existing US files; (2) run it against the seeded test stack with the deterministic extractor (Task 2) and record RED failures; (3) add only test-harness fixes needed for the chain (fixtures, auth, dynamic names, cleanup); document/NL step uses the stub provider but apply/commit use real APIs.
  - Spec anchors: `REQ-FR-process.workflow.e2e-testing` → `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`; `REQ-FR-process.workflow.preprod-release-gates` → `specs/fun-req/REQ-FR-process.workflow.preprod-release-gates.yaml`; `REQ-FR-ui.experience.public-landing-user-flow` → `specs/fun-req/REQ-FR-ui.experience.public-landing-user-flow.yaml`; `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`; `US-org.groups.create` → `specs/user-stories/US-org.groups.create.feature`; `US-org.projects.create` → `specs/user-stories/US-org.projects.create.feature`; `US-projects.lifecycle.fork` → `specs/user-stories/US-projects.lifecycle.fork.feature`; `US-io.document.preview-sequence` → `specs/user-stories/US-io.document.preview-sequence.feature`; `US-editor.classes.create-parents` → `specs/user-stories/US-editor.classes.create-parents.feature`; `US-abox.individuals.create` → `specs/user-stories/US-abox.individuals.create.feature`; `US-browse.tree.graph-view` → `specs/user-stories/US-browse.tree.graph-view.feature`; `US-git.commits.create` → `specs/user-stories/US-git.commits.create.feature`; `US-git.commits.compare` → `specs/user-stories/US-git.commits.compare.feature`; `BR-action.merge-request-workflow` → `specs/business-rules/BR-action.merge-request-workflow.yaml`; `ADR-DES.UI.public-landing-architecture` → `specs/adr/ADR-DES.UI.public-landing-architecture.md`; `GATE-E2E` → `specs/qa/gates.yaml`; `specs/qa/_contract.yaml`; `specs/qa/_template.feature`.
  - Logging requirements: spec logs each chain step name at INFO and dumps method/URL/status/body on failure; Playwright captures screenshot/trace on failure; harness failures include the stack service and endpoint.
  - Testing note: BDD naming for TypeScript: `'should <expected> when <condition>'`. Anti-patterns: see `.ai-factory/rules/test-quality.md`. TC file must follow `specs/qa/_contract.yaml` and `_template.feature`.
  - Depends on: 1, 2.

- [x] **Task 4: Add MCP JSON-RPC smoke spec**
  - Deliverable: a real-stack smoke spec exercising `POST /mcp` JSON-RPC `initialize`, `tools/list`, and `tools/call` for a read-only tool (`list_classes` or `introspect_ontology`) with a token carrying `vedo_capabilities: ["read"]`, asserting the response and an audit row visible via `GET /api/v1/audit/mcp` using an owner/admin JWT (audit route is tenant-admin only).
  - Files: `tests/e2e/specs/m7/mcp-smoke.spec.ts`, `tests/e2e/config/playwright.m7.demo.config.ts`, `tests/e2e/scripts/run-ci.sh`, shared auth/fixture helper for machine token + owner token.
  - Spec anchors: `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `US-query.mcp.query-graph` → `specs/user-stories/US-query.mcp.query-graph.feature`; `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`.
  - Logging requirements: log request id, tool name, status, and audit query result; on failure log JSON-RPC error object.
  - Testing note: BDD naming `'should <expected> when <condition>'`.
  - Depends on: 3.

- [x] **Task 5: Supersede or activate skipped core MVP GUI specs**
  - Deliverable: per-file disposition is fixed: activate only MVP paths already covered by `ontology-lifecycle`, `abox-crud`, `graph-visualization`; keep post-MVP suites (`editor.spec.ts`, `browse.spec.ts`, `git.spec.ts`, `commenting-flow.spec.ts`, `api.spec.ts`, `team.spec.ts`) skipped with explicit milestone annotations (M9/M10/M11/M12) and map them in the M7 TC; strengthen `compose-health.spec.ts` to assert real `/health` responses for all services instead of fixture-shape/truthy checks.
  - Files: `tests/e2e/specs/gui/flows/editor.spec.ts`, `browse.spec.ts`, `git.spec.ts`, `commenting-flow.spec.ts`, `api.spec.ts`, `team.spec.ts`, `tests/e2e/specs/gui/smoke/compose-health.spec.ts`, `tests/e2e/specs/gui/smoke/versioning-tabs.spec.ts`, `metrics-page.spec.ts` (annotations only; state tests handled in Task 15).
  - Spec anchors: `REQ-FR-process.workflow.e2e-testing` → `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`; `REQ-FR-process.workflow.preprod-release-gates` → `specs/fun-req/REQ-FR-process.workflow.preprod-release-gates.yaml`; `US-browse.tree.graph-view` → `specs/user-stories/US-browse.tree.graph-view.feature`; `US-git.commits.create` → `specs/user-stories/US-git.commits.create.feature`; `US-git.branches.create-switch` → `specs/user-stories/US-git.branches.create-switch.feature`; `US-team.comments.feed` → `specs/user-stories/US-team.comments.feed.feature`; `US-editor.classes.create-parents` → `specs/user-stories/US-editor.classes.create-parents.feature`; `US-api.ontologies.read-rest` → `specs/user-stories/US-api.ontologies.read-rest.feature`.
  - Logging requirements: each enabled spec logs the setup/seed and cleanup actions; on failure log mocked vs real endpoint used; compose health failures include the service name and status.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`.
  - Depends on: 3.

**Phase 1 DoD:** `make seed-test` seeds 5 demo projects idempotently from test compose/CI/acceptance; deterministic extractor provider works without `LLM_API_KEY`; `make test-e2e-mvp-smoke` runs the real-stack demo chain (including MR create/merge) and MCP smoke; skipped MVP suites have a documented disposition; `compose-health.spec.ts` asserts real service health; `bash tests/e2e/scripts/run-ci.sh` executes the smoke phase. Verifies `REQ-FR-process.workflow.e2e-testing` AC (P0 pass), `REQ-FR-api.contract.doc-extract-flow` / `US-io.document.preview-sequence`, `US-projects.lifecycle.fork`, `US-platform.landing.first-visit`, `US-query.mcp.query-graph`, `BR-action.merge-request-workflow`, and `ADR-DES.UI.public-landing-architecture` E2E checklist item.

### Phase 2: Authorization Regression Checks

- [x] **Task 6: Enforce object-level authorization with 403 never-404 semantics**
  - Deliverable: object-ID endpoints for ontology/branch access return 403 `FORBIDDEN_CROSS_TENANT_ACCESS` or `FORBIDDEN_OBJECT_NOT_FOUND_OR_ACCESS_DENIED` instead of proxying to 404; permission/missing errors on group/project destructive handlers map to 403/404 correctly; gateway role weights implement the explicit ladder mapping (`guest`/`viewer`/`reporter` → 0, `editor`/`developer` → 1, `maintainer` → 2, `owner` → 3, keeping existing `reviewer` = 1); full publisher/Keycloak alignment remains KI-004 in M10.
  - Files: `apps/services/api-gateway/routes.go` (ontology/branch object auth middleware, `/api/v1/branches/:id` handling), `apps/services/api-gateway/handlers/ontology_handler.go`, `apps/services/api-gateway/handlers/project_resolver.go` (reuse identifier resolution), `apps/services/api-gateway/handlers/org_handler.go`, `apps/services/api-gateway/auth/auth.go` (`roleWeight`), `apps/services/auth-service/internal/grpc/server.go` (`mapOrgError`), `apps/services/auth-service/org/org.go` (`CheckAccess`), unit tests in `apps/services/api-gateway/auth`.
  - Spec anchors: `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` → `specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`; `REQ-NFR.SECURITY.bola-bfla-negative-tests` → `specs/nonfun-req/REQ-NFR-security.functional-suitability.bola-bfla-negative-tests.yaml`; `REQ-NFR.SECURITY.organization-access-model` → `specs/nonfun-req/REQ-NFR-security.functional-suitability.organization-access-model.yaml`; `ADR-DES.API.organization-rest-endpoints` → `specs/adr/ADR-DES.API.organization-rest-endpoints.md`; `BR-auth.role-ladder` → `specs/business-rules/BR-auth.role-ladder.yaml`; `specs/qa/security/bola-bfla.threat-model.yaml`.
  - Logging requirements: structured JSON audit log for every authorization denial (`user`, method, path, object id, decision, trace_id) at WARN; never include resource-existence details in the HTTP response or logs visible to the caller; DEBUG for resolver mapping decisions.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; unit tests cover role weights and error mapping; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: none.

- [x] **Task 7: Tighten and activate authorization regression tests (including 4 RED cases)**
  - Deliverable: TC-001/TC-003/TC-011/TC-012 assert strict 403 with the expected error code and audit row (404 no longer passes); permissive `assertStatus` calls in RBAC/fork suites replaced with strict helpers; skipped `bola_bfla_fixtures_test.go` cases activated; group/project role matrix tests for Owner, Maintainer, Developer, Reporter, Guest cover BOLA/BFLA (with Developer/Guest aliases and memberships added to test helpers); full security integration suite green.
  - Files: `tests/security/authorization/rbac_cross_tenant_bola_test.go`, `rbac_idor_visibility_pagination_test.go`, `rbac_bfla_membership_test.go`, `rbac_fork_idempotency_test.go`, `bola_bfla_fixtures_test.go`, `fork_bola_test.go`, `rbac_test_helpers.go`, `jwt_mint.go` (add Developer/Guest user specs), `seed_test_data.go` (seed Developer/Guest memberships), plus new group/project role regression test file.
  - Subtasks sequence: (1) read the relevant handler and middleware source and derive exact expected status codes, error codes, and route patterns before writing assertions; (2) tighten/add strict negative tests dispatching real HTTP requests (no mock assertions); (3) run against the test stack and fix remaining product gaps in Task 6 scope.
  - Spec anchors: `REQ-NFR.SECURITY.authorization-regression-gates` → `specs/nonfun-req/REQ-NFR-security.functional-suitability.authorization-regression-gates.yaml`; `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` → `specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`; `ADR-DES.SECURITY.gitlab-like-organization-model` → `specs/adr/ADR-DES.SECURITY.gitlab-like-organization-model.md`; `BR-action.negative-test-mandate` → `specs/business-rules/BR-action.negative-test-mandate.yaml`; `BR-auth.role-ladder` → `specs/business-rules/BR-auth.role-ladder.yaml`.
  - Logging requirements: test helpers log request URL, expected/actual status and body on mismatch; security test failures print the audit-row assertion detail.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; tests must reach TQS ≥ bronze; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: 6.

- [x] **Task 8: Harden the authorization regression gate (fail-closed) and cover missing Go modules**
  - Deliverable: the security integration gate fails closed when Go or the test stack is unavailable (currently `tests/gates/test_security_integration.sh:36-39` exits 0 when Go is missing); `verify-acceptance.sh` Go test loop includes `commenting-service` and `apps/vedo-cli`; Makefile/CI/acceptance run the strict suite and fail on any regression.
  - Files: `tests/gates/test_security_integration.sh` (replace skip/exit 0 with non-zero error), `Makefile`, `tools/scripts/verify-acceptance.sh` (add `commenting-service` and `apps/vedo-cli` to Go loop), `deploy/ci/gitlab-ci.yml`.
  - Spec anchors: `ADR-DES.SECURITY.authorization-policy-gates-strategy` → `specs/adr/ADR-DES.SECURITY.authorization-policy-gates-strategy.md`; `REQ-NFR.SECURITY.authorization-regression-gates` → `specs/nonfun-req/REQ-NFR-security.functional-suitability.authorization-regression-gates.yaml`; `GATE-SECURITY` → `specs/qa/gates.yaml`.
  - Logging requirements: gate prints the stack readiness probe, tool availability, test binary exit code, and failing test names; missing tooling/health failure exits non-zero with a clear reason (fail closed).
  - Depends on: 7.

**Phase 2 DoD:** Security integration suite is fully green with strict 403 assertions for TC-001/003/011/012 plus audit rows; role-matrix BOLA/BFLA tests for Owner/Maintainer/Developer/Reporter/Guest pass; `make test-gates-security` (or equivalent wired target) fails closed when tooling/stack is missing. Verifies `REQ-NFR.SECURITY.bola-bfla-negative-tests` and `REQ-NFR.SECURITY.authorization-regression-gates` acceptance criteria.

### Phase 3: Destructive-Action Safety

- [x] **Task 9: Update the design contract for confirmation dialogs (contract first)**
  - Deliverable: contract-first order is executable: update `design/component-states.md` and `design/gui-tree.yaml` first, implement/extend the Vue SFC (ConfirmDialog or Dialog with states/props/testids), then regenerate `design/manifest.json` from SFC via `pnpm --dir apps/services/frontend manifest:generate` and validate via `pnpm --dir apps/services/frontend design:validate` (never hand-edit generated manifest).
  - Files: `design/component-states.md`, `design/gui-tree.yaml`, `design/tokens.json` (only if new tokens are needed), `apps/services/frontend/src/components/ui-kit/ConfirmDialog.vue` (new or extended `Dialog.vue`); commands: `pnpm --dir apps/services/frontend manifest:generate`, `pnpm --dir apps/services/frontend design:validate`.
  - Spec anchors: `ADR-DES.UI.dangerous-actions-recovery-strategy` → `specs/adr/ADR-DES.UI.dangerous-actions-recovery-strategy.md`; `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-FR-ui.experience.dangerous-actions-recovery` → `specs/fun-req/REQ-FR-ui.experience.dangerous-actions-recovery.yaml`; `ADR-DES.SECURITY.destructive-command-guardrails` → `specs/adr/ADR-DES.SECURITY.destructive-command-guardrails.md`.
  - Logging requirements: manifest generator/validator output logged; validation failure fails the task.
  - Testing note: contract must be updated before component/page code per ADR-DES.UI.design-system-contract.
  - Depends on: none.

- [x] **Task 10: Add UI confirmations for destructive actions**
  - Deliverable: every existing destructive UI action requires confirmation (typed confirmation where irreversible): MR merge (typed confirm), deployment delete, saved query delete, tag delete, branch delete (typed confirm when `force=true`); flow is preview → confirm → execute with safe cancel, focus trap, and accessible labels. Force-push has no UI/API path today — document it as N/A in the task notes; do not add new group/project delete UI unless a UI action already exists.
  - Files: `apps/services/frontend/src/components/ui-kit/ConfirmDialog.vue` (new or extended `Dialog.vue`), `components/organisms/MergeRequestSidebar.vue`, `pages/MergeRequestDetailPage.vue`, `pages/DeploymentsPage.vue`/`Deployments.vue`, `pages/SPARQLPage.vue`/`SavedQueryLibrary.vue`, `components/organisms/TagList.vue`, `BranchList.vue`, `api/versioning.ts` (force flag if needed), frontend unit tests in `apps/services/frontend/src/__tests__/`, Playwright flows.
  - Spec anchors: `ADR-DES.UI.dangerous-actions-recovery-strategy` → `specs/adr/ADR-DES.UI.dangerous-actions-recovery-strategy.md`; `REQ-FR-ui.experience.dangerous-actions-recovery` → `specs/fun-req/REQ-FR-ui.experience.dangerous-actions-recovery.yaml`; `US-a11y.account.close-confirm` → `specs/user-stories/US-a11y.account.close-confirm.feature`; `US-abox.individuals.bulk-delete` → `specs/user-stories/US-abox.individuals.bulk-delete.feature`; `US-editor.classes.delete` → `specs/user-stories/US-editor.classes.delete.feature`; `US-git.branches.create-merge` → `specs/user-stories/US-git.branches.create-merge.feature`; `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md`.
  - Logging requirements: frontend logs confirmation outcome (action, entity id, cancelled/confirmed) via existing UI event logger at DEBUG/INFO; failed destructive request logs mapped error code, never raw server text.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; add component tests for cancel, confirm, typed mismatch disabled state.
  - Depends on: 9.

- [x] **Task 11: Add API guardrails for destructive and merge operations**
  - Deliverable: critical deletes and MR merge require `Idempotency-Key`; MR merge enforces server-side preconditions using existing schema fields (`approvals >= merge_requests.required_approvals` from `merge_request_approvals`, `checks_status == "passed"`); protected-target merge succeeds only through the MR merge path, while direct branch merge still rejects protected targets; permission/missing errors return correct 403/404; destructive/merge operations write audit records; OpenAPI updated with contract-first tests.
  - Files: `apps/services/api-gateway/routes.go`, `middleware/idempotency.go`, `apps/services/versioning-service/src/handlers/merge_request_handler.rs`, `src/repositories/branch_repo.rs` (protected-target override only for MR merge), `src/models/merge_request.rs`, `src/repositories/merge_request_repo.rs`, `migrations/006_merge_request_workflow.sql` (reference fields), `apps/services/api-gateway/docs/openapi.json`, Go/Rust tests, `specs/contracts/rest/vedo-api.openapi.yaml` if the canonical contract covers these endpoints.
  - Subtasks sequence: (1) read handlers and middleware to derive expectations; (2) update contract/OpenAPI; (3) implement idempotency/precondition/audit/protected-merge changes; (4) add negative integration tests with real HTTP requests (insufficient approvals, failed checks, protected direct merge vs MR merge, missing idempotency key) and OpenAPI contract-first tests (`TestOpenAPI*`).
  - Spec anchors: `BR-action.merge-request-workflow` → `specs/business-rules/BR-action.merge-request-workflow.yaml`; `BR-integrity.branch-protection` → `specs/business-rules/BR-integrity.branch-protection.yaml`; `BR-integrity.write-path-invariant` → `specs/business-rules/BR-integrity.write-path-invariant.yaml`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.PROCESS.merge-request-strategy` → `specs/adr/ADR-DES.PROCESS.merge-request-strategy.md`; `REQ-FR-ui.experience.merge-request-checks` → `specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml`; `ADR-DES.SECURITY.destructive-command-guardrails` → `specs/adr/ADR-DES.SECURITY.destructive-command-guardrails.md`.
  - Logging requirements: audit log entry for each destructive/merge attempt (user, project, object, decision, idempotency key outcome, trace_id); DEBUG for precondition checks; errors use domain-prefixed error codes.
  - Testing note: negative tests dispatch real HTTP; Go/Rust BDD naming `[Condition]_[Action]_[ExpectedResult]`; contract-first: update OpenAPI and run `TestOpenAPI*` immediately after alignment.
  - Depends on: 6.

**Phase 3 DoD:** Every existing destructive UI action asks for confirmation; critical API operations reject missing idempotency keys and enforce merge preconditions server-side; protected merge only via MR; audit rows exist; OpenAPI contract tests pass. Verifies `REQ-FR-ui.experience.dangerous-actions-recovery`, `BR-action.merge-request-workflow`, `BR-integrity.branch-protection`, `ADR-DES.API.write-path-invariant`.

### Phase 4: UI States & Known Issues

- [x] **Task 12: Normalize the design contract and shared UI state primitives**
  - Deliverable: contract-first order is executable: update `design/gui-tree.yaml` (`ui_kit` includes `EmptyState`, `ErrorState`, `Skeleton`, `RouteErrorBoundary`) and `design/component-states.md` first; extend the Vue SFCs with states/test hooks; regenerate `design/manifest.json` from SFC via `pnpm --dir apps/services/frontend manifest:generate`; run `pnpm --dir apps/services/frontend design:validate`; align error mapping (`describeApiError` / `useErrorPresentation`) and keep route error handling intact.
  - Files: `design/gui-tree.yaml`, `design/component-states.md`, `apps/services/frontend/src/components/ui-kit/EmptyState.vue`, `ErrorState.vue`, `Skeleton.vue`, `RouteErrorBoundary.vue`, `composables/useErrorPresentation.ts`, `utils/user-facing-error.ts`; commands: `pnpm --dir apps/services/frontend manifest:generate`, `pnpm --dir apps/services/frontend design:validate`.
  - Spec anchors: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-NFR-ui.usability.design-system-consistency` → `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`; `design/UI-ACCEPTANCE.md`; `design/component-states.md`; `design/README.md`.
  - Logging requirements: design generator/validator output logged; component error state logs mapped error code at DEBUG in dev.
  - Testing note: contract must be updated before component/page code per ADR-DES.UI.design-system-contract.
  - Depends on: 9.

- [x] **Task 13: Fix and standardize MVP/core page states**
  - Deliverable: core routed async pages implement loading skeleton → data → error + Retry (via `ErrorState` + `describeApiError`) and contextual empty state with CTA where safe: Dashboard, Groups, GroupDetail, Projects, CreateProject, CreateGroup, OntologyWorkspace, OntologyOverview, SPARQL, Metrics, Members, MergeRequests, MergeRequestDetail, Versioning, Releases, Deployments, Inbox, Issues, Comments, Search, Validation, Shacl. Concrete defects fixed: `ShaclPage` no-op Retry, `CommentsPage` missing empty/retry, `CreateProjectPage` toast-only error, `SPARQLPage` standalone error without retry, `VersioningPage` non-commit tabs empty states. Defects owned by KI-050–068 tasks are excluded.
  - Files: `apps/services/frontend/src/pages/` (core pages above) and their state-bearing components (`AttentionQueue.vue`, `RecentOntologies.vue`, `ActivityFeed.vue`, `ProjectEmptyState.vue`, `ReleaseList.vue`, `IssueList.vue`, `QueryResultView.vue`, `SavedQueryLibrary.vue`, `BranchList.vue`, `TagList.vue`, `RepositoryGraph.vue`, `MergeRequestCard.vue`, etc.).
  - Spec anchors: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `REQ-FR-ui.experience.entity-history` → `specs/fun-req/REQ-FR-ui.experience.entity-history.yaml`; `REQ-FR-ui.experience.merge-request-detail` → `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml`; `REQ-FR-ui.experience.command-palette` → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `ADR-DES.UI.degraded-mode-ux-strategy` → `specs/adr/ADR-DES.UI.degraded-mode-ux-strategy.md`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`.
  - Logging requirements: each page logs load start/finish/error via existing structured frontend logging at DEBUG; error state displays mapped `errors.*` key, raw error only in DEBUG console.
  - Depends on: 12.

- [x] **Task 14: Fix and standardize auxiliary/post-MVP page states**
  - Deliverable: remaining routed async pages implement the same transitions and fix concrete defects: AuthorProfile, AgentSandbox, AgentPolicy, Commissions, PublicOntology, Help, NotFound, Commits/RecentCommits (`RecentCommitsPage` hardcoded mock data removed, `NotFoundPage` broken `dashboard` route name fixed, orphan `/commits` routing resolved), with loading skeleton, error + Retry, and contextual empty state where applicable.
  - Files: `apps/services/frontend/src/pages/` (`AuthorProfilePage.vue`, `AgentSandboxPage.vue`, `AgentPolicyPage.vue`, `CommissionsPage.vue`, `PublicOntologyPage.vue`, `HelpPage.vue`, `NotFoundPage.vue`, `CommitsPage.vue`, `RecentCommitsPage.vue`), `components/organisms/RecentCommits.vue`, `AgentPolicyView.vue`, `CommissionsPanel.vue`, `pages/router/index.ts` (orphan route check).
  - Spec anchors: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.entity-history` → `specs/fun-req/REQ-FR-ui.experience.entity-history.yaml`; `REQ-NFR-ui.usability.design-system-consistency` → `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`; `ADR-DES.UI.degraded-mode-ux-strategy` → `specs/adr/ADR-DES.UI.degraded-mode-ux-strategy.md`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`.
  - Logging requirements: debug logs for load/error paths; remove any mock-data logging; mapped error codes only in UI.
  - Depends on: 12.

- [x] **Task 15: Add deterministic E2E coverage for UI states**
  - Deliverable: new `mvp-states.spec.ts` asserts loading skeleton → data, error + Retry → recovery, and empty state with CTA using deterministic deferred `page.route` responses (no `waitForTimeout`); `screens-rendering.spec.ts` remains render-only; skipped loading-state tests in `metrics-page.spec.ts` and `versioning-tabs.spec.ts` are unskipped/fixed; stale wired selectors (`.gp-error-state`, `.pp-error-state`, `.members-error-state`) repaired.
  - Files: `tests/e2e/specs/gui/smoke/mvp-states.spec.ts` (new) built on shared auth/fixtures, `tests/e2e/specs/gui/smoke/screens-rendering.spec.ts` (leave render-only), `tests/e2e/specs/gui/smoke/metrics-page.spec.ts`, `versioning-tabs.spec.ts`, `groups-page-wired.spec.ts`, `projects-page-wired.spec.ts`, `members-page-wired.spec.ts`, shared fixtures under `tests/e2e/`.
  - Spec anchors: `REQ-NFR-ui.usability.design-system-consistency` → `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml` (AC-8); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md`; `design/UI-ACCEPTANCE.md`.
  - Logging requirements: spec logs route mock mode (loading/error/empty/data) and assertion failures; no reliance on fixed sleeps.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; use `role="alert"`/`role="status"` assertions.
  - Depends on: 13, 14.

- [x] **Task 16: Fix functional/data UI known issues KI-050, 051, 061–064, 068**
  - Deliverable: Workspace/Overview show project name instead of UUID (KI-050); Members/Merge requests breadcrumbs include «Проекты» and project context (KI-051); entity history/blame endpoints are implemented and return data instead of 404 (KI-061) with localized error + retry; revision selector shows commit message/author/date and scrolls (KI-062); dates/statuses/types are localized consistently (KI-063); Overview counts/statuses agree with Workspace/Validation/Merge requests (KI-064); duplicate Validation CTA removed (KI-068); these KIs are closed in `specs/known-issues.md` with evidence.
  - Files: `apps/services/frontend/src/pages/OntologyWorkspace.vue`, `OntologyOverviewPage.vue`, `MembersPage.vue`, `MergeRequestsPage.vue`, `ValidationPage.vue`, `IssuesPage.vue`, `AgentSandboxPage.vue`, `components/organisms/RevisionContextSwitcher.vue`, `EntityHistoryPanel.vue`, `components/ontology/PropertyPanel.vue`, `composables/useVersionContext.ts`, `api/versioning.ts`, i18n locale files, `apps/services/api-gateway/routes.go` + handlers, `apps/services/versioning-service/src/handlers`/`repositories` (entity history/blame), `specs/known-issues.md`, unit/E2E/API tests.
  - Spec anchors: `specs/known-issues.md` (KI-050, KI-051, KI-061–KI-064, KI-068); `REQ-FR-ui.experience.entity-history` → `specs/fun-req/REQ-FR-ui.experience.entity-history.yaml`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `US-git.commits.create` → `specs/user-stories/US-git.commits.create.feature`; `US-git.commits.compare` → `specs/user-stories/US-git.commits.compare.feature`; `REQ-NFR-ui.usability.design-system-consistency` → `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`.
  - Logging requirements: entity history/blame handler logs request project/entity/trace_id at DEBUG and errors at WARN with domain code; frontend renders localized errors via `describeApiError`; E2E failures name the KI ID and selector.
  - Testing note: TS/Go BDD naming per language; read the handler source and derive expectations before writing API assertions; real HTTP negative/positive tests for history/blame; contract-first OpenAPI check if endpoints are added.
  - Depends on: 12.

- [x] **Task 17: Fix layout/accessibility UI known issues KI-052–060, 065–067**
  - Deliverable: fix contrast/layout/accessibility defects and close KIs: graph surface text contrast and toolbar/controls overflow (KI-052, KI-054, KI-058), active tab hover contrast (KI-053), nested PropertyPanel scroll (KI-055), ABox bulk toolbar wrap (KI-056), inspector accessible at 1024–1280 (KI-057), 375px workspace duplication/layout (KI-058), dialog labels programmatically linked (KI-059), duplicated history header/tabs (KI-060), sidebar navigation wrapping/active state (KI-065), class hierarchy panel layout (KI-066), hit targets ≥24px (KI-067); close KIs in `specs/known-issues.md` with evidence.
  - Files: `design/tokens.json` (if token changes; regenerate tokens via `pnpm --dir apps/services/frontend tokens:generate`), `apps/services/frontend/src/components/graph/GraphVisualization.vue`, `pages/OntologyWorkspace.vue`, `components/ontology/PropertyPanel.vue`, `AboxBulkToolbar.vue`, `CreateClassDialog.vue`, `CreatePropertyDialog.vue`, `CreateIndividualDialog.vue`, `EntityHistoryPanel.vue`, `components/layout/WorkspaceSidebar.vue`/`AppShell.vue`, `ClassTree.vue`/detail panel, `ReleaseList.vue`, `OntologyOverviewPage.vue`, unit/a11y/E2E/visual tests.
  - Spec anchors: `specs/known-issues.md` (KI-052–KI-060, KI-065–KI-067); `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.design-system-consistency` → `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`; `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md`; `design/UI-ACCEPTANCE.md`.
  - Logging requirements: component interactions/errors at DEBUG; a11y/visual test failures list the rule/selector and viewport; token contrast check output logged.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; add axe/keyboard/hit-target assertions; TQS ≥ bronze.
  - Depends on: 12.

**Phase 4 DoD:** Every routed async page passes loading → data → error+Retry and empty state; deterministic state E2E specs pass; previously skipped loading tests are active; functional UI KIs KI-050, 051, 061–064, 068 and layout/a11y KIs KI-052–060, 065–067 are closed with tests/evidence. Verifies `REQ-FR-ui.experience.gui-implementation` state criteria, `REQ-NFR-ui.usability.design-system-consistency` AC-8, `REQ-NFR-ui.usability.accessibility`, `REQ-FR-ui.experience.entity-history`, and `design/UI-ACCEPTANCE.md` loading/empty/error/focus/contrast checks.

### Phase 5: Known Issues Closure

- [x] **Task 18: KI-007 — Reconcile the use-case registry and US→UC traceability coverage**
  - Deliverable: `specs/use-cases/README.md` reflects the real corpus (76 UC files, VEDO Core, actual domains/subdomains, matrix reference and commands); a project-local validator enforces every US has at least one UC edge (or documented waiver) and every UC has an incoming US source; traceability regenerated; KI-007 closed.
  - Files: `specs/use-cases/README.md`, `tools/sdd-migration/check_traceability.py` (add US↔UC coverage check with baseline/waivers — do NOT modify template-managed `scripts/ci/validate_traceability.py`, which is hashed in `.sdd-template.lock.json`), `tools/scripts/specs-validate.sh` (wire `check_traceability.py`), `specs/traceability.yaml` (regenerate via `tools/sdd-migration/build_traceability.py`), `specs/known-issues.md`, `specs/manifest.json` and `specs/index/` (regenerate per AGENTS.md).
  - Subtasks sequence: (1) replace template project name and reconcile domain table; (2) add matrix section with build/validate commands; (3) add coverage check and baseline waiver list; (4) run `tools/scripts/specs-validate.sh --fast`, `validate_traceability.py`, `check_traceability.py`, and manifest/index checks; (5) close KI-007.
  - Spec anchors: `specs/known-issues.md` (KI-007); `specs/use-cases/_contract.yaml`; `specs/use-cases/README.md`; `specs/traceability.yaml`; `specs/AGENTS.md` (requirements registry protocol).
  - Logging requirements: validator prints missing US→UC/UC→US entries and waiver list; non-zero exit on gaps.
  - Depends on: none.

- [x] **Task 19: KI-048 — Deduplicate comments between `project.id` and `ontology_id`**
  - Deliverable: one logical thread exists once under canonical ontology ID; after clean seed `GET /api/v1/comments/count` returns 11 (not 22); querying by project ID or ontology ID returns the same set once; new comments use canonical ontology ID; existing duplicate dev rows are cleaned by an idempotent migration/cleanup step.
  - Files: `deploy/seeds/dev/seed.mjs` (`seedComments`, `verifyComments`), `deploy/seeds/dev/seed-data.mjs`, `apps/services/commenting-service/store.go`, `handlers.go`, migration/cleanup (new migration or `ensure-dbs.sh` step), `apps/services/api-gateway/routes.go` + new/updated comment handlers using `ProjectOntologyResolver` pattern from `validation_handler.go`, `apps/services/frontend/src/pages/CommentsPage.vue`, `apps/services/frontend/src/api/comments.ts`, `apps/services/api-gateway/handlers/dashboard_handler.go`, `specs/contracts/rest/vedo-api.openapi.yaml`, tests (Go commenting-service, seed verification, Playwright comment flow).
  - Spec anchors: `specs/known-issues.md` (KI-048); `US-team.comments.feed` → `specs/user-stories/US-team.comments.feed.feature`; `US-team.comments.visibility` → `specs/user-stories/US-team.comments.visibility.feature`; `UC-team.comments.view-project-comment-feed` → `specs/use-cases/UC-team.comments.view-project-comment-feed.puml`; `UC-team.comments.enforce-comment-visibility-by-access` → `specs/use-cases/UC-team.comments.enforce-comment-visibility-by-access.puml`; `specs/contracts/rest/vedo-api.openapi.yaml`.
  - Logging requirements: gateway resolver logs project ID → ontology ID mapping at DEBUG; comment create/list logs canonical entity ID at DEBUG; cleanup step logs rows removed and counts.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; read handler source before writing query/route assertions; update E2E tests in the same task (frontend API-layer change rule); contract-first: update OpenAPI and run contract tests (`TestOpenAPI*` / schema boundary spec) immediately after alignment.
  - Depends on: 1.

- [x] **Task 20: KI-044 (part 1) — Persist social-service state in PostgreSQL**
  - Deliverable: social-service uses `SOCIAL_DATABASE_URL` and `migrations/001_initial_schema.sql` (+ new tables as needed) instead of in-memory maps; stars, issues, profiles, sponsorship, commissions survive restarts; static seed data inserted idempotently; DB creation and `ensure-dbs.sh` updated for test+dev.
  - Files: `deploy/postgres/init/03-create-service-dbs.sql`, `deploy/seeds/dev/ensure-dbs.sh` (restart social-service when tables are missing), `deploy/docker-compose.yml` (`SOCIAL_DATABASE_URL`), `deploy/docker-compose.test.yml` if needed, `apps/services/social-service/store.go`, `main.go`, `migrations/`, tests; `deploy/seeds/dev/README.md`.
  - Spec anchors: `specs/known-issues.md` (KI-044); `UC-social.stars.mark-ontology` → `specs/use-cases/UC-social.stars.mark-ontology.puml`; `UC-social.issues.create-issue` → `specs/use-cases/UC-social.issues.create-issue.puml`; `ADR-DES.DATA.storage-stack-strategy` → `specs/adr/ADR-DES.DATA.storage-stack-strategy.md`.
  - Logging requirements: startup logs DB connection target (host/db, no secrets), migration result; store operations log at DEBUG; persistence errors at ERROR with operation and entity id.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: none.

- [x] **Task 21: KI-049 — Align author-profile links with real project IDs**
  - Deliverable: `social-service` no longer hardcodes `demo-product`/`demo-process`/fake project IDs; author ontology links are persisted via `migrations/002_author_ontologies.sql` and populated by `seed.mjs` with actual `VEDO Demos` project/ontology UUIDs for alice/bob/user-123; `AuthorProfilePage` renders real links; `publish-browse-ui/src/data/demos.ts` remains a documented static landing showcase (not dynamic project IDs); `handlers_test.go` no longer asserts `demo-product`; KI-049 closed.
  - Files: `apps/services/social-service/store.go`, `main.go`, `handlers_test.go`, `migrations/002_author_ontologies.sql`, `deploy/seeds/dev/seed.mjs`, `apps/services/frontend/src/pages/AuthorProfilePage.vue`, `apps/services/frontend/src/api/social.ts`, `apps/services/publish-browse-ui/src/data/demos.ts` (document static decision), `specs/contracts/rest/vedo-api.openapi.yaml`, tests.
  - Spec anchors: `specs/known-issues.md` (KI-049); `US-social.profiles.view-author-profile` → `specs/user-stories/US-social.profiles.view-author-profile.feature`; `UC-social.profiles.view-author-profile` → `specs/use-cases/UC-social.profiles.view-author-profile.puml`; `UC-social.commissions.earn-commission` → `specs/use-cases/UC-social.commissions.earn-commission.puml`; `specs/contracts/rest/vedo-api.openapi.yaml`.
  - Logging requirements: seed logs each author link registration (handle, project id, ontology id, result); social-service logs link resolution at DEBUG; failures include the identifier.
  - Testing note: update frontend E2E tests in the same task; Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; contract-first: update OpenAPI and run contract tests (`TestOpenAPI*` / schema boundary spec) immediately after alignment.
  - Depends on: 20.

- [x] **Task 22: KI-044 (part 2) — Persist api-gateway dev stores**
  - Deliverable: query library (`vedo_queries`, reusing `001_query_library.sql`) and gateway-owned stores (inbox, validation history, agent sandboxes/policies/audits, refinement history, MCP audit access logs) persist in PostgreSQL (new `vedo_gateway` DB for gateway-owned state); `dev_seed.go` idempotent; agent store ownership resolved without duplicate schema (persist gateway store in `vedo_gateway` and note versioning-service migration 005 tables remain for future service-ownership consolidation) — no cross-service DB access.
  - Files: `apps/services/api-gateway/main.go`, `routes.go`, `handlers/inbox_handler.go`, `dev_seed.go`, `validation_handler.go`, `query_library_handler.go`, `agent_handler.go`, `refinement_handler.go`, `mcp_audit_handler.go` (`accessLogs`), `apps/services/api-gateway/migrations/` (new SQL), `deploy/postgres/init/03-create-service-dbs.sql` (`vedo_gateway`), `deploy/docker-compose.yml` (`GATEWAY_DATABASE_URL`), `ensure-dbs.sh`, tests.
  - Spec anchors: `specs/known-issues.md` (KI-044); `UC-browse.search.save-sparql-query` → `specs/use-cases/UC-browse.search.save-sparql-query.puml`; `UC-agent.sandbox.create-draft` → `specs/use-cases/UC-agent.sandbox.create-draft.puml`; `ADR-DES.DATA.storage-stack-strategy` → `specs/adr/ADR-DES.DATA.storage-stack-strategy.md`.
  - Logging requirements: each store logs DB connect/migrate outcome and idempotent seed counts; writes log entity IDs at DEBUG; load failures at ERROR.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: 20.

- [x] **Task 23: KI-044 (part 3) — Persist mcp-server audit and publisher-service metadata**
  - Deliverable: mcp-server audit records persist in a dedicated `vedo_mcp` PostgreSQL database with migration owned by mcp-server (not support-service DB; support-service has no binary and is not in compose; document ADR-DES.DATA.mcp-audit-strategy drift); publisher-service snapshots, releases, and deployments metadata persist in `vedo_publisher` PostgreSQL using workspace `sqlx` 0.7 (payload object storage remains M11/KI-001); compose env + DB creation + migrations + tests.
  - Files: `apps/services/mcp-server/audit.go`, `main.go`, `go.mod`, `apps/services/mcp-server/migrations/001_mcp_audit.sql`, `apps/services/publisher-service/src/storage.rs`, `lib.rs`/`main.rs`, `Cargo.toml` (`sqlx`), `apps/services/publisher-service/migrations/001_publisher_store.sql`, `deploy/postgres/init/03-create-service-dbs.sql` (`vedo_mcp`, `vedo_publisher`), `deploy/docker-compose.yml` (`MCP_DATABASE_URL`, `PUBLISHER_DATABASE_URL`), `ensure-dbs.sh`, tests.
  - Spec anchors: `specs/known-issues.md` (KI-044); `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `ADR-DES.DATA.storage-stack-strategy` → `specs/adr/ADR-DES.DATA.storage-stack-strategy.md`; `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`; `UC-io.publish.publish-ontology-snapshot` → `specs/use-cases/UC-io.publish.publish-ontology-snapshot.puml`; `UC-query.mcp.query-graph` → `specs/use-cases/UC-query.mcp.query-graph.puml`.
  - Logging requirements: audit store logs DB connection init and write failures with trace_id; publisher logs persistence load/save at INFO/DEBUG; migration errors explicit at ERROR.
  - Testing note: Rust tests follow `[Condition]_[Action]_[ExpectedResult]`; Go BDD naming likewise; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: 20.

- [x] **Task 24: KI-044 (part 4) — Add restart-persistence regression coverage and update dev seed docs**
  - Deliverable: automated test creates data through APIs for social, publisher, api-gateway stores, and MCP audit, restarts/recreates the relevant containers, and asserts data/counters are intact; `ensure-dbs.sh` covers all DBs (`vedo_social`, `vedo_queries`, `vedo_gateway`, `vedo_mcp`, `vedo_publisher`, `vedo_support`); `deploy/seeds/dev/README.md` documents persistence instead of in-memory loss; KI-044 closed.
  - Files: `tests/integration/` or `tests/e2e/specs/m7/persistence.spec.ts`, `deploy/seeds/dev/ensure-dbs.sh`, `deploy/seeds/dev/README.md`, `specs/known-issues.md`.
  - Spec anchors: `specs/known-issues.md` (KI-044); `ADR-DES.DATA.storage-stack-strategy` → `specs/adr/ADR-DES.DATA.storage-stack-strategy.md`; `REQ-NFR-data.reliability.backup-retention` → `specs/nonfun-req/REQ-NFR-data.reliability.backup-retention.yaml` (persistent state prerequisite); `US-social.profiles.view-author-profile` → `specs/user-stories/US-social.profiles.view-author-profile.feature`.
  - Logging requirements: test logs each create/restart/verify phase with service name and entity id; on mismatch logs before/after snapshots.
  - Testing note: read service startup/connection source before writing restart assertions; tests must be deterministic and isolated; Go/TS BDD naming per language (`[Condition]_[Action]_[ExpectedResult]` / `'should <expected> when <condition>'`).
  - Depends on: 20, 22, 23.

**Phase 5 DoD:** `specs-validate.sh --fast` enforces US↔UC coverage via project-local checker; comment seed count is 11 and both project/ontology queries return one logical set; author profiles link real project IDs and landing demos stay static; publisher, social, api-gateway, and mcp-server data survive restarts; KI-007/044/048/049 closed. Verifies `US-team.comments.feed`, `US-team.comments.visibility`, `US-social.profiles.view-author-profile`, `ADR-DES.DATA.mcp-audit-strategy`, and `specs/known-issues.md` entries.

### Phase 6: Operator Runbook

- [x] **Task 25: Implement `vedo-cli diagnose` and backup/restore commands**
  - Deliverable: `vedo-cli` has a real main entrypoint (`cmd/vedo-cli/main.go`, module `vedo-core/src/cli`) and working commands through existing `ExecuteCommand`/guardrail framework: `diagnose trace --id <trace_id>` (Tempo→Loki→Prometheus correlation, structured output, non-zero on failure), `diagnose compose`, `backup create --full --name <name>`, `backup verify --id <backup_id>`, `backup schedule`, `restore --id <backup_id>` (PostgreSQL `pg_dump -Fc`/restore, Neo4j dump/restore, MinIO snapshot, ordered restore, post-restore checks, audit log); add command constants/dispatch in `types.go`/`command.go`; CLI/shell tests.
  - Files: `apps/vedo-cli/types.go`, `command.go`, new `cmd/vedo-cli/main.go`, diagnostics/backup packages, `tools/scripts/backup.sh`, `tools/scripts/restore.sh` (or CLI subcommands), `Makefile` targets, CLI/shell tests; reuse `internal/auth`/`guardrails`/`pam`.
  - Spec anchors: `REQ-FR-infra.platform.vedo-cli-specification` → `specs/fun-req/REQ-FR-infra.platform.vedo-cli-specification.yaml`; `REQ-FR-infra.platform.runbook-procedures` → `specs/fun-req/REQ-FR-infra.platform.runbook-procedures.yaml`; `ADR-DES.INFRA.vedo-cli-diagnostics-entrypoint` → `specs/adr/ADR-DES.INFRA.vedo-cli-diagnostics-entrypoint.md`; `ADR-DES.INFRA.vedo-cli-admin-boundary` → `specs/adr/ADR-DES.INFRA.vedo-cli-admin-boundary.md`; `UC-diagnostics.trace.diagnose-incident-by-trace-id` → `specs/use-cases/UC-diagnostics.trace.diagnose-incident-by-trace-id.puml`; `US-diagnostics.trace.diagnose` → `specs/user-stories/US-diagnostics.trace.diagnose.feature`; `UC-admin.backup.manage-backup-and-restore-via-cli` → `specs/use-cases/UC-admin.backup.manage-backup-and-restore-via-cli.puml`; `US-admin.backup.daily` → `specs/user-stories/US-admin.backup.daily.feature`; `REQ-NFR-data.reliability.backup-retention` → `specs/nonfun-req/REQ-NFR-data.reliability.backup-retention.yaml`; `REQ-NFR-data.maintainability.backup-format` → `specs/nonfun-req/REQ-NFR-data.maintainability.backup-format.yaml`; `ADR-DES.INFRA.backup-policy-strategy` → `specs/adr/ADR-DES.INFRA.backup-policy-strategy.md`.
  - Logging requirements: CLI logs command, target, duration, exit reason; no secrets in output; trace diagnosis prints trace_id, matched spans/logs count, and failing services; backup/restore logs each step and verification result.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; shell tests assert exit codes and output structure; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - Depends on: none.

- [x] **Task 26: Author the Antora operator runbook and fix stale docs references**
  - Deliverable: mandatory `docs/runbooks/operator-runbook.md` (offline `.md` per requirement) plus Antora admin-guide page linked from nav and deployment docs, covering startup order (infra first, dependency order, `make docker-up ENV=dev`, `seed-dev`), health checks (`make docker-status`, `/health`, `compose-smoke.sh`), backup/restore commands matching Task 25, incident diagnosis by `trace_id` and `vedo-cli diagnose`, escalation/ownership/backup role/review cadence/drill evidence; include P0 example `docs/runbooks/p0-neo4j-connectivity-loss.md` and link DDoS runbook SEC-004; fix stale `src/` paths, port tables, observability paths, and docs compose volume paths; Antora site builds.
  - Files: `docs/runbooks/operator-runbook.md` (mandatory), `docs/runbooks/p0-neo4j-connectivity-loss.md`, `docs/antora/admin-guide/modules/ROOT/pages/runbook.adoc`, `docs/antora/admin-guide/modules/ROOT/nav.adoc`, `docs/antora/admin-guide/modules/ROOT/pages/deployment.adoc`, `observability.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/getting-started.adoc`, `deployment.adoc`, `deploy/README.md`, `deploy/docker-compose.docs.yaml`.
  - Spec anchors: `REQ-NFR-infra.usability.runbook-usability` → `specs/nonfun-req/REQ-NFR-infra.usability.runbook-usability.yaml`; `REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence` → `specs/nonfun-req/REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence.yaml`; `REQ-FR-infra.platform.runbook-procedures` → `specs/fun-req/REQ-FR-infra.platform.runbook-procedures.yaml`; `ADR-DES.OPS.support-sla-and-escalation-strategy` → `specs/adr/ADR-DES.OPS.support-sla-and-escalation-strategy.md`; `ADR-IMPL.STACK.antora-docs-adoption` → `specs/adr/ADR-IMPL.STACK.antora-docs-adoption.md`; `REQ-NFR-doc.maintainability.documentation-training` → `specs/nonfun-req/REQ-NFR-doc.maintainability.documentation-training.yaml`.
  - Logging requirements: docs build/lint output logged; broken link or build failure fails the task.
  - Depends on: 25.

**Phase 6 DoD:** `vedo-cli diagnose compose|trace --id` and `backup create|verify|schedule`/`restore --id` work with structured output and non-zero exit on failure; mandatory offline `.md` runbook and Antora admin guide build; drill scenario/ownership evidence present. Verifies `REQ-FR-infra.platform.runbook-procedures`, `REQ-FR-infra.platform.vedo-cli-specification`, `REQ-NFR-infra.usability.runbook-usability`, `REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence`.

### Phase 7: Traceability & Closure

- [x] **Task 27: Update traceability, regenerate specs artifacts, and close M7 known issues**
  - Deliverable: `specs/traceability.yaml` regenerated with `tools/sdd-migration/build_traceability.py` (extend the project-local generator if needed so new test suites/`// Validates:` annotations produce `vdo:TestSuite`/`vdo:validates` edges); new coverage check passes; stale triples for renamed/removed test files removed; KIs 007/044/048/049/050–068 marked closed in `specs/known-issues.md` with evidence; manifest/index regenerated; all validators pass.
  - Files: `specs/traceability.yaml` (generated), `tools/sdd-migration/build_traceability.py` (if extending for test entries), `tools/sdd-migration/check_traceability.py`, `specs/known-issues.md`, `specs/manifest.json`, `specs/index/`, new/updated test files (annotations), `AGENTS.md` only if repository structure changed significantly (e.g. new `vedo-cli` main entrypoint).
  - Steps: regenerate traceability via `python tools/sdd-migration/build_traceability.py`; add/verify test-suite/validates entries; run `python tools/sdd-migration/check_traceability.py`, `python scripts/ci/build_manifest.py`, `python scripts/ci/build_index.py`, `python scripts/ci/validate_yaml.py`, `python scripts/ci/validate_markdown.py`, `python scripts/ci/validate_traceability.py`, `tools/scripts/specs-validate.sh --fast`; commit specs submodule changes separately (AGENTS.md submodule rule).
  - Spec anchors: `specs/traceability.yaml`; `specs/known-issues.md` (KI-007/044/048/049 and KI-050–068); `specs/manifest.json`; `specs/index/`; `.ai-factory/RULES.md` Traceability §1; `specs/AGENTS.md`.
  - Logging requirements: each validator prints counts and failing IDs; non-zero exit on any violation.
  - Depends on: 1–26.

**Phase 7 DoD:** All specs validators pass; traceability contains every new test suite and validation edge and was generated by the project generator; KI-007/044/048/049 and KI-050–068 are closed; milestone closure is ready for `$aif-verify` / `$aif-roadmap check`. Verifies `specs/traceability.yaml` integrity and the known-issues registry.

## Acceptance Criteria
- [x] `make seed-test` seeds 5 `VEDO Demos` projects idempotently from test compose/CI/acceptance; deterministic LLM/extractor test mode works without `LLM_API_KEY`; `make test-e2e-mvp-smoke` passes against the isolated test stack (including MR create/merge) and is part of `bash tests/e2e/scripts/run-ci.sh` and `verify-acceptance.sh`.
- [x] All relevant unit/integration/E2E tests pass: `go test ./...` (api-gateway, auth-service, commenting-service, mcp-server, vedo-cli), `cargo test` (versioning-service, publisher-service), `pytest` (metrics-service), `pnpm test` (frontend), `go test -tags=integration ./...` in `tests/security/authorization` against the test stack, Playwright API/GUI/M7 configs.
- [x] Security integration suite is fully green with strict 403 assertions for TC-001/003/011/012 plus audit rows; security gate fails closed when tooling/stack is unavailable; `verify-acceptance.sh` covers `commenting-service` and `apps/vedo-cli`.
- [x] TQS ≥ bronze (6.0) for new/modified test suites; no B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`); BDD naming used per language.
- [x] Traceability annotations present (`// Validates: REQ-...`); `specs/traceability.yaml` regenerated via `tools/sdd-migration/build_traceability.py`; `specs` validators PASS.
- [x] Every existing destructive UI action requires confirmation (typed where irreversible); API idempotency and merge preconditions enforced server-side; protected merge only via MR.
- [x] Every routed async page implements loading skeleton, error + Retry, and contextual empty state with deterministic E2E coverage; `pnpm --dir apps/services/frontend design:validate` passes.
- [x] Open UI known issues KI-050–KI-068 are closed with tests/evidence (including entity history/blame endpoints); KI-007/044/048/049 closed; dev state persists across restarts for publisher/social/api-gateway/mcp-server.
- [x] Operator runbook built in Antora with mandatory offline `.md`; `vedo-cli diagnose trace --id`, `backup create|verify|schedule`, and `restore --id` verified.
- [x] `tests/test_milestone_docker_gate.sh` passes; docs checkpoint completed via `$aif-docs` (runbook + deployment/testing/config updates as needed).

---

# Remaining M7 Closure Plan

Branch: feature/m7-mvp-acceptance-security-demo-readiness
Created: 2026-12-26

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes
- Roadmap: M7: MVP Acceptance, Security & Demo Readiness

## Roadmap Linkage
Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: close the remaining M7 known issues so M7 can be marked complete and the MVP showcase chain can be accepted.

## Research Context
Source: `.ai-factory/ROADMAP.md` roadmap check (2026-12-26); `.ai-factory/RESEARCH.md` (Active Summary)

Goal:
- Close the remaining M7 UI/API known issues without reopening completed M7 work.

Constraints:
- Write-path invariant: entity writes go through branch → commit; draft storage is a coordination record, not an ontology write.
- Legacy `/api/v1/ontologies/*` stays guarded with deprecation headers until M10/M11.
- MCP remains read-only plus create-only proposals; no direct writes or auto-merge.
- Spec anchors in tasks use the exact `specs/...` paths; tests follow BDD naming and TQS ≥ bronze.

Decisions:
- Draft state persists in api-gateway `vedo_gateway` (service-owned), not in ontology-service or Neo4j.
- SPARQL/CYPHER requests must carry `ontologyId`; gateway enforces object access and ontology-service scopes reads to that ontology.
- UI additions follow contract-first: update `design/gui-tree.yaml` and `design/component-states.md`, regenerate `design/manifest.json`, then implement.

Open questions:
- None — KI-088/KI-093 code fixes are present in `7cf10286`; this plan reconciles their registry status after regression evidence.

## Commit Plan (Remaining M7 Closure)
- **Commit 10** (after tasks 28-29a): "chore(design): define remaining M7 UI contracts and shared test fixtures"
- **Commit 11** (after tasks 30-32): "fix(m7): close gateway and ontology API gaps (KI-071, KI-075, KI-077)"
- **Commit 12** (after tasks 33-35): "feat(workspace): complete entity editing, hierarchy persistence and annotations (KI-069, KI-072, KI-073, KI-098)"
- **Commit 13** (after tasks 36-38): "fix(ui): close demo, group, member and localization issues (KI-077, KI-082, KI-083, KI-094, KI-095)"
- **Commit 14** (after tasks 39-40): "fix(ui): surface presented errors and clean deployments page (KI-070, KI-089)"
- **Commit 15** (after tasks 41-42): "chore(m7): close remaining known issues, sync specs and mark M7 complete"

## Tasks (Remaining M7 Closure)

### Phase 0: Shared Infrastructure, Contracts & Test Fixtures

- [ ] **Task 28: Clarify remaining M7 specifications and update the design contract**
  - Deliverable: contract-first design updates for every remaining UI change: error presentation surface (global error center/toast), inline edit/delete actions in PropertyPanel/Workspace, class move outcome feedback, add-member form and full role labels, annotation dialog entry point, single Deployments filter and readable metadata, and group/demo navigation states. `design/component-states.md` and `design/gui-tree.yaml` are updated before component code; `design/manifest.json` is regenerated from SFCs (never hand-edited) and validated.
  - Files: `design/component-states.md`, `design/gui-tree.yaml`, `design/manifest.json` (generated), `design/tokens.json` only if new tokens are needed; commands: `pnpm --dir apps/services/frontend manifest:generate`, `pnpm --dir apps/services/frontend design:validate`.
  - Spec anchors: `specs/known-issues.md` sections `KI-069`…`KI-098`; `specs/adr/ADR-DES.UI.design-system-contract.md`; `specs/adr/ADR-DES.UI.error-feedback-strategy.md`; `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`; `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Logging requirements: manifest generator and validator output logged; validation failure fails the task.
  - Testing note: contract must be updated before UI code per `ADR-DES.UI.design-system-contract`.
  - DoD: `pnpm --dir apps/services/frontend manifest:generate` and `pnpm --dir apps/services/frontend design:validate` exit 0; every remaining UI task references a state/prop/test-id defined in the updated contract.
  - Depends on: none.

- [ ] **Task 29: Add shared test fixtures for remaining M7 scenarios**
  - Deliverable: reusable real-stack and unit fixtures for: two ontologies with distinct entities for SPARQL isolation, demo-group projects, group/member CRUD, workspace entity create/edit/delete flows, and error-path interception. Reuse existing auth fixtures; no product code.
  - Files: `tests/e2e/fixtures/` (new/extended helpers), `tests/e2e/pages/` (stable selectors), `apps/services/frontend/src/__tests__/helpers/` if needed; `tests/e2e/specs/m7/` fixtures only.
  - Spec anchors: `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`; `specs/qa/TC-platform.mvp.demo-chain.feature`; `specs/user-stories/US-browse.search.execute-sparql-query.feature`; `specs/user-stories/US-projects.lifecycle.fork.feature`.
  - Logging requirements: fixture setup/cleanup logs entity ids and endpoint URLs at INFO; failures log method/URL/status/body.
  - Testing note: TypeScript BDD naming `'should <expected> when <condition>'`; anti-patterns per `.ai-factory/rules/test-quality.md`.
  - DoD: at least one existing smoke spec imports the new helper; fixtures are deterministic and leave no cross-test state; `pnpm --dir tests/e2e exec tsc --noEmit` (or the repo's E2E typecheck) passes.
  - Depends on: none.

- [ ] **Task 29a: Align OpenAPI contracts for M7 endpoints**
  - Deliverable: contract-first OpenAPI updates for `PUT /ontologies/{id}/draft`, `POST /sparql` / `POST /cypher` (`ontologyId` required), `GET /groups/{id}/projects`, and `GET /dashboard` (`demoProjects` typed shape). Both embedded and canonical specs stay in sync; `TestOpenAPI*` and the drift check pass before endpoint implementation.
  - Files: `apps/services/api-gateway/docs/openapi.json`, `specs/contracts/rest/vedo-api.openapi.yaml`, `specs/contracts/INDEX.yaml` (only if operations/version change), `apps/services/api-gateway/openapi_contract_test.go`, `tools/scripts/check-openapi-drift.sh`.
  - Spec anchors: `specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`; `specs/adr/ADR-DES.API.graphql-sparql-split-strategy.md`; `specs/adr/ADR-DES.API.organization-rest-endpoints.md`; `specs/contracts/INDEX.yaml`.
  - Logging requirements: contract test failures print operation id, expected/actual schema, and drift file; drift script prints compared paths.
  - Testing note: run `go test ./...` in `apps/services/api-gateway` (at least `TestOpenAPI*`) and `bash tools/scripts/check-openapi-drift.sh`; update schema fixtures in the same change.
  - DoD: both OpenAPI files validate, drift check exits 0, and every changed route has request/response schema coverage; no runtime code changes.
  - Depends on: 28.

**Phase 0 DoD:** `design:validate` passes with the new UI states; shared fixtures compile and are used by the M7 test suite; OpenAPI embedded/canonical specs match and `TestOpenAPI*` + drift check pass; no product behavior changed. Verifies `specs/adr/ADR-DES.UI.design-system-contract.md`, `specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`, `specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`, `specs/adr/ADR-DES.API.graphql-sparql-split-strategy.md`, and `specs/contracts/INDEX.yaml`. After these criteria pass, commit the phase changes with message `chore(design): define remaining M7 UI contracts and shared test fixtures`.

### Phase 1: Gateway & Ontology API Correctness (KI-071, KI-075, KI-077 backend)

- [ ] **Task 30: KI-071 — persist draft saves in `vedo_gateway` and surface failures**
  - Deliverable: `PUT /api/v1/ontologies/:id/draft` persists the submitted change set under the authenticated project/ontology scope in `vedo_gateway` (`ontology_drafts`, migration `004`), returns `200 { saved, changeCount }`, enforces Idempotency-Key and object access, and never writes Neo4j. `persistence.go` registers `004_ontology_drafts.sql` in `gatewayDatabaseMigrations`; the legacy route keeps `SunsetHeader` deprecation behavior. `useDraftState.saveDraft()` stops swallowing failures and registers a mapped error via `useErrorPresentation.addApiError`.
  - Files: `apps/services/api-gateway/handlers/draft_handler.go`, `apps/services/api-gateway/migrations/004_ontology_drafts.sql`, `apps/services/api-gateway/persistence.go` (`gatewayDatabaseMigrations` entry), `apps/services/api-gateway/main.go`, `apps/services/api-gateway/routes.go` (replace proxy on draft route, keep SunsetHeader), `apps/services/api-gateway/handlers/draft_handler_test.go`, `apps/services/frontend/src/composables/useDraftState.ts`.
  - Spec anchors: `specs/known-issues.md` `KI-071`; `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `specs/adr/ADR-DES.API.write-path-invariant.md`; `specs/adr/ADR-DES.UI.error-feedback-strategy.md`.
  - Logging requirements: handler logs request id, ontology/project id, change count, idempotency outcome at INFO; persistence/DB errors at ERROR with trace_id; frontend logs mapped error code at ERROR, never raw server text in UI.
  - Subtasks sequence: (1) read `routes.go`, idempotency middleware, `persistence.go`, and `useDraftState.ts` sources and derive expected status codes/response shapes; (2) write failing Go/Vitest tests; (3) add migration/handler, register `004_ontology_drafts.sql` in `gatewayDatabaseMigrations`, and wire the route; (4) verify migration application and restart persistence.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; real HTTP tests: 200 persisted, missing Idempotency-Key 400, cross-tenant 403, restart persistence; Vitest verifies `saveDraft` registers error on 4xx/5xx.
  - DoD: `go test ./...` in `apps/services/api-gateway` passes including new draft tests and `TestOpenAPI*`; migration `004` is applied on startup; PUT returns 200 and survives gateway restart; failed save leaves dirty state and emits a user-visible error; route no longer 404s; legacy SunsetHeader is preserved.
  - Depends on: 28, 29a.

- [ ] **Task 31: KI-075 — scope SPARQL and CYPHER queries to `ontologyId`**
  - Deliverable: gateway `QueryRequest` accepts `ontologyId` (and legacy `ontology_id`), preserves it through sanitization and fallback forwarding, requires it for both endpoints, and `RequireQueryObjectAccess` is applied to both `/sparql` and `/cypher`. Because Neo4j nodes store the canonical `ontology_id` while the frontend sends the route `projectId`, middleware resolves `projectId/slug/ontologyId → canonical ontology UUID` via `orgClient.GetProject/ListProjects` and passes it to `QueryHandler` (gin context or handler dependency). Unauthorized/missing/foreign targets return 400/403. ontology-service `QueryRequest` consumes `ontology_id` (serde alias `ontologyId`); SPARQL translation adds an `ontology_id` predicate to every matched node pattern; CYPHER handler requires an explicit ontology scope and rejects queries that cannot be safely scoped. Audit rows include ontology id and dialect.
  - Files: `apps/services/api-gateway/routes.go` (add query access middleware to `/cypher`), `apps/services/api-gateway/handlers/query_handler.go`, `apps/services/api-gateway/handlers/object_auth.go`, `apps/services/api-gateway/handlers/project_resolver.go`, `apps/services/api-gateway/handlers/query_handler_test.go`, `apps/services/ontology-service/src/handlers/query_handler.rs`, `apps/services/ontology-service/src/lib.rs` if needed, `tests/e2e/specs/api/rest/` query coverage.
  - Spec anchors: `specs/user-stories/US-browse.search.execute-sparql-query.feature`; `specs/fun-req/REQ-FR-api.contract.graphql-sparql.yaml`; `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`; `specs/adr/ADR-DES.API.graphql-sparql-split-strategy.md`; `specs/fun-req/REQ-FR-ui.experience.critical-errors.yaml`.
  - Logging requirements: gateway logs query type, ontology id, decision, trace_id at INFO/DEBUG; missing ontology id and denial at WARN with error code; ontology-service audit includes `ontology_id`.
  - Subtasks sequence: (1) read `query_handler.go`, `object_auth.go`, `project_resolver.go`, `routes.go`, and ontology-service query/audit sources and derive expected status codes/body fields; (2) write failing integration tests for `/sparql` and `/cypher`; (3) implement canonical ontology resolution, request propagation, and scoping; (4) run tests against the test stack.
  - Testing note: Go/Rust BDD naming `[Condition]_[Action]_[ExpectedResult]`; real HTTP tests with two seeded ontologies: query for A returns only A entities; query for B returns only B; missing ontologyId 400; cross-tenant 403; audit row exists.
  - DoD: both `/sparql` and `/cypher` require an ontology scope and cannot return data from a different ontology; missing `ontologyId` → 400, foreign target → 403, audit row includes `ontology_id`; `cargo test` in `apps/services/ontology-service` and gateway query tests pass; existing SPARQL E2E updated with ontologyId.
  - Depends on: 29, 29a.

- [ ] **Task 32: KI-077 backend — populate dashboard demo projects and group projects route**
  - Deliverable: `GET /api/v1/dashboard` populates typed `demoProjects` from the five `VEDO Demos` projects with the exact contract `{id, name, description, classCount?, propertyCount?, domain?}` (frontend maps to `DemoProject`/`DashboardDemoProject`). `GET /api/v1/groups/:id/projects` returns `{projects: [...]}` for a group (accepting group UUID and the `vedo-demos` slug) with BOLA/BFLA 403 semantics and 404 for unknown group. Because `auth-service ListProjects` currently ignores `GroupId` and `ScopeSource` has no group filter, extend gateway projections with `ParentID` from `Scope.ParentId` (`ProjectSummary`/`GroupSummary` in `aggregation.go`), resolve the group plus descendant subgroup ids via `ListGroups`, and filter `ListProjects` client-side; add `group_id` support to `HandleListProjects`. No frontend changes in this task.
  - Files: `apps/services/api-gateway/handlers/aggregation.go` (`ParentID`, group filtering helper), `apps/services/api-gateway/handlers/dashboard_handler.go` (typed `DashboardDemoProject`), `apps/services/api-gateway/handlers/org_handler.go`, `apps/services/api-gateway/routes.go`, `apps/services/api-gateway/handlers/dashboard_handler_test.go`, `apps/services/api-gateway/handlers/org_handler_test.go`.
  - Spec anchors: `specs/user-stories/US-projects.lifecycle.fork.feature`; `specs/adr/ADR-DES.PROCESS.templates-via-forks.md`; `specs/fun-req/REQ-FR-org.organization.group-crud.yaml`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Logging requirements: resolver logs group id/slug and project count at DEBUG; not-found and forbidden at WARN with trace_id; never expose resource existence in error bodies.
  - Subtasks sequence: (1) read dashboard/org handler and aggregation sources and derive expected response shapes/auth codes; (2) write failing tests for direct and nested subgroups; (3) implement `ParentID` projections, group filter helper, typed dashboard response, and route; (4) verify contract-first tests against the Task 29a OpenAPI contract.
  - Testing note: Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; real HTTP tests for populated `demoProjects`, group projects by id/slug, unknown group 404, cross-tenant 403; OpenAPI contract-first tests pass if route added.
  - DoD: dashboard returns 5 typed demo projects after test seed; `GET /api/v1/groups/vedo-demos/projects` returns 200 with `{projects: [...]}` containing 5 projects (including nested subgroup projects); `GET /projects?group_id=...` filters correctly; gateway tests and OpenAPI tests pass.
  - Depends on: 29, 29a.

**Phase 1 DoD:** draft saves persist, SPARQL/CYPHER are ontology-scoped with negative tests, dashboard/group project endpoints return real demo data with strict authz; `go test ./...` in api-gateway and `cargo test` in ontology-service pass; `TestOpenAPI*` passes. Verifies `specs/known-issues.md` `KI-071`/`KI-075`/`KI-077`, `specs/user-stories/US-browse.search.execute-sparql-query.feature`, `specs/fun-req/REQ-FR-api.contract.graphql-sparql.yaml`, `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`, `specs/adr/ADR-DES.API.write-path-invariant.md`, `specs/user-stories/US-projects.lifecycle.fork.feature`, and `specs/adr/ADR-DES.PROCESS.templates-via-forks.md`. After these criteria pass, commit the phase changes with message `fix(m7): close gateway and ontology API gaps (KI-071, KI-075, KI-077)`.

### Phase 2: Workspace Entity Lifecycle, Reparenting & Annotations (KI-069, KI-072, KI-073, KI-098 annotations)

- [ ] **Task 33: Align create payloads and add entity CRUD/annotation API client methods (tests first)**
  - Deliverable: `api/ontology.ts` create-class/property/individual payloads match ontology-service exactly (`id`, `label`, `comment`, `property_type`, `domains`, `ranges`, `class_id`, `literal_values`, `reference_values`); add `updateClass`, `deleteClass`, `updateProperty`, `deleteProperty` to `api/ontology.ts`. Reuse existing project-scoped ABox client `api/abox.ts` (`getIndividual`/`bulkEdit`/`bulkDelete`) and add single `updateIndividual`/`deleteIndividual` there against `/projects/:id/abox/individuals/:individualId` with `ref` and `Idempotency-Key`; do not duplicate individual CRUD across both clients. Annotation helper matches backend `AnnotationRequest` (`target_id`, `property_iri`, `value`) and `POST /ontologies/:id/annotations` (legacy deprecation path). Write contract tests before implementation.
  - Files: `apps/services/frontend/src/api/ontology.ts`, `apps/services/frontend/src/api/abox.ts` (single individual update/delete), `apps/services/frontend/src/api/annotations.ts` (new or existing), `apps/services/frontend/src/__tests__/OntologyApiContract.spec.ts`.
  - Spec anchors: `specs/known-issues.md` `KI-069`, `KI-072`, `KI-098`; `specs/user-stories/US-editor.classes.create-parents.feature`; `specs/user-stories/US-editor.properties.create-datatype.feature`; `specs/user-stories/US-editor.properties.create-object.feature`; `specs/user-stories/US-abox.individuals.create.feature`; `specs/user-stories/US-editor.classes.edit.feature`; `specs/user-stories/US-editor.classes.delete.feature`; `specs/user-stories/US-editor.properties.edit-delete.feature`; `specs/user-stories/US-abox.individuals.edit-property-values.feature`; `specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`.
  - Logging requirements: API client logs operation, ontology id, entity id, ref, mapped error code at DEBUG/ERROR; never log full property values or secrets.
  - Testing note: TypeScript BDD naming `'should <expected> when <condition>'`; assert exact request JSON bodies for property/individual creation and update/delete methods against ontology-service field names, plus annotation `target_id/property_iri/value`; update existing API tests that assert old payloads.
  - DoD: unit contract tests pass; every create/update/delete call sends the exact schema; no caller passes legacy fields; individual update/delete goes through the single `api/abox.ts` path; existing affected tests updated.
  - Depends on: 28.

- [ ] **Task 34: Wire edit/delete and annotation creation in Workspace UI**
  - Deliverable: PropertyPanel/Workspace expose edit and delete actions for selected class/property/individual with confirmation; individual property values are editable (add/remove literal and reference values) using the new client methods; `AnnotationDialog` receives `ontologyId`, `targetId`, and `ref` props, replaces its `setTimeout` simulation with the real annotation API call, and is opened from Workspace/PropertyPanel for the selected entity; errors are registered through `useErrorPresentation` (rendered by Phase 4). Update `AnnotationDialog.spec.ts` assertions that relied on the fake timer.
  - Files: `apps/services/frontend/src/components/organisms/PropertyPanel.vue`, `apps/services/frontend/src/pages/OntologyWorkspace.vue`, `apps/services/frontend/src/components/ontology/CreateClassDialog.vue`, `CreatePropertyDialog.vue`, `CreateIndividualDialog.vue`, `AnnotationDialog.vue`, `apps/services/frontend/src/components/organisms/ClassTree.vue` only if needed, `apps/services/frontend/src/__tests__/AnnotationDialog.spec.ts`, new unit tests and Playwright flow specs.
  - Spec anchors: `specs/known-issues.md` `KI-069`, `KI-072`, `KI-098` (annotation part); `specs/user-stories/US-editor.classes.edit.feature`; `specs/user-stories/US-editor.classes.delete.feature`; `specs/user-stories/US-editor.properties.edit-delete.feature`; `specs/user-stories/US-abox.individuals.edit-property-values.feature`; `specs/user-stories/US-editor.annotations.add-label.feature`; `specs/fun-req/REQ-FR-ui.experience.tbox-editor.yaml`; `specs/fun-req/REQ-FR-ui.experience.abox-editor.yaml`.
  - Logging requirements: log action, entity type/id, commit/branch ref, outcome at INFO/DEBUG; errors log mapped code, not raw server text.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; component tests for cancel/confirm/edit validation plus Playwright create/edit/delete/annotation flows against the real test stack.
  - DoD: GUI creates class/property/individual without 422; edit/delete actions work with confirmation and refetch; annotation creation uses `target_id/property_iri/value` and appears in entity annotations; `pnpm --dir apps/services/frontend manifest:generate` + `design:validate` pass after the dialog/panel changes; new Vitest and Playwright tests pass.
  - Depends on: 33.

- [ ] **Task 35: KI-073 — persist class hierarchy drag-and-drop with cycle/inheritance checks**
  - Deliverable: `move-class` from `ClassTree` calls `PUT /ontologies/{id}/classes/{classId}` with updated `parents` instead of local logging. `update_class_handler` already checks self-parent and parent existence, but not indirect cycles: add DFS ancestor/cycle detection and an inherited-property diff/warning (e.g. class `hasFur` on `Mammal` lost when `Dog` moves to `Animal`); return a warning payload or precheck result before commit; UI shows pending/error/success and a confirmation warning when inherited properties will be lost, refetches hierarchy so the move survives reload; undo invokes the inverse reparent.
  - Files: `apps/services/frontend/src/pages/OntologyWorkspace.vue` (`onClassTreeMove`), `apps/services/frontend/src/components/organisms/ClassTree.vue`, `apps/services/frontend/src/api/ontology.ts`, `apps/services/ontology-service/src/classes.rs` (`update_class_handler`: cycle/inherited-property checks + unit tests), `apps/services/frontend/src/components/organisms/PropertyPanel.vue` if showing warnings, Playwright hierarchy spec.
  - Spec anchors: `specs/known-issues.md` `KI-073`; `specs/user-stories/US-editor.classes.hierarchy-drag-drop.feature`; `specs/user-stories/US-editor.classes.create-parents.feature`; `specs/fun-req/REQ-FR-ui.experience.tbox-editor.yaml`; `specs/fun-req/REQ-FR-ui.experience.graph-navigation.yaml`.
  - Logging requirements: frontend logs source/parent id and outcome at DEBUG/INFO; backend logs ontology/class/parent ids and validation result at INFO; cycle rejection at WARN with error code.
  - Testing note: Rust/Go BDD naming `[Condition]_[Action]_[ExpectedResult]`; unit tests for self-parent, direct/indirect cycle (`A→B→C→A`), missing parent, and inherited-property warning (`Mammal hasFur → Dog moved to Animal`); Playwright drag/move persists after reload, warns before losing inherited properties, and rejects cyclic targets with visible error.
  - DoD: valid move changes parent through versioning commit and survives reload; cyclic move returns 4xx and does not change hierarchy; inherited-property loss shows confirmation warning; tests pass.
  - Depends on: 33.

**Phase 2 DoD:** create payload mismatch is gone; edit/delete + individual property values + annotation creation work from the GUI; class hierarchy move persists with cycle/inheritance validation; Vitest, Rust ontology-service tests, and Playwright workspace flows pass; design validation passes. Verifies `specs/known-issues.md` `KI-069`/`KI-072`/`KI-073`/`KI-098` (annotation part), `specs/user-stories/US-editor.classes.create-parents.feature`, `specs/user-stories/US-editor.properties.create-datatype.feature`, `specs/user-stories/US-editor.properties.create-object.feature`, `specs/user-stories/US-abox.individuals.create.feature`, `specs/user-stories/US-editor.classes.edit.feature`, `specs/user-stories/US-editor.classes.delete.feature`, `specs/user-stories/US-editor.properties.edit-delete.feature`, `specs/user-stories/US-abox.individuals.edit-property-values.feature`, `specs/user-stories/US-editor.classes.hierarchy-drag-drop.feature`, `specs/user-stories/US-editor.annotations.add-label.feature`, `specs/fun-req/REQ-FR-ui.experience.tbox-editor.yaml`, and `specs/fun-req/REQ-FR-ui.experience.abox-editor.yaml`. After these criteria pass, commit the phase changes with message `feat(workspace): complete entity editing, hierarchy persistence and annotations (KI-069, KI-072, KI-073, KI-098)`.

### Phase 3: Organization, Demos, Members, Localization & Inbox (KI-077, KI-082, KI-083, KI-094, KI-095)

- [ ] **Task 36: KI-077 frontend + KI-082 — actionable demo forks and group navigation/lists**
  - Deliverable: `ForkQuickStart` cards render actionable fork controls and consume the typed dashboard `demoProjects`; align `DemoProject`/`DashboardDemoProject` field names (`id, name, description, classCount?, propertyCount?, domain?`) and the `{projects: [...]}` group response used by `api/fork.ts`; fork action executes the fork flow and navigates to the new project; `GroupsPage` rows link to `/dashboard/groups/:id`; `GroupDetailPage` loads real group projects and members via `api/org.ts` (links, not just counters); group routes do not render project navigation with a group id; sidebar/AppShell context distinguishes group vs project.
  - Files: `apps/services/frontend/src/pages/DashboardPage.vue`, `apps/services/frontend/src/components/dashboard/ForkQuickStart.vue`, `apps/services/frontend/src/api/fork.ts`, `apps/services/frontend/src/pages/GroupsPage.vue`, `apps/services/frontend/src/pages/GroupDetailPage.vue`, `apps/services/frontend/src/components/layout/WorkspaceSidebar.vue`, `apps/services/frontend/src/layouts/AppShell.vue`, `apps/services/frontend/src/api/org.ts` (`listGroupProjects`, `listGroupMembers`), unit and Playwright tests.
  - Spec anchors: `specs/known-issues.md` `KI-077`, `KI-082`; `specs/user-stories/US-projects.lifecycle.fork.feature`; `specs/user-stories/US-org.groups.create.feature`; `specs/fun-req/REQ-FR-org.organization.group-crud.yaml`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Logging requirements: log fork attempt/source project/result and group fetch/navigation at INFO/DEBUG; failures log endpoint/status/mapped code.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; Vitest for card action/group link; Playwright: dashboard quick-start forks a demo, group row opens detail, projects/members lists render, sidebar has no `/project/<groupId>` links.
  - DoD: quick-start fork works from dashboard and projects page; group detail is reachable from list and shows project/member links; no project-nav links with group id; tests pass.
  - Depends on: 32, 28.

- [ ] **Task 37: KI-083 — complete members management and role model**
  - Deliverable: MembersPage has an add-member flow (user id/username + role select) wired to `POST /api/v1/projects/:id/members`; role labels and selector include Owner, Maintainer, Developer, Reporter, Guest/Viewer consistently; Overview uses the same labels; last-owner protection and error states preserved.
  - Files: `apps/services/frontend/src/pages/MembersPage.vue`, `apps/services/frontend/src/pages/OntologyOverviewPage.vue`, `apps/services/frontend/src/api/org.ts`, `apps/services/frontend/src/locales/ru.json`, `apps/services/frontend/src/locales/en.json`, unit and Playwright tests.
  - Spec anchors: `specs/known-issues.md` `KI-083`; `specs/user-stories/US-admin.access.assign-role.feature`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`.
  - Logging requirements: log add/update/remove member request with project id, target user, role, outcome at INFO/DEBUG; errors log mapped code.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; Vitest role labels/options and add-member validation; Playwright adds a member, changes role to Maintainer/Developer, and sees consistent labels on Overview.
  - DoD: add-member flow works against real API; all roles render correctly and round-trip in the selector; tests pass.
  - Depends on: 29.

- [ ] **Task 38: KI-094 localization + KI-095 inbox pluralization**
  - Deliverable: ru/en locale parity for Dashboard KPI/filter labels, Issues templates, Projects sort labels, and remaining "Всё"/"All" strings. Add a stable `id` to `DashboardWidget` (`review_requested`, `mentions`, `waiting_for_me`, `projects`) so `DashboardPage` localizes by id instead of rendering hardcoded backend `Title`/`Subtitle`; replace `attentionFilter` localized-string state with a key/boolean so it survives locale switches; localize issue templates by `template.id` (`bug`, `feature`, `question`) in `IssueForm.vue` instead of rendering `tpl.name`; Inbox count uses a Russian plural helper/count keys for 1/2/5 forms (add `plural`/`tp` to `useI18n.ts` if needed).
  - Files: `apps/services/frontend/src/locales/ru.json`, `apps/services/frontend/src/locales/en.json`, `apps/services/frontend/src/pages/DashboardPage.vue`, `apps/services/frontend/src/components/dashboard/AttentionQueue.vue`, `apps/services/frontend/src/pages/IssuesPage.vue`, `apps/services/frontend/src/components/organisms/IssueForm.vue`, `apps/services/frontend/src/pages/ProjectsPage.vue`, `apps/services/frontend/src/pages/InboxPage.vue`, `apps/services/frontend/src/composables/useI18n.ts`, `apps/services/api-gateway/handlers/dashboard_handler.go` (`DashboardWidget.ID`), `apps/services/frontend/src/utils/presentation.ts` if needed, unit and Playwright tests.
  - Spec anchors: `specs/known-issues.md` `KI-094`, `KI-095`; `specs/nonfun-req/REQ-NFR-doc.usability.localization-language-policy.yaml`; `specs/adr/ADR-DES.DOC.localization-language-policy.md`; `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Logging requirements: locale load/switch logs locale at DEBUG; missing-key warnings at WARN; never log full translation tables.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; Vitest asserts ru/en key parity and plural forms for 1/2/5; Playwright switches ru↔en and checks Dashboard/Issues/Projects/Inbox texts.
  - DoD: no mixed-language labels in the listed surfaces; Inbox shows «1 элемент», «2 элемента», «5 элементов» (and English plurals); tests pass.
  - Depends on: 36.

**Phase 3 DoD:** demo fork entry points and group navigation are functional, members can be added with all roles represented, ru/en UI has no known mixed labels or broken pluralization; Vitest and Playwright organization/locale flows pass. Verifies `specs/known-issues.md` `KI-077`/`KI-082`/`KI-083`/`KI-094`/`KI-095`, `specs/user-stories/US-projects.lifecycle.fork.feature`, `specs/user-stories/US-org.groups.create.feature`, `specs/user-stories/US-admin.access.assign-role.feature`, `specs/fun-req/REQ-FR-org.organization.group-crud.yaml`, `specs/nonfun-req/REQ-NFR-doc.usability.localization-language-policy.yaml`, `specs/adr/ADR-DES.DOC.localization-language-policy.md`, and `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`. After these criteria pass, commit the phase changes with message `fix(ui): close demo, group, member and localization issues (KI-077, KI-082, KI-083, KI-094, KI-095)`.

### Phase 4: Error Presentation & Deployments Cleanup (KI-070, KI-089)

- [ ] **Task 39: KI-070 — render `useErrorPresentation` errors globally**
  - Deliverable: a single accessible error center mounted in `AppShell` renders only `useErrorPresentation` entries (`activeErrors`/`hasErrors`) with code, mapped message, dismiss and optional retry/clear; failed create/save/publish/SPARQL/SHACL/AI actions that call `addError`/`addApiError` are visible to the user; keep page-local `ErrorState` components for failed page loads and avoid rendering the same error twice; global unhandled rejections remain caught; error state does not leak raw server text/internal details.
  - Files: `apps/services/frontend/src/components/ui-kit/ErrorCenter.vue` (new) or `components/layout/ErrorBanner.vue`, `apps/services/frontend/src/layouts/AppShell.vue`, `apps/services/frontend/src/composables/useErrorPresentation.ts`, `apps/services/frontend/src/components/ontology/AnnotationDialog.vue`, `PublishSnapshotDialog.vue`, `AiSuggestionPanel.vue`, `apps/services/frontend/src/pages/SPARQLPage.vue`, `ShaclPage.vue`, unit and Playwright tests.
  - Spec anchors: `specs/known-issues.md` `KI-070`; `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `specs/adr/ADR-DES.UI.error-feedback-strategy.md`; `specs/fun-req/REQ-FR-ui.experience.critical-errors.yaml`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Logging requirements: `useErrorPresentation` logs error code/severity/id at ERROR/WARN; component logs dismiss/clear at DEBUG; raw server body never rendered or logged at INFO.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; Vitest renders multiple errors/dismiss; Playwright triggers failed create/save/SPARQL/SHACL/AI responses and asserts visible code+message.
  - DoD: every `addError` call is observable in the UI; no duplicate error surfaces; tests pass.
  - Depends on: 28, 34.

- [ ] **Task 40: KI-089 — clean up Deployments page**
  - Deliverable: exactly one "show stopped" filter with one controlled state and accessible label (remove the duplicate checkbox/local `showStopped` from `Deployments.vue` and drive filtering from `DeploymentsPage.includeStopped`); rows display the real ontology/project name (not UUID), readable author (display name when available, else a non-technical fallback), and status without duplication. Fix the publisher persistence source: `publisher-service/src/storage.rs` currently stores `ontology_name: project_id.to_string()`, and `deployed_by` is taken from raw `X-User-Id` in `handlers/mod.rs`; pass/persist the ontology name and display author at deployment creation. Stopped filtering, loading/error/empty states remain intact.
  - Files: `apps/services/frontend/src/pages/DeploymentsPage.vue`, `apps/services/frontend/src/components/organisms/Deployments.vue`, `apps/services/frontend/src/api/deployments.ts` if field mapping needed, `apps/services/frontend/src/locales/ru.json`, `en.json`, `apps/services/publisher-service/src/storage.rs`, `apps/services/publisher-service/src/handlers/mod.rs`, `apps/services/publisher-service/src/models.rs` if needed, unit and Playwright tests.
  - Spec anchors: `specs/known-issues.md` `KI-089`; `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `specs/fun-req/REQ-FR-ui.experience.graceful-degradation.yaml` if filtering state needs it.
  - Logging requirements: log filter change and fetch result count at DEBUG/INFO; errors log mapped code.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; Vitest asserts single checkbox and field rendering; Playwright toggles stopped filter and asserts ontology name/authors/status.
  - DoD: one filter control in the page, no duplicate checkbox in `Deployments.vue`, new deployments persist and return readable ontology name/author, no UUID/user-123 technical strings in user-facing rows, tests pass.
  - Depends on: 28.

**Phase 4 DoD:** presented errors are visible across the app and Deployments has a single filter with readable metadata; Vitest/Playwright error and deployments tests pass; `pnpm --dir apps/services/frontend design:validate` passes. Verifies `specs/known-issues.md` `KI-070`/`KI-089`, `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`, `specs/adr/ADR-DES.UI.error-feedback-strategy.md`, `specs/fun-req/REQ-FR-ui.experience.critical-errors.yaml`, `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`, and `specs/fun-req/REQ-FR-ui.experience.graceful-degradation.yaml`. After these criteria pass, commit the phase changes with message `fix(ui): surface presented errors and clean deployments page (KI-070, KI-089)`.

### Phase 5: Registry Sync, Traceability & M7 Closure

- [ ] **Task 41: Reconcile KI-088/KI-093 registry status and close all remaining M7 KIs**
  - Deliverable: add/confirm regression tests for the existing `7cf10286` code fixes (`ConfirmDialog` on MR merge/deployment delete; Overview checklist counts classes); update `specs/known-issues.md` statuses for KI-069…KI-089, KI-093…KI-095, KI-088, KI-093 with evidence references; annotate KI-098 with annotation-part evidence while keeping the single entry `open` for the support/admin/account parts mapped to M13/M14; regenerate `specs/manifest.json` and `specs/index/`.
  - Files: `specs/known-issues.md`, `specs/manifest.json`, `specs/index/`, `tests/e2e/specs/gui/flows/ui-known-issues.spec.ts`, `apps/services/frontend/src/__tests__/MergeRequestDetailPage.spec.ts`, `DeploymentsPage.spec.ts` (new/existing), `OntologyOverviewPage.spec.ts`.
  - Spec anchors: `specs/known-issues.md` `KI-069`…`KI-098`; `specs/adr/ADR-DES.UI.dangerous-actions-recovery-strategy.md`; `specs/fun-req/REQ-FR-ui.experience.dangerous-actions-recovery.yaml`; `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`; `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml`.
  - Logging requirements: tests/fixtures log KI id and selector on failure; validator output logs changed counts.
  - Subtasks sequence: (1) read the MR merge/deploy delete/overview sources and derive observable expectations; (2) add failing regression assertions where missing; (3) run tests; (4) update `specs/known-issues.md` statuses and regenerate manifest/index.
  - Testing note: TS BDD naming `'should <expected> when <condition>'`; tests must assert visible behavior, not internal calls.
  - DoD: every fully M7-scoped KI is `fixed` in `specs/known-issues.md`; KI-098 has annotation-part evidence while remaining `open` for M13/M14 parts; regression tests for KI-088/KI-093 pass; manifest/index regenerated; no stale open M7 entries.
  - Depends on: 30-40.

- [ ] **Task 42: Final verification, traceability regeneration, docs checkpoint and M7 roadmap close**
  - Deliverable: `specs/traceability.yaml` regenerated via `tools/sdd-migration/build_traceability.py` with new/changed test suites; `specs` validators pass; final test gate results recorded; docs checkpoint covers any user-visible behavior changes (runbook/help/UI docs as needed); `.ai-factory/ROADMAP.md` checks off all M7 subitems (including `KI-098` annotation part while `KI-098` registry entry remains open for M13/M14), marks M7 `[x]`, adds M7 to `Completed` with date `2026-12-26`, updates `Status (2026-12-26)` and the roadmap check note, and no longer lists any M7 blockers.
  - Files: `specs/traceability.yaml` (generated), `specs/known-issues.md` (if final evidence links needed), `.ai-factory/ROADMAP.md`, docs under `docs/antora/` only where behavior changed, test files for `// Validates:` annotations.
  - Spec anchors: `specs/traceability.yaml`; `specs/known-issues.md`; `.ai-factory/RULES.md` Traceability §1; `specs/AGENTS.md`; `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`.
  - Logging requirements: each validator/gate prints counts and failing IDs; non-zero exit on any violation.
  - Steps: run `python tools/sdd-migration/build_traceability.py`; run `python tools/sdd-migration/check_traceability.py`; run `python scripts/ci/build_manifest.py`, `python scripts/ci/build_index.py`, `python scripts/ci/validate_yaml.py`, `python scripts/ci/validate_markdown.py`, `python scripts/ci/validate_traceability.py`; run `bash tools/scripts/specs-validate.sh --fast`; run `pnpm --dir apps/services/frontend design:validate`; run the relevant Go/Rust/Python/frontend/Playwright suites and `tests/e2e/specs/m7` smoke; update roadmap; commit specs separately per submodule rule.
  - DoD: all remaining M7 acceptance criteria and M7 roadmap subitems are checked; `go test ./...` (api-gateway, auth-service, commenting-service, mcp-server, vedo-cli), `cargo test` (ontology-service, versioning-service, publisher-service), `pytest` (metrics-service, document-extractor), `pnpm test` (frontend), Playwright GUI/M7 suites pass; `specs-validate.sh --fast` passes; M7 `[x]`, status note and Completed table updated; final commit made.
  - Depends on: 41.

**Phase 5 DoD:** all remaining M7 KIs are `fixed` with regression evidence, specs validators and traceability pass, all relevant tests pass, and `.ai-factory/ROADMAP.md` marks M7 complete with `2026-12-26` in `Completed`. Verifies `specs/known-issues.md` M7 KIs, `specs/traceability.yaml`, `specs/adr/ADR-DES.UI.dangerous-actions-recovery-strategy.md`, `specs/fun-req/REQ-FR-ui.experience.dangerous-actions-recovery.yaml`, `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`, `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml`, and `specs/fun-req/REQ-FR-process.workflow.e2e-testing.yaml`. After these criteria pass, commit the phase changes with message `chore(m7): close remaining known issues, sync specs and mark M7 complete`.

## Acceptance Criteria (Remaining M7 Closure)
- [ ] `KI-069`, `KI-070`, `KI-071`, `KI-072`, `KI-073`, `KI-075`, `KI-077`, `KI-082`, `KI-083`, `KI-089`, `KI-094`, `KI-095`, `KI-088`, `KI-093` are `fixed` in `specs/known-issues.md` with evidence; `KI-098` has annotation-part evidence and remains `open` only for M13/M14 parts.
- [ ] Draft save endpoint persists and survives restart; unauthorized/missing-idempotency paths are enforced with 400/403 tests.
- [ ] SPARQL and CYPHER require `ontologyId`; cross-ontology reads are impossible; negative/audit tests pass.
- [ ] Dashboard demo projects and group projects endpoints return seeded data; fork and group navigation flows pass in Playwright.
- [ ] Workspace create payloads match ontology-service; class/property/individual edit/delete, individual property values, annotations, and persisted hierarchy moves work through the GUI.
- [ ] Members add flow and role labels/selector match Maintainer/Developer/Reporter/Owner; localization and Inbox pluralization pass ru/en tests.
- [ ] `useErrorPresentation` errors are visible globally; Deployments has one filter and readable metadata.
- [ ] All relevant unit/integration/E2E tests pass: `go test ./...` (api-gateway, auth-service, commenting-service, mcp-server, vedo-cli), `cargo test` (ontology-service, versioning-service, publisher-service), `pytest` (metrics-service, document-extractor), `pnpm test` (frontend), Playwright GUI/M7 configs.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0); no B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`); BDD naming used per language.
- [ ] Traceability annotations present (`// Validates: REQ-...`); `specs/traceability.yaml` regenerated via `tools/sdd-migration/build_traceability.py`; `specs` validators PASS.
- [ ] `pnpm --dir apps/services/frontend design:validate` passes.
- [ ] `.ai-factory/ROADMAP.md` M7 is `[x]`, `Completed` has `M7: MVP Acceptance, Security & Demo Readiness | 2026-12-26`, and no M7 blocker remains; docs checkpoint completed.
