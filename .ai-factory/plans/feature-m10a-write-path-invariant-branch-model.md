# Implementation Plan: M10-A — Write-Path Invariant & Branch Model

Branch: feature/m10a-write-path-invariant-branch-model
Created: 2026-01-02

## Settings
- Testing: yes — unit, integration, real-HTTP security negative tests, Playwright E2E, contract tests
- Logging: verbose — DEBUG for flow checkpoints, INFO for commits/merges/branch changes, WARN for rejected writes, ERROR for sync/materialization failures; no `console.log`
- Docs: yes — mandatory documentation checkpoint (SDD artifacts, OpenAPI, Antora docs, traceability, design contract)

## Roadmap Linkage
Milestone: "M10: Collaboration & Review 1.0"
Rationale: M10-A is the enforcement backbone of the write-path invariant (KI-002, KI-003) and branch/role model (KI-004, KI-084, KI-105); it unblocks M10-B review UX, M11 publishing and M16 MCP agent surface.

## Research Context
Source: `.ai-factory/RESEARCH.md` (Active Summary, 2026-08-01) and `specs/adr/ADR-DES.API.write-path-invariant.md`

Goal:
- Enforce `branch → commit → MR → review → merge` as the only mutation path for ontology state; Neo4j is a materialized read cache, never written directly.
- Align roles with the branch model (Owner/Maintainer/Developer/Reporter/Guest; capability scopes for machines) and isolate repository history per project.

Constraints:
- No direct writes to Neo4j (humans, admins, AI); no exceptions. `main` is protected for all roles, including Owner.
- MR is the only path to merge into protected branches; merge into a protected branch is executed by a Maintainer+ reviewer; agents never merge or publish.
- REST writes operate on branch-local snapshots via `?ref=`; flat `/api/v1/ontologies/*` remains a deprecated alias in M10-A (all writes still branch/commit-bound) and is removed in M10-B.
- No separate `publisher` role: publishing is Maintainer+ (weight ≥ 2) per `VF11.2` and `ADR-DES.INFRA.publishing-extension`.
- Preserve existing API versioning (`/api/v1/`), i18n ru/en, design contract-first flow, and traceability annotations.

Decisions:
- Neo4j stores the materialized state of the default protected branch (`main`) only; branch reads (`?ref=<branch>`) are served from versioning-service delta replay/snapshots via an internal state endpoint.
- Commits to protected branches are rejected (`403 VER-BRANCH-PROTECTED`) for every role; only the MR merge handler (internal actor) can advance a protected branch head and materialize it.
- Missing `ref` on any ontology write returns `400 REF_REQUIRED`; there is no implicit `main` fallback.
- `TBD-api1` decision: project-scoped paths are canonical; flat `/api/v1/ontologies/*` stays deprecated alias in M10-A, removed in M10-B. `TBD-auth4` remains open for machine-identity membership shape (M16); M10-A uses the canonical role ladder and capability scopes already stored in auth-service.

Open questions (not blocking M10-A):
- `TBD-auth4` (bot-user vs `principal_type`) — needed for M16 agent membership shape.
- `TBD-agent-sandbox-owner`, `TBD-agent-draft-responsibility` — M16/M17.

## Spec Clarification (Start Here)

No service code changes before Task 1–4 complete:
- `specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml` (new absolute requirement, KI-006).
- `specs/adr/ADR-DES.PROCESS.merge-request-strategy.md` broken link fixed to `specs/business-rules/BR-action.merge-request-workflow.yaml` (KI-005).
- `specs/business-rules/BR-integrity.write-path-invariant.yaml`, `specs/business-rules/BR-integrity.branch-protection.yaml`, `specs/business-rules/BR-action.merge-request-workflow.yaml`, `specs/business-rules/BR-auth.role-ladder.yaml` are the normative rules; implementation must not weaken them.
- `specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`, `specs/fun-req/REQ-FR-data.model.versioning.yaml`, `specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`, `specs/user-stories/US-git.branches.create-switch.feature`, `specs/user-stories/US-git.branches.create-merge.feature`.
- `specs/known-issues.md` KI-002, KI-003, KI-004, KI-005, KI-006, KI-084, KI-105 are the defect register entries this plan closes.

## Commit Plan

- **Commit 1** (after Phase 0, tasks 1–4): `docs(specs): define M10-A write-path invariant and branch model contracts`
- **Commit 2** (after Phase 1, tasks 5–9): `feat(versioning): enforce protected branches and materialize merged commits`
- **Commit 3** (after Phase 2, tasks 10–13): `refactor(ontology): route writes through versioning and read branches by ref`
- **Commit 4** (after Phase 3, tasks 14–17): `feat(auth): enforce project roles and write-path authorization`
- **Commit 5** (after Phase 4, tasks 18–20): `feat(ui): wire branch management and project-scoped history`
- **Commit 6** (after Phase 5, tasks 21–23): `docs: close M10-A known issues and update traceability`

## Tasks

### Phase 0 — Shared Contracts, Specifications, Schema and Design Contract

**Spec clarification:** Freeze the normative contract before code. This phase owns `specs/**`, shared DB migrations, shared error/contract definitions, shared test harness, and `design/**`. No service handler or page code changes in this phase.

- [ ] **Task 1: Fix the ADR link and add the absolute write-path requirement**
  - Specs:
    - `ADR-DES.PROCESS.merge-request-strategy` (`specs/adr/ADR-DES.PROCESS.merge-request-strategy.md`) — replace the broken `requirements/branching-model.md` reference with `specs/business-rules/BR-action.merge-request-workflow.yaml` (KI-005).
    - New `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`, `class: to be`, `priority: P0`, `channel: Mixed`, functions `VF3`, `VF6`, `VF16`; follow `specs/fun-req/_contract.yaml` and `_template.yaml`):
      - F1: no direct Neo4j writes by any actor (human, admin, AI), TBox and ABox; every mutation is `branch → commit → MR → review → merge` and produces an audited commit.
      - F2: REST write endpoints operate on branch snapshots via explicit `?ref=`; missing ref → `400 REF_REQUIRED`; protected branch write → `403 VER-BRANCH-PROTECTED` for all roles including Owner.
      - F3: import/export become commit-producing operations; import never clears/rewrites Neo4j directly; export is read-only for a branch/commit.
      - F4: MR merge (Maintainer+, not the author) is the only path to advance a protected branch; merge materializes the resulting state to Neo4j or fails without marking the MR merged; rollback creates a new commit and materializes the protected branch.
      - F5: branch reads with `?ref=` return the branch head state without mutating the materialized default branch; repository history/commits/branches are isolated per project.
      - AC-1..AC-5 matching F1..F5 (Gherkin given/when/then with observable API/DB outcomes).
    - Update `REQ-FR-api.contract.rest-gitlab-alignment` (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`): link the new requirement, add AC for `?ref` required on writes, protected_branches contract, project-scoped commits, MR merge materialization.
    - Update `REQ-FR-data.model.versioning` (`specs/fun-req/REQ-FR-data.model.versioning.yaml`): add fact/AC for delta application on protected-branch merge and branch-state replay by ref.
    - Update `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`): link new requirement; clarify protected main proposal flow uses the same rejection contract.
    - Update `BR-integrity.write-path-invariant` (`specs/business-rules/BR-integrity.write-path-invariant.yaml`): add `related: [REQ-FR-api.contract.write-path-invariant]` and explicit reference to the new requirement.
    - Update `specs/open-questions.md`: record decisions for `TBD-api1` (project-scoped canonical; flat aliases deprecated until M10-B) and `TBD-auth4` (canonical ladder + capability scopes; machine membership shape deferred to M16); keep `TBD-auth4` status `open` with a decision note.
    - Update `specs/known-issues.md` entries KI-002/003/004/005/006/084/105 with a short "План: M10-A" note only (status remains `open` until Task 21).
  - Workflow: prefer `/sdd` write tools; if `sdd-mcp` is unavailable, manual edits + mandatory validators from `specs/AGENTS.md`:
    - `.venv/Scripts/python.exe scripts/ci/build_manifest.py`
    - `.venv/Scripts/python.exe scripts/ci/build_index.py`
    - `.venv/Scripts/python.exe scripts/ci/validate_yaml.py`
    - `.venv/Scripts/python.exe scripts/ci/validate_markdown.py`
  - Logging: record operation/path/sha256/index_state for each artifact; no runtime logs.
  - DoD: new requirement validates against `fun-req` contract; ADR link resolves to an existing file; all validators exit 0; `build_manifest.py --check` and `build_index.py --check` pass; `specs` submodule changes committed before parent gitlink.
  - Specs: `ADR-DES.PROCESS.merge-request-strategy` (`specs/adr/ADR-DES.PROCESS.merge-request-strategy.md`), `BR-integrity.write-path-invariant` (`specs/business-rules/BR-integrity.write-path-invariant.yaml`), `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`), `REQ-FR-data.model.versioning` (`specs/fun-req/REQ-FR-data.model.versioning.yaml`), `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`).

- [ ] **Task 2: Add shared schema migration, error codes, internal state contract and OpenAPI base**
  - Files:
    - `apps/services/versioning-service/migrations/007_write_path_and_protection.sql` (new): create `protected_branches(id UUID PK, ontology_id UUID NOT NULL, pattern TEXT NOT NULL, created_by TEXT, created_at TIMESTAMPTZ, UNIQUE(ontology_id, pattern))` — no FK to an ontology table because the versioning DB has none (`migrations/001_initial_schema.sql` only has `branches`/`commits`/`state_snapshots`); backfill `('main')` per distinct `branches.ontology_id`; add `branches.materialized_head_commit_id UUID NULL`, `branches.materialized_at TIMESTAMPTZ`, `branches.base_commit_id UUID NULL`; set `branches.is_protected = TRUE WHERE name = 'main'`; add index `commits(branch_id, created_at DESC)` if missing and `branches(ontology_id, is_protected)`.
    - `apps/services/versioning-service/src/postgres.rs` — the migration runner is embedded in `run_migrations_locked` (`postgres.rs:105+`) and does not scan `migrations/*.sql`; append the idempotent 007 statements (`CREATE TABLE IF NOT EXISTS protected_branches ...`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`, backfill, indexes) there and mirror the embedded schema constant. Keep the `.sql` file as reference.
    - `apps/services/versioning-service/src/error.rs` — add error codes `VER-REF-REQUIRED` (400), `VER-PROJECT-MISMATCH` (403), `VER-MR-SELF-APPROVAL` (403), `VER-MR-AUTHOR-CANNOT-MERGE` (403), `VER-SYNC-FAILED` (502); keep `VER-BRANCH-PROTECTED` (403).
    - `apps/services/ontology-service/src/mutations.rs` / `src/lib.rs` — shared error mapping constants `REF_REQUIRED`, `BRANCH_PROTECTED`, `VERSIONING_UNAVAILABLE`.
    - `apps/services/api-gateway/docs/openapi.json` — add `ref` as required query parameter on every repository/ontology write operation, document `400 REF_REQUIRED`, `403 VER-BRANCH-PROTECTED`, `403 VER-PROJECT-MISMATCH`, `403 VER-MR-*`, `502 VER-SYNC-FAILED`; add `GET/POST /api/v1/projects/{pid}/protected_branches`; add `is_protected`/`base_commit_id` to branch schemas; remove `allow_protected` from any public merge request body; document MR merge response `merge_commit_id` and materialization semantics.
    - `specs/contracts/rest/vedo-api.openapi.yaml` + `specs/contracts/INDEX.yaml` — mirror the OpenAPI contract changes and register any new internal state contract path (`/api/v1/internal/projects/{pid}/repository/state?ref=` and `/api/v1/internal/ontologies/{id}/state` with `commit_id`/`base_commit_id`).
  - Logging requirements: migration logs INFO applied version; no runtime logs in contract files.
  - DoD: `run_manual_migrations` applies cleanly on a fresh DB and on a DB with existing branches (`main` becomes protected; existing rows preserved; re-running is idempotent); `go test ./...` in api-gateway compiles with updated OpenAPI fixtures (contract tests updated in Task 17); `bash tools/scripts/check-openapi-drift.sh` passes after `apps/services/api-gateway/docs/openapi.json` and `specs/contracts/rest/vedo-api.openapi.yaml` are updated; `specs` validators pass after contract update.
  - Specs: `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`), `ADR-DES.API.rest-gitlab-alignment` (`specs/adr/ADR-DES.API.rest-gitlab-alignment.md`), `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`).

- [ ] **Task 3: Add shared test harness and fixtures**
  - Files:
    - `apps/services/versioning-service/tests/common/mod.rs` (existing; extend, do not duplicate) — helpers: create ontology+branch fixture, protect `main`, create feature branch with commits, assert materialized head, spin ontology-service mock HTTP server that records `/internal/ontologies/{id}/state` calls and returns configurable 200/409/500, gateway role header builders.
    - `apps/services/api-gateway/handlers/test_helpers_test.go` (or existing helper) — project/group/member fixtures for Owner/Maintainer/Developer/Reporter/Guest and cross-tenant project, JWT mint helpers for canonical + legacy aliases.
    - `apps/services/ontology-service/tests/common/mod.rs` (existing; extend) — mock versioning client supporting protected-branch rejection (`403 VER-BRANCH-PROTECTED`), `ref` required errors, and branch state endpoint responses; HTTP test app helper.
    - `tests/security/authorization/bola_bfla_fixtures_test.go`, `jwt_mint.go`, `rbac_test_helpers.go` (existing helpers; extend, do not add a parallel `fixtures_test.go`) — reusable project + branch + MR setup and canonical/legacy role tokens against the live gateway.
  - Logging requirements: test helper logs at DEBUG only under `RUST_LOG=debug` / `t.Logf`; no production code.
  - DoD: helpers compile and are used by at least one smoke test; no duplicate fixture setup remains in the new tests; existing tests still pass.
  - Specs: `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.bola-bfla-negative-tests.yaml`), `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`).

- [ ] **Task 4: Update the design contract first for the versioning/branch UI**
  - Files:
    - `design/gui-tree.yaml` — VersioningPage branches tab: branch rows with protected/active/default states, create branch action, switch branch action, merge via MR action; commits tab branch-scoped; protected branch indicator.
    - `design/component-states.md` — `BranchList` states: `default`, `active`, `protected`, `creating`, `switching`, `merge-pending`, `error`; `RevisionContextSwitcher`: branch refs from project, read-only ref banner, dirty-switch confirmation; `VersioningPage`: branch-scoped commit list, empty/error/loading states; `Overview` recent commits project-scoped.
    - `apps/services/frontend/scripts/component-manifest.mjs` — declare any new core states (`protected`, `creating`, `switching`, `merge-pending`) in `CORE_STATES`; regenerate `design/manifest.json` with `pnpm -C apps/services/frontend manifest:generate`.
  - Workflow: run `pnpm -C apps/services/frontend manifest:generate` then `pnpm -C apps/services/frontend design:validate`.
  - Logging requirements: none (design artifacts).
  - DoD: `design:validate` exits 0; `manifest.json` matches SFC props/events/states; no component/page code changed yet.
  - Specs: `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`), `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`), `US-git.branches.create-merge` (`specs/user-stories/US-git.branches.create-merge.feature`), `ADR-DES.UI.design-system-contract` (`specs/adr/ADR-DES.UI.design-system-contract.md`).

**Phase 0 DoD**
- Verifies `REQ-FR-api.contract.write-path-invariant` AC-1..AC-5 and updated `REQ-FR-api.contract.rest-gitlab-alignment` / `REQ-FR-data.model.versioning` / `REQ-FR-ui.experience.commit-propose-changes` criteria exist and validate.
- `specs` validators, manifest/index drift checks, `pnpm -C apps/services/frontend design:validate` exit 0.
- Migration applies on fresh and populated DB; shared test helpers compile.
- Commit the phase changes after these criteria pass using Commit 1 in `## Commit Plan`: commit `specs/` inside the submodule first (including generated `manifest.json`/`index/**`), then commit parent repo specs gitlink, migration/contracts/design files.

---

### Phase 1 — versioning-service: Protected Branches, Materialization, Project Scoping

**Spec clarification:** Verify Task 1 acceptance criteria and rules before tests: `BR-integrity.branch-protection`, `BR-action.merge-request-workflow`, `REQ-FR-api.contract.write-path-invariant` F2/F4/F5, `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-5/AC-6, `US-git.branches.create-switch` scenario 1/2, `US-git.branches.create-merge`. This phase owns `apps/services/versioning-service/**` only; no gateway/ontology/auth edits.

- [ ] **Task 5: Write failing versioning-service tests first (protected branches, materialization, scoping, state)** (depends on Task 2)
  - Files (new tests):
    - `apps/services/versioning-service/tests/protected_branch_enforcement_test.rs` — BDD names `[Condition]_[Action]_[ExpectedResult]`: `[ProtectedMain]_[CreateCommitDirectly]_[Returns403BranchProtected]`; same for Owner role header; `[FeatureBranch]_[CreateCommit]_[Returns201AndAdvancesHead]`; `[MainBranch]_[DeleteWithoutForce]_[Returns403BranchProtected]`; `[BranchCreate]_[DefaultMainProtected]_[NewBranchInheritsBaseCommitAndIsNotProtected]`.
    - `apps/services/versioning-service/tests/protected_branches_api_test.rs` — `[ProtectedBranchesList]_[FreshOntology]_[ContainsMainRule]`; `[ProtectedBranchCreate]_[MaintainerPattern]_[Returns201AndMarksMatchingBranches]`; `[DuplicatePattern]_[Create]_[Returns409]`.
    - `apps/services/versioning-service/tests/merge_request_materialization_test.rs` — `[MRMerge]_[ValidApprovalAndChecks]_[AppliesDeltaToOntologyStateAndMarksMerged]`; `[MRMerge]_[SyncFails]_[Returns502AndLeavesMROpenAndHeadUnchanged]`; `[MRMerge]_[RetryAfterAppliedCommit]_[IdempotentNoDuplicateMaterialization]`; `[MRMerge]_[AuthorApprovesOwnMR]_[Rejected]`; `[MRMerge]_[NonMaintainerApprover]_[Rejected]`.
    - `apps/services/versioning-service/tests/rollback_materialization_test.rs` — `[RollbackMain]_[CommitSelected]_[CreatesInverseCommitAndMaterializes]`; `[RollbackFeatureBranch]_[CommitSelected]_[CreatesCommitWithoutTouchingMainMaterialization]`.
    - `apps/services/versioning-service/tests/project_scoping_test.rs` — `[ProjectACommit]_[ReadViaProjectB]_[Returns403]`; `[ProjectListCommits]_[ForeignCommitsExist]_[ReturnsOnlyProjectCommits]`; `[ProjectCreateCommit]_[BranchFromOtherProject]_[Returns403]`; `[ProjectCreateBranch]_[ProjectMismatch]_[Returns403]`; `[EntityHistory]_[ForeignProject]_[Returns403]`.
    - `apps/services/versioning-service/tests/branch_state_test.rs` — `[BranchState]_[RefFeatureBranch]_[ReturnsTriplesForBranchHead]`; `[BranchState]_[RefMain]_[ReturnsMaterializedMainTriples]`; `[BranchState]_[UnknownRef]_[Returns404]`.
  - Workflow: read current handler/repository sources first and derive expectations from them (status codes, payload shapes); add `// Validates: REQ-FR-api.contract.write-path-invariant` / `// Validates: BR-integrity.branch-protection` annotations. Run `cargo test` in `apps/services/versioning-service` to confirm RED before implementation.
  - Logging requirements: tests capture structured logs where relevant (e.g., assert WARN on rejected protected write); no sleep-based assertions; deterministic fixtures.
  - DoD: new tests fail for the expected missing behavior (RED), compile with existing helpers; no production code changed; BDD naming applied; TQS ≥ bronze for test files.
  - Specs: `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`), `BR-action.merge-request-workflow` (`specs/business-rules/BR-action.merge-request-workflow.yaml`), `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`), `US-git.branches.create-merge` (`specs/user-stories/US-git.branches.create-merge.feature`).

- [ ] **Task 6: Implement protected branch rules and commit/merge protection** (depends on Tasks 2, 5)
  - Files:
    - `apps/services/versioning-service/src/repositories/branch_repo.rs` — protect rule lookup by `(ontology_id, branch name pattern)`; branch create sets `is_protected = (name == 'main' || matches rule)` and `base_commit_id` so a newly created ontology's `main` is protected even before any rule row exists; `merge_branches` must not accept client-supplied `allow_protected`; internal MR merge passes an explicit internal actor only; fork copies protected rules.
    - `apps/services/versioning-service/src/handlers/commit_handler.rs` + `src/repositories/commit_repo.rs` — reject commit creation when target branch is protected and caller is not the internal MR-merge actor (`403 VER-BRANCH-PROTECTED`); reject empty/foreign branch; log WARN with branch, ontology, actor.
    - `apps/services/versioning-service/src/handlers/branch_handler.rs` + `src/models/branch.rs` — remove `allow_protected` from public request model; legacy `POST /versioning/branches/merge` returns `410`/`501` planned with pointer to MR merge (or requires MR merge service path only); create/list/get return `is_protected`, `base_commit_id`.
    - New `apps/services/versioning-service/src/handlers/protected_branch_handler.rs` + route registration in `src/routes.rs` — `GET/POST /api/v1/projects/:pid/protected_branches`; validate project ↔ ontology mapping; pattern validation; Maintainer+ check delegated to gateway (service validates internal token/actor).
    - `apps/services/versioning-service/src/models/` — add `ProtectedBranchRule` model.
  - Logging requirements: `[versioning.protected]` INFO on rule create; WARN on rejected commit/delete/merge with ontology_id, branch, actor, reason; DEBUG on rule lookup; never log tokens.
  - DoD: Task 5 protection tests pass; existing merge/commit/branch tests updated for removed `allow_protected`; `cargo test` in versioning-service passes; migration from Task 2 exercised.
  - Specs: `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`), `BR-action.merge-request-workflow` (`specs/business-rules/BR-action.merge-request-workflow.yaml`), `REQ-FR-api.contract.write-path-invariant` F2 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-5 (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`).

- [ ] **Task 7: Materialize merged/rolled-back commits to Neo4j and fail closed** (depends on Tasks 2, 5, 6)
  - Files:
    - `apps/services/versioning-service/src/services/state_service.rs` — `materialize_main(ontology_id, commit_id)` via replay + `SyncClient::apply_state`; record `materialized_head_commit_id`/`materialized_at`; idempotent if already materialized; lock per ontology (`pg_advisory_xact_lock` keyed by ontology UUID) to serialize merge/rollback/fork materialization; remove silent `warn` on sync failure — return `VersionError::SyncFailed` (`502 VER-SYNC-FAILED`).
    - `apps/services/versioning-service/src/services/sync_client.rs` — call ontology-service internal state endpoint with `{ontology_id, commit_id, base_commit_id, triples}`; propagate errors; timeout 30 s; add `apply_state` helper.
    - `apps/services/versioning-service/src/repositories/branch_repo.rs` + `src/handlers/merge_request_handler.rs` — `merge_branches` currently owns its PG transaction (`branch_repo.rs:347-478`, `tx.commit`), so the handler cannot simply "rollback PG transaction" on sync failure. Refactor `BranchRepository::merge_branches` (and its trait/mocks) to accept a caller-controlled transaction or return a pending merge (merge commit + delta) so the handler can acquire the advisory lock, materialize via `materialize_main`, and commit PG only on success; alternatively implement an explicit compensating rollback under the same lock that deletes the merge commit and restores the target head. Include both files and the repository mocks in this task.
    - `apps/services/versioning-service/src/handlers/merge_request_handler.rs` — on merge: validate preconditions; lock; persist pending merge; call `materialize_main`; on sync failure leave target head unchanged and MR open, return `502 VER-SYNC-FAILED`; on success commit PG, trigger deploy and `mark_merged` with `merge_commit_id`; idempotent retry when commit already materialized.
    - `apps/services/versioning-service/src/handlers/commit_handler.rs` (`rollback_commit_handler`) — rollback on protected branch creates inverse commit and materializes; rollback on feature branch creates commit only.
    - `apps/services/versioning-service/src/handlers/fork_handler.rs` — fork copies protected rules and materializes target main.
  - Logging requirements: `[versioning.state]` INFO materialized commit {ontology_id, commit_id, branch, triples}; ERROR sync failure with status/body; DEBUG replay chain length/snapshot usage; WARN on stale materialized head mismatch.
  - DoD: Task 5 materialization/rollback tests pass; sync failure leaves MR open, branch head unchanged, returns 502; retry is idempotent; existing checkout/rollback/merge tests updated; `cargo test` passes.
  - Specs: `REQ-FR-api.contract.write-path-invariant` F4 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-data.model.versioning` (`specs/fun-req/REQ-FR-data.model.versioning.yaml`), `ADR-DES.DATA.storage-stack-strategy` (`specs/adr/ADR-DES.DATA.storage-stack-strategy.md`), `ADR-DES.API.write-path-invariant` (`specs/adr/ADR-DES.API.write-path-invariant.md`).

- [ ] **Task 8: Scope commits and branches by project and expose internal branch state by ref** (depends on Tasks 2, 5)
  - Files:
    - `apps/services/versioning-service/src/handlers/project_scoped_handler.rs` — validate `pid` against branch/commit ontology for `create_project_commit_handler`, `get_project_commit_handler`, `get_project_commit_diff_handler`, `create_project_branch_handler`, `list_project_commits_handler`, `list_project_branches_handler`, `get/delete_project_branch_handler`, entity history/blame; cross-project → `403 VER-PROJECT-MISMATCH`, unknown within project → 404; never leak foreign commit existence.
    - `apps/services/versioning-service/src/repositories/commit_repo.rs` — `ListCommitsParams` adds `ontology_id` filter; `list` always scopes by ontology through branches; optional `branch_id`/`ref`; no unscoped list on project route.
    - `apps/services/versioning-service/src/models/commit.rs` — add `ontology_id`/`branch_name` filter fields.
    - New internal route `GET /api/v1/internal/projects/:pid/repository/state?ref=<branch|commit>` in `src/routes.rs` + handler `src/handlers/state_read_handler.rs` — returns `{ref, commit_id, triples}` via delta replay/snapshot; 404 unknown ref; validate `X-Vedo-Internal-Token` (401/403 without valid token; shared env contract from Task 2; gateway sends the header from Task 16).
  - Logging requirements: `[versioning.scope]` WARN on project mismatch with pid, actual ontology, actor; DEBUG list filter params; INFO state read size/ref.
  - DoD: Task 5 scoping/state tests pass; project-scoped commits return only project's history; branch state matches replay; `cargo test` passes.
  - Specs: `REQ-FR-api.contract.write-path-invariant` F5 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-4/AC-5 (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`), `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`).

- [ ] **Task 9: Enforce MR approval/merge preconditions in versioning-service (defense in depth)** (depends on Tasks 5, 6)
  - Files:
    - `apps/services/versioning-service/src/handlers/merge_request_handler.rs` — `approve`/`reviews`: reject author self-approval (`403 VER-MR-SELF-APPROVAL`); require approver role Maintainer+ from gateway-verified header (`X-User-Roles`); `merge`: reject author merge, require Maintainer+ actor header, require checks passed and approvals ≥ required; `update state_event=merge` must not bypass merge preconditions (route through merge service or reject); `merge_branches(..., allow_protected: true)` only from internal MR merge path. `resolve_author` must not prefer client-supplied body `author_id`/`author_name` over gateway-verified `X-User-Id`/`X-User-Name` for authenticated requests; ignore body author fields and add spoof negative tests.
    - `apps/services/versioning-service/src/handlers/merge_request_handler.rs` unit tests embedded or `tests/merge_request_approval_roles_test.rs` — role/self-approval/author-merge negative cases and `[SpoofedBodyAuthor]_[MRApprove]_[RecordsAuthenticatedUser]`.
  - Logging requirements: `[versioning.mr]` INFO merge/approve with mr iid, project, actor, role; WARN rejected self-approval/author merge/insufficient role with reasons.
  - DoD: Task 5 MR role tests pass; existing merge_request_validation tests pass; no client path can merge into protected branch without Maintainer+ non-author approval.
  - Specs: `BR-action.merge-request-workflow` (`specs/business-rules/BR-action.merge-request-workflow.yaml`), `REQ-FR-api.contract.write-path-invariant` F4 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `US-team.reviews.approve` (`specs/user-stories/US-team.reviews.approve.feature`), `REQ-FR-ui.experience.review-decisions` (`specs/fun-req/REQ-FR-ui.experience.review-decisions.yaml`).

**Phase 1 DoD**
- Verifies `REQ-FR-api.contract.write-path-invariant` AC-2/AC-4/AC-5, `REQ-FR-data.model.versioning` new AC, `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-4/AC-5, `BR-integrity.branch-protection`, `BR-action.merge-request-workflow`.
- `cargo test` in `apps/services/versioning-service` passes including all new tests; migration applies; sync failure test returns 502 and leaves state consistent.
- Commit the phase changes after these criteria pass using Commit 2 in `## Commit Plan`: `feat(versioning): enforce protected branches and materialize merged commits`.

---

### Phase 2 — ontology-service: Ref-Required Writes, No Direct Writes, Branch Reads

**Spec clarification:** Verify `REQ-FR-api.contract.write-path-invariant` F1–F3/F5, `BR-integrity.write-path-invariant`, `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-3, `US-git.branches.create-switch` scenario 2. This phase owns `apps/services/ontology-service/**` (and document-extractor caller alignment in Task 12); no versioning/gateway/auth edits.

- [ ] **Task 10: Write failing ontology-service tests first (ref required, no direct writes, branch reads, export)** (depends on Task 2)
  - Files (new/updated tests):
    - `apps/services/ontology-service/tests/write_path_invariant_test.rs` — `[WriteWithoutRef]_[CreateClass]_[Returns400RefRequired]`; `[WriteToProtectedMain]_[CreateClass]_[Returns403BranchProtected]`; `[WriteToFeatureBranch]_[CreateClass]_[RecordsCommitAndDoesNotTouchNeo4j]`; `[ImportReplace]_[NoRef]_[Returns400RefRequired]`; `[ImportReplace]_[FeatureBranchRef]_[RecordsSingleCommitWithoutNeo4jWrite]`; `[ImportStrategyVersion]_[Request]_[Returns400UnsupportedStrategy]`; `[ApplySequenceGrpc]_[BranchProvided]_[RecordsCommitWithoutNeo4jWrite]`; `[ApplySequenceGrpc]_[ProtectedBranch]_[ReturnsPermissionDenied]`; `[VersionedExport]_[BranchRef]_[ReturnsTriplesAndDoesNotMutateNeo4j]`.
    - `apps/services/ontology-service/tests/branch_read_test.rs` — `[ReadClasses]_[RefFeatureBranch]_[ReturnsBranchHeadStateFromVersioning]`; `[ReadClasses]_[NoRef]_[ReturnsMainMaterializedState]`; `[ReadGraph]_[RefFeatureBranch]_[ReturnsBranchState]`; `[ReadWithRef]_[VersioningUnavailable]_[Returns503NotStaleMain]`.
    - `apps/services/ontology-service/src/mutations.rs` unit tests — extend `should_not_call_neo4j_writes_from_http_mutation_handlers` to cover gRPC ApplySequence, legacy import service, export service; add `should_require_explicit_ref_for_all_mutation_handlers`.
  - Workflow: read handlers first and derive status/shape; annotate `// Validates: REQ-FR-api.contract.write-path-invariant`, `// Validates: BR-integrity.write-path-invariant`. Run `cargo test` in ontology-service for RED.
  - Logging requirements: tests assert WARN on rejected ref/protected write where applicable; no sleeps.
  - DoD: new tests fail RED for missing behavior; compile; BDD naming; TQS ≥ bronze.
  - Specs: `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `BR-integrity.write-path-invariant` (`specs/business-rules/BR-integrity.write-path-invariant.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`).

- [ ] **Task 11: Require explicit `ref` on writes and reject protected-branch writes** (depends on Tasks 2, 6, 8, 10)
  - Files:
    - `apps/services/ontology-service/src/mutations.rs` — `MutationParams::branch_name()` returns `Result<String, MutationError>`; missing `ref`/`branch` → `400 REF_REQUIRED` (no `main` default); map versioning `403 VER-BRANCH-PROTECTED` to ontology-service 403 with code; map versioning unavailable to 503. Author identity for HTTP writes comes only from gateway-verified `X-User-Id`/`X-User-Name` (or internal actor); ignore client-supplied `author_id`/`author_name` query params and add `[SpoofedAuthorQuery]_[CreateClass]_[RecordsAuthenticatedUser]`.
    - `apps/services/ontology-service/src/versioning_client.rs:57-235` — migrate `record_commit`/`ensure_branch` from legacy `POST /api/v1/versioning/commits` and `POST /api/v1/versioning/branches` to project-scoped `POST /api/v1/projects/{ontology_id}/repository/commits|branches` (project validation lands in Task 8); update the mocked HTTP tests in the same file (`versioning_client.rs:437+`) and remove legacy endpoint fallbacks.
    - `apps/services/ontology-service/src/classes.rs`, `properties.rs`, `individuals.rs`, `annotations.rs`, `handlers/import_handler.rs` — propagate `REF_REQUIRED`/`BRANCH_PROTECTED` errors; no entity creation on failed commit; log WARN with endpoint, ontology, ref, actor.
    - Existing tests (`tests/class_integration_test.rs`, `individual_integration_test.rs`, `property_integration_test.rs`, `annotation_endpoint_test.rs`, `import_export_integration_test.rs`, `branch_reference_validation_test.rs`) — add explicit `?ref=` to valid writes; replace `// NOTE: violates ADR-DES.API.write-path-invariant` headers with references to the new tests; remove permissive assertions.
  - Logging requirements: `[ontology.mutation]` DEBUG request parse (ontology, ref, entity); INFO commit recorded {commit_id, branch}; WARN rejected missing ref/protected branch; ERROR versioning failure with code/body.
  - DoD: Task 10 ref/protected tests pass; all existing ontology-service tests pass with explicit ref; `versioning_client.rs` tests assert project-scoped commit/branch endpoints and no legacy fallback; no handler defaults to `main`.
  - Specs: `REQ-FR-api.contract.write-path-invariant` F2 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`), `REQ-FR-ui.experience.commit-propose-changes` AC-2 (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`).

- [ ] **Task 12: Remove remaining direct Neo4j write paths (ApplySequence, legacy import, export side effects)** (depends on Tasks 8, 11)
  - Files:
    - `apps/services/ontology-service/src/services/apply_sequence.rs` — replace Neo4j transaction with delta construction + `VersioningClient::record_commit` for `branch_id`; require non-empty `branch_id` (invalid argument/REF_REQUIRED); reject protected branch via versioning error; return real commit id (no synthetic `commit-…`); keep `source_file` attachment behavior if applicable.
    - `apps/services/ontology-service/src/services/import_service.rs` — delete `import_with_strategy`, `process_import`, `clear_ontology` direct-write methods and their tests; keep `build_import_delta`/parse; `strategy=version` returns `400 UNSUPPORTED_IMPORT_STRATEGY`; `replace`/`merge` only via `record_commit`.
    - `apps/services/ontology-service/src/services/export_service.rs` + `src/handlers/export_handler.rs` — remove checkout/switch side effects; versioned export reads branch/commit state from the versioning internal state endpoint (Task 8) and serializes without mutating Neo4j; main export reads Neo4j.
    - `apps/services/document-extractor/api/routes.py:64` + `sequence/model.py:33` — remove the `branch_id="main"` default; require explicit `branch_id` (400/validation error when absent) and never accept `main` for ApplySequence.
    - `apps/services/frontend/src/api/extraction.ts:34-39,131-140`, `composables/useApplySequence.ts:55-78` (`executeApply` lacks a branch parameter), `components/ontology/ApplySequenceButton.vue:98` and `ApplySequenceButton.spec.ts:89,112,133,147` — add `branchId` to `ApplySequenceOptions` and `executeApply(..., branchId)`, send `branch_id` in the `/apply` payload from the current/proposal branch, pass the branch prop from the Workspace/import context, and update the extraction/apply tests; `apps/services/document-extractor/grpc_client/ontology.py` keeps forwarding `branch_id` and its tests cover missing/`main` rejection.
  - Logging requirements: `[ontology.apply_sequence]` INFO commit {branch, commit_id, steps}; `[ontology.import]` INFO strategy/ref/commit; WARN unsupported strategy; `[ontology.export]` DEBUG ref/commit; no Neo4j write logs on these paths.
  - DoD: Task 10 no-direct-write/import/export/ApplySequence tests pass; source-text invariant test passes; document-extractor tests pass; `cargo test` ontology-service passes.
  - Specs: `BR-integrity.write-path-invariant` (`specs/business-rules/BR-integrity.write-path-invariant.yaml`), `ADR-DES.API.write-path-invariant` (`specs/adr/ADR-DES.API.write-path-invariant.md`), `REQ-FR-api.contract.write-path-invariant` F1/F3 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`).

- [ ] **Task 13: Branch-aware reads by `ref`, idempotent materialization endpoint** (depends on Tasks 8, 12)
  - Files:
    - `apps/services/ontology-service/src/versioning_client.rs` — add `get_branch_state(ontology_id, ref)` calling versioning internal state endpoint; propagate 404/503; cache-free.
    - `apps/services/ontology-service/src/lib.rs` + read handlers (`classes.rs`, `properties.rs`, `individuals.rs`, graph/GraphQL/abox handlers) — accept `ref`/`branch` query param: absent or `main` reads Neo4j materialized state; non-main calls versioning state and builds the response from triples; versioning unavailable → 503 `VERSIONING_UNAVAILABLE` (never silently fall back to main).
    - `apps/services/ontology-service/src/handlers/state_handler.rs` — internal `POST /api/v1/internal/ontologies/:id/state` accepts `{ontology_id, commit_id, base_commit_id, triples}`; idempotent by `commit_id`; reject stale `base_commit_id` with 409; apply full state atomically (`DETACH DELETE` + rebuild in one transaction); return `{materialized_commit_id}`; validate `X-Vedo-Internal-Token` on the `/api/v1/internal/*` router (`src/lib.rs:222-229`, 401/403 without token).
  - Logging requirements: `[ontology.read]` DEBUG ref resolution {ontology, ref, source: main|versioning}; INFO materialize {ontology, commit_id, triples}; WARN stale base conflict; ERROR versioning state failure with status/body.
  - DoD: Task 10 branch-read tests pass (versioned export already covered by Task 12); main reads still from Neo4j; stale materialization returns 409; `cargo test` passes.
  - Specs: `REQ-FR-api.contract.write-path-invariant` F5 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `REQ-FR-data.model.versioning` (`specs/fun-req/REQ-FR-data.model.versioning.yaml`), `US-git.branches.create-switch` scenario 2 (`specs/user-stories/US-git.branches.create-switch.feature`), `ADR-DES.DATA.storage-stack-strategy` (`specs/adr/ADR-DES.DATA.storage-stack-strategy.md`).

**Phase 2 DoD**
- Verifies `REQ-FR-api.contract.write-path-invariant` AC-1/AC-2/AC-3/AC-5, `BR-integrity.write-path-invariant`, `US-git.branches.create-switch` scenario 2.
- `cargo test` in ontology-service passes; source-text invariant test proves no HTTP/gRPC/import/export handler writes Neo4j directly; document-extractor tests pass.
- Commit the phase changes after these criteria pass using Commit 3 in `## Commit Plan`: `refactor(ontology): route writes through versioning and read branches by ref`.

---

### Phase 3 — auth-service, Keycloak and api-gateway: Roles, Project Authorization, Header Integrity

**Spec clarification:** Verify `BR-auth.role-ladder`, `BR-integrity.branch-protection`, `BR-action.merge-request-workflow`, `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-5, `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests`, `REQ-NFR-security.functional-suitability.organization-access-model`, `VF11.2` publish gate. This phase owns `apps/services/auth-service/**`, `apps/services/api-gateway/**`, `deploy/keycloak/**`, `tests/security/**`, and `specs/qa/security/**` authorization tables.

- [ ] **Task 14: Write failing real-HTTP security negative tests first** (depends on Task 2; green after Tasks 15–16)
  - Files:
    - `tests/security/authorization/write_path_invariant_test.go` (new, integration-tagged against live gateway):
      - `[Guest]_[CreateClassInFeatureBranch]_[Returns403]`; `[Developer]_[CreateClassInFeatureBranch]_[Returns201AndCommit]`; `[Developer]_[CreateClassOnMain]_[Returns403BranchProtected]`; `[Owner]_[CreateClassOnMain]_[Returns403BranchProtected]`; `[Developer]_[MergeMR]_[Returns403]`; `[Maintainer]_[ApproveAndMergeOwnMR]_[Returns403SelfApproval]`; `[Maintainer]_[MergeOtherAuthorMR]_[Returns200AndMaterializes]`; `[OutsiderTenant]_[ReadProjectCommits]_[Returns403]`; `[ProjectACommit]_[ReadViaProjectB]_[Returns403]`; `[AgentToken]_[DirectCommitOrMerge]_[Returns403]`; `[LegacyEditorRole]_[CommitToMain]_[Returns403]`; `[Developer]_[PublishRelease]_[Returns403]`; `[Maintainer]_[PublishRelease]_[Allowed]`; `[SpoofedAuthorQuery]_[CreateClass]_[RecordsAuthenticatedUser]`; `[SpoofedBodyAuthor]_[MRApprove]_[RecordsAuthenticatedUser]`.
    - Update `tests/security/authorization/rbac_advanced_test.go` — TC-030 strict: direct commit to protected main returns 403 (remove permissive 201/202); TC-031 uses real `/api/v1/projects/{pid}/merge_requests/{iid}` path and real MR flow (remove hardcoded `test-omr-id` and hyphen path).
    - Update `tests/security/authorization/rbac_cross_tenant_bola_test.go` — add project-scoped repository/MR routes to cross-tenant checks.
    - `apps/services/api-gateway/auth/project_authorization_test.go` — table tests for endpoint-class required levels (read Guest+, content write Developer+, MR merge Maintainer+, protected_branches POST Maintainer+, approvals Maintainer+).
  - Workflow: read gateway routes/auth handlers and versioning error mapping first; tests must dispatch real HTTP requests (no mock assertions); BDD naming `[Condition]_[Action]_[ExpectedResult]`; `tests/security/authorization` is a separate Go module — run `cd tests/security/authorization && go test -tags=integration ./...` for RED.
  - Logging requirements: tests assert 403/400/409 and error code; no sleeps beyond polling helper.
  - DoD: new security tests fail RED (e.g., 201 instead of 403 for main write, 200 for developer merge); compile; TQS ≥ bronze.
  - Specs: `BR-auth.role-ladder` (`specs/business-rules/BR-auth.role-ladder.yaml`), `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`), `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.bola-bfla-negative-tests.yaml`), `REQ-FR-api.contract.rest-gitlab-alignment` AC-5 (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`).

- [ ] **Task 15: Align roles and Keycloak realm with the branch model**
  - Files:
    - `deploy/keycloak/vedo-core-realm.json` — canonical realm roles `owner`, `maintainer`, `developer`, `reporter`, `guest`, `service`, `admin` (remove `viewer`, `editor`, `reviewer` or keep as deprecated aliases mapped to canonical weights in gateway); remove `editor="write"` semantics; no `publisher` role (document publish = Maintainer+); keep agent client capability scopes and denied scopes.
    - `apps/services/auth-service/keycloak/realm-import.json` + `realm_test.go` — align with the compose realm (same role set, lowercase) or mark file as non-authoritative and update tests accordingly; remove divergence.
    - `apps/services/auth-service/org/types.go` — canonical role priority `Guest 1, Reporter 2, Developer 3, Maintainer 4, Owner 9`; keep legacy aliases `Viewer→Guest`, `Editor→Developer`, `Reviewer→Reporter` in normalization helper; ops roles unchanged.
    - `apps/services/auth-service/membership/resolver.go` — delete stale duplicate or replace with delegation to `org.ResolveMaxRole`; update/remove its tests.
    - `apps/services/auth-service/handler_token.go` — dev token fallback roles aligned (`Guest`/`Developer` or per fixture), no `Editor` write bypass.
    - `apps/services/api-gateway/auth/auth.go` — `AuthRole` constants include canonical roles + legacy aliases; `roleWeight` canonical mapping; keep `RoleWeightPublish = 2` (Maintainer+), document no separate publisher role.
    - `apps/services/auth-service/org/org_roles_test.go`, `apps/services/api-gateway/auth/role_ladder_test.go`, `role_weight_publish_test.go` — update tests.
  - Logging requirements: `[auth.role]` INFO role normalization mapping when legacy alias used; WARN unknown role; no tokens logged.
  - DoD: role tests pass; realm JSON validates; canonical roles resolve to expected weights; legacy `Editor`/`Viewer` tokens behave as Developer/Guest; publish gate still Maintainer+.
  - Specs: `BR-auth.role-ladder` (`specs/business-rules/BR-auth.role-ladder.yaml`), `BR-auth.publish-visibility-gate` (`specs/business-rules/BR-auth.publish-visibility-gate.yaml`), `VF11.2` (`specs/vision.md`), `REQ-NFR-security.functional-suitability.organization-access-model` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.organization-access-model.yaml`).

- [ ] **Task 16: Enforce project authorization, header integrity and endpoint routing in api-gateway** (depends on Tasks 6, 8, 12, 15)
  - Files:
    - `apps/services/api-gateway/routes.go` + `main.go` — apply `RequireObjectAccess` (or equivalent project middleware) to the routes that actually exist today: legacy `/ontologies/:id/{classes,properties,individuals,annotations,import,export}` (`routes.go:435-456`), `/projects/:id/abox/**`, `/projects/:id/repository/{commits,branches,entities}/**` (`routes.go:469-480`), `/projects/:id/merge_requests*`, `/projects/:id/protected_branches`, and global `/merge_requests` (filter/restrict to projects accessible to the caller). Project-scoped content aliases `/projects/:id/repository/classes|properties|individuals` do not exist yet — keep their creation in M10-B REST content migration and do not assume them here. Legacy `/versioning/**` has no project id in its path, so do not claim project middleware there: after the ontology-service client migration (Task 11/12), make the unscoped legacy write routes (`POST /versioning/commits`, `POST /versioning/branches`, `POST /versioning/branches/:id/switch`, `POST /versioning/commits/:id/checkout|rollback`, `POST /versioning/branches/merge`) return `501 x-vedo-status: planned`, and make the global `GET /versioning/commits` return `501` planned (or require project scope) so KI-105's global history leak is closed. Replace protected_branches 501 stubs with real proxy to versioning-service; make legacy `/versioning/branches/merge` and `/projects/:id/repository/branches/merge` return `501 x-vedo-status: planned` (MR merge is the only path); forward `ref` query on all read/write content routes (legacy `/ontologies/*` proxy must preserve `ref`); remove/strip client `allow_protected`; pass `ref` on project-scoped branch/commit/state reads.
    - `apps/services/api-gateway/auth/auth.go` + `main.go:104-128` path overrides — endpoint-class required role overrides: repository reads Guest+, content writes Developer+, MR create Developer+, MR approve/merge Maintainer+ (non-author enforced downstream), protected_branches GET Guest+/POST Maintainer+, branch create Developer+, branch delete Maintainer+, commits read Guest+; project membership inheritance via auth-service `CheckAccess`; machine capability enforcement (`write:direct`, `merge:self`, `publish:public` denied; namespace rules).
    - Gateway header/author integrity: strip incoming `X-User-Id`, `X-User-Name`, `X-User-Roles`, `X-Vedo-Actor` from client requests and overwrite with verified values after auth; override client-supplied `author_id`/`author_name` query and body fields on proxied ontology/MR writes with the authenticated user; add internal token header (`X-Vedo-Internal-Token`) to proxied requests; add `INTERNAL_API_TOKEN` to `deploy/docker-compose.yml`, `deploy/docker-compose.dev.yml`, `config/.env.dev`, `config/.env.test`, `config/.env.staging` for gateway↔versioning↔ontology; versioning-service and ontology-service validate internal token on `/api/v1/internal/*` and trust actor headers only when token valid.
    - `apps/services/api-gateway/handlers/object_auth.go` / `project_resolver.go` — ensure project id → ontology id mapping used consistently; list endpoints filter inaccessible projects.
    - `apps/services/api-gateway/handlers/validation_handler.go` — out of scope: leave the `/versioning/tags` empty stub unchanged (tags are M10-B); do not touch in M10-A.
  - Logging requirements: `[gateway.authz]` DEBUG path/method/required level; INFO denied with user/project/reason; WARN missing/invalid internal token; never log Authorization header.
  - DoD: Task 14 security tests pass; protected_branches proxy works; legacy unscoped write routes and global `GET /versioning/commits` return 501 planned; client-supplied actor headers/body/query author fields cannot spoof; direct calls to `/api/v1/internal/*` without `INTERNAL_API_TOKEN` are rejected; `go test ./...` in api-gateway passes.
  - Specs: `REQ-FR-api.contract.rest-gitlab-alignment` AC-1/AC-5/AC-6 (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`), `REQ-NFR-security.functional-suitability.organization-access-model` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.organization-access-model.yaml`), `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.bola-bfla-negative-tests.yaml`), `BR-integrity.branch-protection` (`specs/business-rules/BR-integrity.branch-protection.yaml`), `BR-action.merge-request-workflow` (`specs/business-rules/BR-action.merge-request-workflow.yaml`).

- [ ] **Task 17: Update OpenAPI contract tests and BOLA/BFLA authorization tables** (depends on Task 16)
  - Files:
    - `apps/services/api-gateway/openapi_contract_test.go` — assert new required `ref` parameters, error responses, protected_branches paths, branch fields, MR merge semantics; remove assertions expecting protected_branches 501 stubs.
    - `apps/services/api-gateway/planned_stubs_test.go` — remove protected_branches 501 expectations; add legacy merge 501 expectations.
    - `specs/qa/security/write-path-invariant.threat-model.yaml` and `specs/qa/security/bola-bfla.threat-model.yaml` — add endpoint rows: repository content writes (Developer+, branch-local), MR merge (Maintainer+, non-author), protected_branches POST (Maintainer+), commits read (Guest+), cross-project denial.
    - `apps/services/api-gateway/versioning_routes_test.go` — update project merge 501 and protected branches proxy assertions.
  - Logging requirements: none in tests beyond assertions.
  - DoD: `go test ./...` in api-gateway passes; OpenAPI contract tests green; `bash tools/scripts/check-openapi-drift.sh` passes; security tables reference all new endpoints; `specs` validators pass.
  - Specs: `REQ-FR-api.contract.rest-gitlab-alignment` AC-5/AC-6 (`specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml`), `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.bola-bfla-negative-tests.yaml`), `ADR-DES.API.rest-gitlab-alignment` (`specs/adr/ADR-DES.API.rest-gitlab-alignment.md`).

**Phase 3 DoD**
- Verifies `BR-auth.role-ladder`, `REQ-NFR-security.functional-suitability.organization-access-model`, `REQ-NFR-security.functional-suitability.bola-bfla-negative-tests`, `REQ-FR-api.contract.rest-gitlab-alignment` AC-5/AC-6, `BR-action.merge-request-workflow`.
- `go test ./...` in api-gateway and auth-service passes; all Task 14 security tests green against the dev stack; OpenAPI contract tests green.
- Commit the phase changes after these criteria pass using Commit 4 in `## Commit Plan`: `feat(auth): enforce project roles and write-path authorization`.

---

### Phase 4 — Frontend: Branch Management, Protected Main Flow, Project-Scoped History

**Spec clarification:** Verify Task 4 design contract and acceptance criteria: `US-git.branches.create-switch`, `US-git.branches.create-merge`, `REQ-FR-ui.experience.commit-propose-changes` F2/F6/AC-2/AC-3/AC-6, `REQ-FR-ui.experience.revision-context`, `REQ-FR-api.contract.write-path-invariant` F2/F5. This phase owns `apps/services/frontend/**` and `tests/e2e/**`; no backend edits.

- [ ] **Task 18: Update versioning API clients, locale keys and unit tests** (depends on Tasks 2, 4)
  - Files:
    - `apps/services/frontend/src/api/versioning.ts` — `BranchInfo` includes `isProtected`, `baseCommitId`; `listBranches(projectId, referenceBranchId?)`; `createBranch(projectId, {name, ref})` with `Idempotency-Key`; `listProtectedBranches`/`createProtectedBranch` real endpoints; `listCommits(projectId, branchId?, ...)` branch-scoped; error mapping for `REF_REQUIRED`, `VER-BRANCH-PROTECTED`, `VER-PROJECT-MISMATCH`, `VER-SYNC-FAILED`; `compareRevisions` uses project scope. Note `api/ontology.ts` already sends `ref` on mutations (`withQuery`), so keep it; extend `api/extraction.ts` (`ApplySequenceOptions` + `/apply` payload) with `branch_id` per Task 12.
    - `apps/services/frontend/src/api/merge-requests.ts` — header comment updated (endpoints implemented); merge/approve error mapping; no `allow_protected`.
    - `apps/services/frontend/src/locales/ru.json`, `en.json` — keys for branch create/switch/merge dialogs, protected badge, branch errors (duplicate, protected, ref required), active/default tabs, empty states, commit branch filter.
    - `apps/services/frontend/src/__tests__/api-clients.spec.ts`, `api-errors.spec.ts` — update for new endpoints/errors.
  - Logging requirements: existing `logUiEvent`/`logUiError` calls for branch/commit actions; no `console.log`.
  - DoD: unit tests pass; ru/en key parity tests pass; API client contract matches OpenAPI from Phase 0.
  - Specs: `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`), `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`), `US-git.branches.create-merge` (`specs/user-stories/US-git.branches.create-merge.feature`).

- [ ] **Task 19: Implement branch management, protected main flow and project-scoped history in UI** (depends on Tasks 4, 18)
  - Files:
    - `apps/services/frontend/src/pages/VersioningPage.vue` — fetch branches/commits scoped by project; branch list mapped with real `isProtected`; fix current `isProtected ? 'active' : 'default'` mapping (`VersioningPage.vue:451-457`) so `active` reflects the current working ref and `protected` is a separate badge; `currentBranch` from API (no `'main'` fallback except explicit); create branch dialog (name + source ref, duplicate/protected errors, invalidates branch/commits); switch branch updates revision context; merge action opens MR creation prefilled (source current branch, target protected main) or direct merge for non-protected target; commits tab sends `branch_id` filter server-side; empty/loading/error states.
    - `apps/services/frontend/src/components/organisms/BranchList.vue` — rows interactive: switch, merge, delete (disabled for protected), badges; accessible buttons/titles; emits wired in page.
    - `apps/services/frontend/src/components/organisms/CommitChangesDialog.vue` — ensure protected main proposal flow uses real `isProtected` from API, blocks direct commit, creates proposal branch + commit + MR; no regression for non-protected branch commit.
    - `apps/services/frontend/src/components/ontology/CreateClassDialog.vue:207`, `CreatePropertyDialog.vue:185`, `CreateIndividualDialog.vue:156` + `pages/OntologyWorkspace.vue:714-735` — add `ref`/branch prop to all three dialogs and pass `currentRef || workingBranch` from Workspace (matching `AnnotationDialog`'s existing `:ref-name`); include `ref` in create requests so Task 11's `REF_REQUIRED` does not break entity creation; update `OntologyApiContract.spec.ts` and dialog specs.
    - `apps/services/frontend/src/composables/useVersionContext.ts`, `components/organisms/RevisionContextSwitcher.vue` — refs from project branches; read-only banner for non-working ref; dirty-switch Commit/Discard confirmation; branch state reads via `?ref=` (no backend checkout).
    - `apps/services/frontend/src/pages/OntologyOverviewPage.vue` / dashboard recent commits — scoped to current project (no foreign commits).
    - `apps/services/frontend/src/__tests__/VersioningPage.spec.ts`, `VersioningTabs.spec.ts`, `VersioningPolish.spec.ts`, `CommitChangesDialog.spec.ts`, `useVersionContext.spec.ts`, `RevisionContextSwitcher.spec.ts`, new `BranchList.spec.ts`, `OntologyApiContract.spec.ts` — tests for all states/actions.
    - Run `pnpm -C apps/services/frontend manifest:generate` after component changes and `pnpm -C apps/services/frontend design:validate`.
  - Logging requirements: `logUiEvent` on branch create/switch/merge/commit attempts with project/branch; `logUiError` on API failures; no sensitive data.
  - DoD: all new/updated Vitest specs pass; `pnpm typecheck`, `pnpm exec biome ci .`, `pnpm design:validate`, `pnpm build` pass; protected main cannot be committed directly from UI; branch switch updates class tree to branch state.
  - Specs: `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`), `US-git.branches.create-merge` (`specs/user-stories/US-git.branches.create-merge.feature`), `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`), `REQ-FR-ui.experience.revision-context` (`specs/fun-req/REQ-FR-ui.experience.revision-context.yaml`), `REQ-FR-api.contract.write-path-invariant` F2/F5 (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`).

- [ ] **Task 20: Update and extend Playwright E2E coverage** (depends on Task 19)
  - Files:
    - `tests/e2e/specs/gui/flows/git.spec.ts` — un-skip and implement branch create/switch/merge flow with API mocks aligned to new endpoints; assert protected main proposal flow.
    - `tests/e2e/specs/gui/flows/review-workflow.spec.ts`, `specs/gui/smoke/versioning-tabs.spec.ts`, `specs/gui/smoke/merge-requests-page.spec.ts`, `specs/gui/flows/ontology-lifecycle.spec.ts` — update fixtures/mocks for protected branches, project-scoped commits, branch create/switch; remove stale 501 assumptions.
    - `tests/e2e/pages/versioning.page.ts`, `merge-requests.page.ts` — page objects for branch dialog/actions.
    - New `tests/e2e/specs/gui/flows/branch-protection.spec.ts` — developer/owner cannot commit to main from UI; proposal branch + MR flow creates MR; branch switch changes displayed classes; commits list contains no foreign-project commits.
    - `tests/e2e/specs/gui/flows/a11y.spec.ts` — ensure branch dialog/actions keyboard accessible (update if needed).
  - Logging requirements: E2E artifacts/screenshots on failure; no console errors allowed in new specs.
  - DoD: targeted Playwright specs pass against dev stack (`npx playwright test ...`); mocks match real API shapes; no skipped `git.spec.ts`; a11y checks pass.
  - Specs: `US-git.branches.create-switch` (`specs/user-stories/US-git.branches.create-switch.feature`), `US-git.branches.create-merge` (`specs/user-stories/US-git.branches.create-merge.feature`), `REQ-FR-ui.experience.commit-propose-changes` (`specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`), `REQ-NFR-ui.usability.design-system-consistency` (`specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`).

**Phase 4 DoD**
- Verifies `US-git.branches.create-switch` scenarios 1–6 (where applicable), `US-git.branches.create-merge`, `REQ-FR-ui.experience.commit-propose-changes` AC-2/AC-3/AC-6, `REQ-FR-api.contract.write-path-invariant` F2/F5.
- `pnpm test`, `pnpm typecheck`, `pnpm exec biome ci .`, `pnpm design:validate`, `pnpm build`, targeted Playwright specs pass.
- Commit the phase changes after these criteria pass using Commit 5 in `## Commit Plan`: `feat(ui): wire branch management and project-scoped history`.

---

### Phase 5 — Traceability, Documentation and Verification

**Spec clarification:** Verify all acceptance criteria from Phases 0–4 are met before closing known issues. This phase owns `specs/known-issues.md`, `specs/traceability.yaml`, `specs/index/**`, `specs/manifest.json`, `docs/**`, and verification reports.

- [ ] **Task 21: Update traceability.yaml and close the M10-A known issues** (depends on Tasks 1–20)
  - Files:
    - `specs/traceability.yaml` — add `vdo:TestSuite` entries for each new test file (versioning, ontology, gateway, security, frontend, e2e); add `vdo:validates` triples for each `// Validates:` annotation; remove stale triples for deleted/renamed tests (legacy ImportService tests, `membership/resolver_test.go` if deleted).
    - `specs/known-issues.md` — set `KI-002`, `KI-003`, `KI-004`, `KI-005`, `KI-006`, `KI-084`, `KI-105` status `fixed` with evidence sections (tests, commits, API behavior); add actualization notes with date 2027-01-02.
    - `specs/open-questions.md` — update `TBD-api1`/`TBD-auth4` decision notes if not already recorded in Task 1.
    - Regenerate `specs/manifest.json` and `specs/index/**` via validators (`build_manifest.py`, `build_index.py`, `validate_yaml.py`, `validate_markdown.py`); check drift gates.
  - Logging requirements: record artifact paths/sha256/index_state; no runtime logs.
  - DoD: traceability validator passes; all new tests are mapped; known issues closed only with real test evidence; `build_manifest.py --check` and `build_index.py --check` pass.
  - Specs: `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`), `specs/known-issues.md` KI-002/003/004/005/006/084/105, `specs/traceability.yaml`.

- [ ] **Task 22: Update OpenAPI, Antora documentation and operator runbook** (depends on Tasks 16, 17)
  - Files:
    - `apps/services/api-gateway/docs/openapi.json` — final sync with implemented routes/errors (no `allow_protected`, protected_branches real, ref required, MR merge materialization).
    - `docs/antora/developer-guide/modules/ROOT/pages/architecture.adoc` — document write-path invariant, materialized main, branch reads via ref, protected branch rules.
    - `docs/antora/developer-guide/modules/ROOT/pages/configuration.adoc` — document `INTERNAL_API_TOKEN` and branch-protection settings.
    - `docs/antora/user-guide/modules/ROOT/pages/versioning.adoc` — document create/switch/merge via MR, protected main proposal flow, error messages.
    - `docs/antora/integrator-guide/modules/ROOT/pages/api-reference.adoc` — `?ref` requirement, error codes `REF_REQUIRED`, `VER-BRANCH-PROTECTED`, `VER-PROJECT-MISMATCH`, `VER-SYNC-FAILED`, MR merge flow.
    - `docs/runbooks/operator-runbook.md` — add short operator note for materialization sync failure (`502 VER-SYNC-FAILED`, retry behavior, audit log).
  - Logging requirements: none (docs).
  - DoD: docs build (`cd docs/antora && npx antora antora-playbook.yml` if runnable) or markdown/link checks pass; OpenAPI contract tests and `bash tools/scripts/check-openapi-drift.sh` still green; docs checkpoint recorded.
  - Specs: `ADR-DES.API.write-path-invariant` (`specs/adr/ADR-DES.API.write-path-invariant.md`), `ADR-DES.API.rest-gitlab-alignment` (`specs/adr/ADR-DES.API.rest-gitlab-alignment.md`), `REQ-FR-api.contract.write-path-invariant` (`specs/fun-req/REQ-FR-api.contract.write-path-invariant.yaml`).

- [ ] **Task 23: Run full verification and record acceptance evidence** (depends on Tasks 21, 22)
  - Commands (run after the last edit, scoped to changed services plus gates):
    - `cargo test` in `apps/services/versioning-service` and `apps/services/ontology-service` (unit + integration where env allows; note integration requirements).
    - `go test ./...` in `apps/services/api-gateway`, `apps/services/auth-service`; `cd tests/security/authorization && go test -tags=integration ./...` against dev stack (the directory is a separate Go module).
    - `pytest` in `apps/services/document-extractor` (if changed).
    - `pnpm -C apps/services/frontend test`, `typecheck`, `exec biome ci .`, `design:validate`, `build`; targeted Playwright E2E.
    - `.venv/Scripts/python.exe scripts/ci/validate_yaml.py`, `validate_markdown.py`, `build_manifest.py --check`, `build_index.py --check`; `bash tools/scripts/check-openapi-drift.sh`.
  - DoD: all commands green or documented environment-only skips; acceptance criteria table below checked; no unresolved TODO/FIXME/debug leftovers in changed files; verification report includes exact commands/results.
  - Specs: all M10-A artifacts listed in Tasks 1–22.

**Phase 5 DoD**
- Verifies all acceptance criteria below and confirms `specs/known-issues.md` KI-002/003/004/005/006/084/105 closed with evidence.
- Full verification commands from Task 23 pass; `specs` drift gates and design validation green.
- Commit the phase changes after these criteria pass using Commit 6 in `## Commit Plan`: `docs: close M10-A known issues and update traceability`.

## Acceptance Criteria
- [ ] All tests pass: `cargo test` (versioning-service, ontology-service), `go test ./...` (api-gateway, auth-service), `pytest` (document-extractor if changed), `pnpm test` (frontend), targeted Playwright E2E, `cd tests/security/authorization && go test -tags=integration ./...` (live stack), `bash tools/scripts/check-openapi-drift.sh`.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0)
- [ ] No B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [ ] Traceability annotations present (`// Validates: REQ-...` / `// Validates: BR-...`) and `specs/traceability.yaml` updated with `vdo:TestSuite` + `vdo:validates` triples; `specs` validators and drift gates pass.
- [ ] No direct Neo4j writes remain in ontology-service HTTP/gRPC/import/export paths; source-text invariant test covers all handlers.
- [ ] Missing `ref` on any ontology write returns `400 REF_REQUIRED`; protected branch write returns `403 VER-BRANCH-PROTECTED` for every role including Owner.
- [ ] MR merge is the only path to advance a protected branch; merge materializes Neo4j or fails with `502 VER-SYNC-FAILED` leaving MR open and head unchanged; rollback creates an inverse commit and materializes.
- [ ] Branch reads with `?ref=` return branch head state without mutating main; project-scoped commits/branches/entity history are isolated (cross-project → `403 VER-PROJECT-MISMATCH`).
- [ ] Roles align to Owner/Maintainer/Developer/Reporter/Guest (legacy aliases normalized); publish gate = Maintainer+; no separate `publisher` role; Keycloak realm and auth-service role definitions are consistent.
- [ ] Existing project-scoped repository/MR/protected_branches routes and legacy `/ontologies/*` write aliases enforce project membership and endpoint-class roles; client-supplied actor headers/body/query author fields are overwritten; internal routes require `INTERNAL_API_TOKEN`; branch/ref is propagated by frontend create dialogs and document apply.
- [ ] Frontend branch management, protected main proposal flow, branch-scoped commits and project-scoped history work per `US-git.branches.create-switch`, `US-git.branches.create-merge`, `REQ-FR-ui.experience.commit-propose-changes`; `pnpm design:validate` passes.
- [ ] `specs/known-issues.md` KI-002, KI-003, KI-004, KI-005, KI-006, KI-084, KI-105 are `fixed` with evidence; `specs` manifest/index drift checks pass.
- [ ] OpenAPI (`apps/services/api-gateway/docs/openapi.json`), Antora docs and runbook reflect the new contract.
