# Implementation Plan: UI Review Workflow — GitHub/GitLab Patterns for VEDO Core

Branch: feature/sdd-spec-migration (current; no new branch created)
Intended implementation branch: feature/ui-github-gitlab-patterns (create/switch before `$aif-implement`)
Created: 2026-12-22

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M10: Collaboration & Review 1.0"
Rationale: The core of this plan delivers the MR review workflow, advanced Semantic Diff, approvals, branch protection UI, and review discussions/checks defined for M10; Phase 2 navigation surfaces (Overview, Releases) provide the UI entry points that later consume M11/M12 backend capabilities.

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary)

Goal:
- UI/UX rework based on GitHub/GitLab review patterns: revision context and read-only snapshots, commit/proposal branch dialog, Semantic Diff, Merge Request detail with Checks and approvals, Inbox, command palette, entity history, ontology overview, and Releases.

Constraints:
- Write-path invariant: no direct writes to ontology or protected branches; all mutations go through branch → commit → Merge Request (`BR-integrity.write-path-invariant`, `BR-integrity.branch-protection`, `BR-action.merge-request-workflow`).
- REST is GitLab-aligned and project-scoped (`/api/v1/projects/{pid}/...`, `?ref=`, iid-based MR, `/diffs`, `/protected_branches`, `/releases`).
- Frontend currently has no MR detail backend, approvals/checks backend, inbox/search/releases API, or entity-history endpoint. Gateway MR/release/protected-branch routes are `501 planned` stubs; frontend `merge-requests.ts` and `dashboard.ts` contain mocks.
- Design contract is authoritative: `design/tokens.json`, `design/manifest.json`, `design/gui-tree.yaml`; no `.pen` files.
- Accessibility target for MVP is WCAG 2.1 AA per `ADR-DES.UI.wcag-accessibility-strategy`; `design/UI-ACCEPTANCE.md` axe/WCAG 2.2 gate remains an engineering gate.

Decisions:
- Implement typed frontend API clients and explicit unavailable/loading/error/empty states; do not add permanent fake data in UI.
- Treat new FRs (`REQ-FR-ui.experience.revision-context`, `commit-propose-changes`, `semantic-diff-review`, `merge-request-detail`, `merge-request-checks`, `review-decisions`, `notification-inbox`, `command-palette`, `entity-history`, `ontology-overview`, `release-publishing`) and ADR `ADR-DES.UI.merge-request-review-ui-strategy` as the acceptance contract.
- Do not modify `specs/` requirements/ADRs in this plan; only update `specs/traceability.yaml` for new test suites per `.ai-factory/RULES.md`.

Open questions / follow-ups:
- Backend MR lifecycle, approvals, checks, protected branches, releases, inbox, global search, and entity-history endpoints are not implemented; UI must handle 501/unavailable responses honestly.
- `merge-requests.ts` and `dashboard.ts` mocks must be replaced or isolated behind typed clients; existing tests that rely on mocks need updating.

## Preconditions and Decisions
- Working tree is dirty on `feature/sdd-spec-migration`; stay on the current branch for planning only. Before implementation, commit/stash unrelated changes and switch to `feature/ui-github-gitlab-patterns` so `$aif-implement` resolves this plan by branch stem.
- New FRs and ADR were added to `specs/` in the prior step and are `proposed` / `ПРЕДЛОЖЕНО`; do not change their status or content in this plan.
- `design/gui-tree.yaml` uses `/ontology/:id/...` while `src/router/index.ts` uses `/project/:id/...` with `/ontology/...` aliases. Reconcile to project-scoped canonical routes first.
- Do not commit changes unless the user explicitly asks; the Commit Plan is a checkpoint guide.

## Design Contract Execution Rule
- `design/manifest.json` is generated from existing SFCs by `apps/services/frontend/scripts/component-manifest.mjs`; `pnpm gui-tree:validate` checks every `organisms`/`ui_kit` name against that manifest.
- Every task that creates or modifies a `.vue` file must run `pnpm manifest:generate` in the same task. If the component is core, add it to `CORE_COMPONENTS`/`CORE_STATES` in `scripts/component-manifest.mjs`; if it is referenced from `design/gui-tree.yaml`, add it to `organisms`/`ui_kit` and `design/component-states.md` in the same task.
- Do not add new component names to `design/gui-tree.yaml` `organisms`/`ui_kit` before the SFC exists. Page/route entries may name planned components, but full validation succeeds once matching SFCs exist in the manifest.

## Specification Map
| Spec | Link | Implemented in |
|---|---|---|
| Design-system contract | [ADR-DES.UI.design-system-contract](../../specs/adr/ADR-DES.UI.design-system-contract.md), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml) | Tasks 1, 2, 23, 25 |
| Error presentation | [ADR-DES.UI.error-feedback-strategy](../../specs/adr/ADR-DES.UI.error-feedback-strategy.md) | Task 2A |
| GitLab REST alignment | [ADR-DES.API.rest-gitlab-alignment](../../specs/adr/ADR-DES.API.rest-gitlab-alignment.md), [REQ-FR-api.contract.rest-gitlab-alignment](../../specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml) | Tasks 3, 4, 12, 13, 21 |
| Version context / navigation state | [ADR-DES.UI.version-context-visibility-strategy](../../specs/adr/ADR-DES.UI.version-context-visibility-strategy.md), [ADR-DES.UI.navigation-state-strategy](../../specs/adr/ADR-DES.UI.navigation-state-strategy.md), [REQ-FR-data.model.versioning](../../specs/fun-req/REQ-FR-data.model.versioning.yaml) | Tasks 4, 6, 19 |
| Revision context / read-only snapshot | [REQ-FR-ui.experience.revision-context](../../specs/fun-req/REQ-FR-ui.experience.revision-context.yaml), [US-git.branches.create-switch](../../specs/user-stories/US-git.branches.create-switch.feature), [UC-git.branches.manage-branch-workflow](../../specs/use-cases/UC-git.branches.manage-branch-workflow.puml) | Tasks 6, 8 |
| Commit / proposal branch / MR | [REQ-FR-ui.experience.commit-propose-changes](../../specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml), [BR-action.merge-request-workflow](../../specs/business-rules/BR-action.merge-request-workflow.yaml), [BR-integrity.branch-protection](../../specs/business-rules/BR-integrity.branch-protection.yaml), [UC-git.commits.manage-commit-history](../../specs/use-cases/UC-git.commits.manage-commit-history.puml) | Tasks 7, 8 |
| Semantic Diff | [REQ-FR-ui.experience.semantic-diff-review](../../specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml), [REQ-FR-ui.experience.ontology-mental-model](../../specs/fun-req/REQ-FR-ui.experience.ontology-mental-model.yaml), [ADR-DES.PROCESS.merge-request-strategy](../../specs/adr/ADR-DES.PROCESS.merge-request-strategy.md), [UC-git.commits.compare-ontology-versions](../../specs/use-cases/UC-git.commits.compare-ontology-versions.puml) | Tasks 9, 10, 11 |
| Merge Request detail | [REQ-FR-ui.experience.merge-request-detail](../../specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml), [UC-team.reviews.review-merge-request](../../specs/use-cases/UC-team.reviews.review-merge-request.puml), [UC-team.comments.discuss-merge-request-changes](../../specs/use-cases/UC-team.comments.discuss-merge-request-changes.puml), [ADR-DES.UI.merge-request-review-ui-strategy](../../specs/adr/ADR-DES.UI.merge-request-review-ui-strategy.md) | Tasks 12, 15 |
| MR checks / validation | [REQ-FR-ui.experience.merge-request-checks](../../specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml), [REQ-FR-api.contract.validation-pr](../../specs/fun-req/REQ-FR-api.contract.validation-pr.yaml), [REQ-FR-ui.experience.validation-feedback](../../specs/fun-req/REQ-FR-ui.experience.validation-feedback.yaml) | Tasks 13, 15 |
| Review decisions / approvals | [REQ-FR-ui.experience.review-decisions](../../specs/fun-req/REQ-FR-ui.experience.review-decisions.yaml), [ADR-DES.SECURITY.gitlab-like-organization-model](../../specs/adr/ADR-DES.SECURITY.gitlab-like-organization-model.md), [US-team.reviews.approve](../../specs/user-stories/US-team.reviews.approve.feature) | Tasks 14, 15 |
| Inbox / notifications | [REQ-FR-ui.experience.notification-inbox](../../specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml), [US-team.comments.mention](../../specs/user-stories/US-team.comments.mention.feature) | Tasks 16, 18 |
| Command palette / search | [REQ-FR-ui.experience.command-palette](../../specs/fun-req/REQ-FR-ui.experience.command-palette.yaml), [US-a11y.search.fulltext-keyboard](../../specs/user-stories/US-a11y.search.fulltext-keyboard.feature), [UC-browse.search.search-ontology-elements](../../specs/use-cases/UC-browse.search.search-ontology-elements.puml) | Tasks 17, 18 |
| Entity history / blame | [REQ-FR-ui.experience.entity-history](../../specs/fun-req/REQ-FR-ui.experience.entity-history.yaml), [UC-git.commits.manage-commit-history](../../specs/use-cases/UC-git.commits.manage-commit-history.puml) | Tasks 19, 22 |
| Ontology overview | [REQ-FR-ui.experience.ontology-overview](../../specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml), [UC-org.projects.manage-project-lifecycle](../../specs/use-cases/UC-org.projects.manage-project-lifecycle.puml) | Tasks 20, 22 |
| Releases / publishing | [REQ-FR-ui.experience.release-publishing](../../specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml), [UC-io.publish.publish-ontology-snapshot](../../specs/use-cases/UC-io.publish.publish-ontology-snapshot.puml), [ADR-DES.INFRA.ontology-publishing](../../specs/adr/ADR-DES.INFRA.ontology-publishing.md), [ADR-DES.INFRA.publishing-extension](../../specs/adr/ADR-DES.INFRA.publishing-extension.md) | Tasks 21, 22 |
| Accessibility | [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [REQ-NFR-ui.usability.accessibility](../../specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml), [REQ-NFR-ui.usability.wcag-mvp-scenarios](../../specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md) | All phases |

## Scope
Phase 0: design contract, route alignment, typed API clients, version/navigation context, red test scaffolding.
Phase 1: revision context switcher + read-only snapshot; commit/proposal dialog.
Phase 2: Semantic Diff 2.0 (grouping, details, raw toggle, comments, Viewed, Create MR).
Phase 3: Merge Request detail page, Checks, review decisions/approvals, conflict integration.
Phase 4: Inbox/To-Do and command palette.
Phase 5: entity History/Blame, ontology Overview + onboarding checklist, Releases.
Phase 6: i18n, documentation, traceability, full verification.

## Out of Scope
- Backend service changes (API Gateway, Versioning, Commenting, Publisher, Auth) beyond typed frontend clients and unavailable states.
- CI/CD pipelines, issue boards, wiki, packages, snippets, stars/follows/sponsors.
- Fork/upstream sync, saved views, semantic CODEOWNERS, Pulse/Insights.
- Replacing the three-pane workspace or graph redesign.
- Creating `.pen` files or adding live references to `design/archive/pen/`.
- Editing `specs/` requirements/ADRs; only test traceability updates are allowed.

## Risks and Mitigations
| Risk | Mitigation |
|---|---|
| Backend MR/release/protected-branch endpoints return 501 | Typed clients with explicit `unavailable` state; UI shows disabled actions + explanation; E2E tests intercept REST responses for deterministic UI flows. |
| Existing mocks (`merge-requests.ts`, `dashboard.ts`) hide real contract gaps | Replace mocks with typed clients in Phase 0; update tests to mock modules explicitly; do not ship mock data as fallback. |
| Route drift between `gui-tree.yaml` and router breaks `gui-tree:validate` | Task 1 reconciles routes before any new page; all new routes added to both files in the same task. |
| Design tokens lack diff/checks surfaces, or raw values creep in | Task 2 adds semantic tokens in `design/tokens.json` and regenerates CSS; `token-lint`/`token-contrast` gate every phase. |
| Large `OntologyWorkspace.vue` grows further | Extract toolbar/revision/commit/history panels into dedicated organisms/composables; keep files below ~800 lines. |
| Accessibility regressions in custom dropdowns/dialogs/palette | ARIA listbox/combobox/dialog patterns, keyboard-only tests, axe gate, focus-return checks per task. |
| Existing tests assert old structure (tabs, MR cards, placeholders) | Update affected specs in the same phase as UI changes; never re-pin old behavior without spec basis. |
| Backend authorization not implemented yet | UI hides/blocks merge for Editor/Viewer and shows explanation; add backend negative authorization tests as M10 follow-up when endpoints exist. |

## Acceptance Criteria
- [ ] All frontend tests pass: `cd apps/services/frontend && pnpm test`
- [ ] Test Quality Score (TQS) ≥ bronze (6.0); no B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [ ] Traceability annotations present (`// Validates: REQ-...`) in new/changed tests
- [ ] `cd apps/services/frontend && pnpm design:validate` passes (`tokens:check`, `token-contrast`, `token-lint`, `manifest:check`, `gui-tree:validate`, `design:refs`)
- [ ] `cd apps/services/frontend && pnpm typecheck` passes
- [ ] `cd apps/services/frontend && pnpm lint:ci` passes
- [ ] `cd apps/services/frontend && pnpm build` passes
- [ ] Targeted Playwright GUI flows pass: revision/read-only, commit/proposal branch, semantic diff, MR detail/checks/approvals, inbox, command palette, entity history, overview, releases
- [ ] Design/a11y gates pass for new routes in dark and light: axe 0 critical/serious, keyboard-only paths, 320 CSS px/200% zoom, reduced-motion, high-contrast
- [ ] New routes/components are present in `design/gui-tree.yaml` and `design/manifest.json`; route paths are project-scoped and consistent with `router/index.ts`
- [ ] No raw hex/rgba, hardcoded font stacks, or new icon libraries; new UI strings use `useI18n` with `ru.json`/`en.json` parity
- [ ] Antora docs updated (`docs/antora/user-guide/modules/ROOT/pages/versioning.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/design-system.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc`)
- [ ] `specs/traceability.yaml` updated for new test suites and `specs` index revalidated/reindexed per SDD protocol
- [ ] No changes to requirement/ADR content in `specs/`; no `.pen` files created; no `.tmp` left in working tree

## Commit Plan
- **Commit 1** (after tasks 1–2): `docs(design): register review workflow routes and states`
- **Commit 2** (after tasks 2A–5): `feat(frontend): add review API clients and test scaffolding`
- **Commit 3** (after tasks 6–8): `feat(frontend): add revision context and commit proposal flow`
- **Commit 4** (after tasks 9–11): `feat(frontend): implement semantic diff review`
- **Commit 5** (after tasks 12–15): `feat(frontend): add merge request detail, checks and approvals`
- **Commit 6** (after tasks 16–18): `feat(frontend): add inbox and command palette`
- **Commit 7** (after tasks 19–22): `feat(frontend): add entity history, overview and releases`
- **Commit 8** (after tasks 23–25): `docs(frontend): update review workflow docs and traceability`

## Tasks

> Test-writing note for every task below: use BDD naming (`should <expected> when <condition>` for TypeScript/Vitest; `[Condition]_[Action]_[ExpectedResult]` for other languages). Avoid B1–B7 anti-patterns from `.ai-factory/rules/test-quality.md`; new tests must meet TQS ≥ bronze (6.0). Add `// Validates: REQ-...` annotations where a test maps to a requirement.

### Phase 0: Contract, foundations, and red tests

- [ ] Task 1: Reconcile `design/gui-tree.yaml` with project-scoped routes and register new pages
  - Files: `design/gui-tree.yaml`, `design/component-states.md`, `apps/services/frontend/scripts/validate-gui-tree.mjs` (only if route checks need updating)
  - Subtasks:
    1. Normalize existing ontology routes to `/project/:id/...` (keep `/ontology/:id/...` aliases in router if already supported) and remove `placeholder` for versioning `merge_requests`.
    2. Add page/route entries: `/project/:id/overview`, `/project/:id/merge_requests/:iid`, `/dashboard/inbox`, `/project/:id/releases` (and any agreed alias). Page entries may list planned components, but do not add new names to the `organisms`/`ui_kit` sections yet — `validate-gui-tree.mjs` checks those against `design/manifest.json`, which is generated from existing SFCs.
    3. Record required states (loading/empty/error/disabled/focus-visible) for planned core components in `design/component-states.md`; each component task creates its SFC, runs `pnpm manifest:generate`, adds the component to `gui-tree.yaml`/`component-states.md`, and updates `CORE_COMPONENTS`/`CORE_STATES` in `apps/services/frontend/scripts/component-manifest.mjs` when core.
    4. Verify no `.pen` references and run `cd apps/services/frontend && pnpm gui-tree:validate` after adding route/page entries.
  - Logging: emit `[design.gui-tree] {action, route, component, result}` in validation script logs if script logging exists; otherwise capture command output in task evidence. No production UI logs.
  - Specs: [ADR-DES.UI.design-system-contract](../../specs/adr/ADR-DES.UI.design-system-contract.md), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml).
  - DoD: `pnpm gui-tree:validate` green; route list in `gui-tree.yaml` matches `router/index.ts` plus the new routes; no organism/ui-kit entry references a missing SFC; no `.pen` references; `design/component-states.md` lists states for new core components.

- [ ] Task 2: Add semantic diff/check/inbox tokens and state styles (only where existing tokens are insufficient)
  - Files: `design/tokens.json`, `apps/services/frontend/src/styles/tokens.css` (generated via `pnpm tokens:generate`), `design/component-states.md`, `apps/services/frontend/scripts/token-lint.mjs` (only if new variable allowlist needed)
  - Subtasks:
    1. Inspect existing status tokens (`--status-success`, `--status-error`, `--status-warning`, surfaces) and determine whether added/removed/modified diff backgrounds and check statuses need new semantic tokens in dark, light, and highContrast.
    2. Add tokens in `design/tokens.json` only if needed; regenerate CSS with `pnpm tokens:generate`; never edit `tokens.css` manually.
    3. Document component states for diff groups, checks, inline threads, read-only banner, and command palette in `design/component-states.md`.
    4. Run `pnpm tokens:check`, `pnpm token-contrast`, `pnpm token-lint`.
  - Logging: capture generator output; add `[design.tokens] {action, added, mode}` to token generator only if it already logs; no runtime UI logs.
  - Specs: [ADR-DES.UI.design-system-contract](../../specs/adr/ADR-DES.UI.design-system-contract.md), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md).
  - DoD: `pnpm tokens:check`, `pnpm token-contrast`, and `pnpm token-lint` green; text contrast ≥4.5:1 and boundary/focus ≥3:1 in dark/light/highContrast; no raw hex/rgba or undefined CSS variables; component states documented.

- [ ] Task 2A: Add shared API error mapping and UI event logger
  - Files: new `apps/services/frontend/src/api/errors.ts`, `apps/services/frontend/src/utils/structured-logger.ts`, new `src/__tests__/api-errors.spec.ts`, logger tests (new or existing)
  - Subtasks:
    1. Write unit tests (red) for `ApiError` mapping: HTTP 501, `x-vedo-status: planned`, network error, 401/403, and `isUnavailable`; use BDD naming and TQS ≥ bronze.
    2. Implement `ApiError`/`ApiUnavailableError` with `code`, `status`, `retryable`, `domainCode`; map Axios errors consistently for all API clients.
    3. Extend `structured-logger.ts` with `logUiEvent(event, data, level)` and `logApiEvent(module, operation, data)` structured JSON; reuse `useErrorPresentation.addError` for user-visible failures.
    4. Add tests for no secret/token logging and DEBUG suppression outside development.
  - Logging: all new API/UI events go through `logApiEvent`/`logUiEvent`; no ad-hoc console logging for new code; never log tokens, secrets, or raw comment text.
  - Specs: [ADR-DES.UI.error-feedback-strategy](../../specs/adr/ADR-DES.UI.error-feedback-strategy.md), [ADR-DES.API.rest-gitlab-alignment](../../specs/adr/ADR-DES.API.rest-gitlab-alignment.md).
  - DoD: `ApiError` maps 501/`x-vedo-status: planned`/network/401/403; `logUiEvent`/`logApiEvent` emit structured JSON without tokens/secrets; DEBUG suppressed outside dev; `useErrorPresentation` reused; tests green; no raw error objects leak to UI.

- [ ] Task 3: Add typed frontend API clients and remove permanent mocks for review surfaces (depends on Task 2A)
  - Files: `apps/services/frontend/src/api/versioning.ts`, `src/api/merge-requests.ts`, `src/api/validation.ts`, `src/api/comments.ts`, `src/api/ontology.ts`, `src/api/dashboard.ts`, new `src/api/inbox.ts`, new `src/api/search.ts`, new `src/api/releases.ts`, `src/App.vue` (graceful counter failure), tests `src/__tests__/MergeRequestsPage.spec.ts`, `src/__tests__/DashboardPage.spec.ts`, `src/__tests__/Navigation.spec.ts` (update in same task)
  - Subtasks:
    1. Write/extend unit tests for API error mapping and unavailable (`501`/`x-vedo-status: planned`) responses before implementation (BDD naming: `should <expected> when <condition>`; TQS ≥ bronze).
    2. Extend `versioning.ts` with project-scoped refs/compare/commit/branch helpers and `?ref=` support; keep existing exported signatures used by pages/tests.
    3. Replace `merge-requests.ts` mock with typed client methods for list/detail/create/update/merge/diffs/checks/reviews; keep `listMergeRequests` export compatible or update all consumers/tests in this task; map unavailable responses via Task 2A `ApiError`/`isUnavailable`.
    4. Add `inbox.ts`, `search.ts`, `releases.ts`; extend `validation.ts` for MR checks/rerun/history, `comments.ts` for thread resolve/unresolve, `ontology.ts` for overview metrics/entity history where contracts exist.
    5. Replace `dashboard.ts` mock with typed client or isolate mock behind test-only provider; keep `getDashboard` export compatible or update `App.vue`, `DashboardPage.spec.ts`, `Navigation.spec.ts`; `App.vue` must degrade to zero counters without crashing when the endpoint is unavailable.
    6. Route all API failures through Task 2A `logApiEvent` and `useErrorPresentation`; never log tokens or secrets.
  - Logging: `[api.<module>]` start/success/error with `operation`, `projectId`/`ontologyId`, `ref`, status, duration via `logApiEvent`; no PII/secrets.
  - Specs: [REQ-FR-api.contract.rest-gitlab-alignment](../../specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml), [ADR-DES.API.rest-gitlab-alignment](../../specs/adr/ADR-DES.API.rest-gitlab-alignment.md), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml).
  - DoD: unit tests green for unavailable/error/success mapping; `MergeRequestsPage.spec.ts`, `DashboardPage.spec.ts`, `Navigation.spec.ts` updated and green; pages compile with typed clients; no hardcoded MR/dashboard data in production path; `App.vue` renders zero counters on unavailable endpoint without crashing.

- [ ] Task 4: Extend version context and navigation state for refs, read-only snapshots, and deep links
  - Files: `apps/services/frontend/src/composables/useVersionContext.ts`, `src/composables/useNavigationState.ts`, `src/composables/useDraftState.ts`, `src/App.vue` (sidebar state source decision), `src/router/index.ts` (query/meta conventions only), tests `src/__tests__/useVersionContext.spec.ts` (new), `src/__tests__/Navigation.spec.ts` (if affected)
  - Subtasks:
    1. Write unit tests (red) for branch/tag/commit ref state, `isReadOnly` derived from non-HEAD ref, URL `?ref=` sync, dirty guard, and reset/return to working branch.
    2. Extend `useVersionContext` with `ref`, `refType`, `isReadOnly`, `workingBranch`, `loadRefs`, `selectRef`, `returnToBranch`, and URL/session synchronization per `ADR-DES.UI.version-context-visibility-strategy` and `ADR-DES.UI.navigation-state-strategy`; move metadata fetch from `/api/v1/ontologies/{id}` to the project-scoped `/api/v1/projects/{pid}` contract (or a compatibility wrapper that uses `pid`).
    3. Unify dirty-state with `useDraftState`: `useDraftState.hasUnsavedChanges` is the single source of truth; `useVersionContext.dirty` derives from it; do not clear draft on read-only view.
    4. Resolve duplicate sidebar state: either wire `App.vue` to `useNavigationState` or document why `localStorage` remains the single sidebar source; do not keep two competing persistence stores. Expose entity/ref navigation helpers for deep links (`?ref=...&entity=...`).
    5. Log context transitions: `[version-context] {action, ontologyId, fromRef, toRef, readOnly, dirty}` via Task 2A logger.
  - Logging: `[version-context]` DEBUG on load/select/return; WARN when dirty guard blocks switch; ERROR on ref load failure.
  - Specs: [ADR-DES.UI.version-context-visibility-strategy](../../specs/adr/ADR-DES.UI.version-context-visibility-strategy.md), [ADR-DES.UI.navigation-state-strategy](../../specs/adr/ADR-DES.UI.navigation-state-strategy.md), [REQ-FR-ui.experience.revision-context](../../specs/fun-req/REQ-FR-ui.experience.revision-context.yaml), [US-git.branches.create-switch](../../specs/user-stories/US-git.branches.create-switch.feature).
  - DoD: unit tests green; `?ref=` restore works; metadata fetch uses project-scoped contract; dirty state has one source (`useDraftState`); duplicate sidebar state resolved; no component imports context directly without provider/composable.

- [ ] Task 5: Add red E2E, visual, and a11y test scaffolding for the review flow
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (new), `tests/e2e/specs/gui/flows/versioning.spec.ts` (extend existing `git.spec.ts` if more appropriate), `tests/e2e/specs/design/pilot.spec.ts`, `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/pages/versioning.page.ts`, `tests/e2e/pages/merge-requests.page.ts`, new page objects as needed
  - Subtasks:
    1. Add Playwright route interception fixtures for project refs, commit creation, MR list/detail/diffs/checks/reviews, validation, inbox, search, entity history, overview, releases (deterministic JSON, no network dependency).
    2. Add red specs for Phase 1–5 core flows and negative cases: read-only snapshot blocks edit, dirty guard, protected main blocks direct commit, failed check blocks merge, stale approval reset, Editor/Viewer cannot merge, palette keyboard, inbox filters, entity permalink.
    3. Extend design/a11y specs to include new routes in dark/light; add 320px/reduced-motion/high-contrast checks.
    4. Use BDD naming and `// Validates: REQ-...` annotations; add traceability note for new test files (updated in Task 24).
  - Logging: E2E fixtures log `[e2e.review-fixture] {route, scenario}`; Playwright traces/screenshots on failure; no production logging.
  - Specs: [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [REQ-NFR-ui.usability.accessibility](../../specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml), [REQ-NFR-ui.usability.wcag-mvp-scenarios](../../specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: new tests exist and fail only because UI is missing; fixtures are deterministic with no network dependency; new routes included in design/a11y dark/light specs; 320px/reduced-motion/high-contrast checks present.

**Phase 0 DoD**
- `design/gui-tree.yaml` route/page entries match project-scoped `router/index.ts`; `pnpm gui-tree:validate` is green; no `.pen` references; no organism/ui-kit entry points to a missing SFC.
- Tokens and component states pass `pnpm tokens:check`, `pnpm token-contrast`, `pnpm token-lint`; no raw hex/rgba or undefined CSS variables.
- Shared `ApiError`/logging helpers and typed API clients exist; existing consumers/tests are updated; production UI has no permanent mock fallback and handles 501/unavailable honestly.
- Version context tests cover `?ref=` restore, read-only derivation, single dirty-state source, and dirty guard.
- Red E2E/design/a11y scaffolds are deterministic and fail only because the corresponding UI is not implemented yet.

### Phase 1: Revision context and commit/proposal flow

- [ ] Task 6: Implement `RevisionContextSwitcher`, read-only snapshot banner, and workspace toolbar extraction
  - Files: new `apps/services/frontend/src/components/organisms/RevisionContextSwitcher.vue`, `src/components/organisms/OntologyToolbar.vue`, `src/components/organisms/ClassTree.vue`, `src/components/organisms/PropertyPanel.vue`, `src/pages/OntologyWorkspace.vue`, `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/RevisionContextSwitcher.spec.ts`, update `src/__tests__/OntologyWorkspaceViews.spec.ts`
  - Subtasks:
    1. Write component unit tests (red): searchable refs list, current ref, dirty badge, select non-HEAD → read-only banner + disabled edit/save/publish, return to branch, keyboard listbox/option/Esc/focus return, dirty confirmation, no mutation request in read-only mode.
    2. Extract workspace toolbar into `OntologyToolbar` (or reuse existing component) with `RevisionContextSwitcher`; remove duplicated inline toolbar in `OntologyWorkspace.vue`.
    3. Gate every mutation entry point in read-only mode: create class/property/individual menu, AI import toggle/panel, Publish button, save/commit, `ClassTree` (`:readonly="isReadOnly"` instead of hardcoded `false`), PropertyPanel actions, and create/edit dialogs. Disable/hide with accessible explanation; close open dialogs when entering read-only.
    4. Wire `useVersionContext`/`useDraftState`; disable mutations in read-only mode and do not send mutation requests.
    5. Add i18n keys for both locales; log `[ui.revision-context] {action, ontologyId, ref, readOnly}` on select/return/guard via Task 2A logger.
  - Logging: `[ui.revision-context]` DEBUG select/return; WARN dirty guard; ERROR ref load.
  - Specs: [REQ-FR-ui.experience.revision-context](../../specs/fun-req/REQ-FR-ui.experience.revision-context.yaml), [ADR-DES.UI.version-context-visibility-strategy](../../specs/adr/ADR-DES.UI.version-context-visibility-strategy.md), [US-git.branches.create-switch](../../specs/user-stories/US-git.branches.create-switch.feature), [US-a11y.versioning.switch-branch](../../specs/user-stories/US-a11y.versioning.switch-branch.feature), [BR-integrity.branch-protection](../../specs/business-rules/BR-integrity.branch-protection.yaml).
  - DoD: unit tests green; workspace toolbar shows switcher; non-HEAD ref renders banner and blocks all mutation entry points (create menu, AI import, publish, save/commit, PropertyPanel, dialogs); `ClassTree` receives `:readonly="isReadOnly"`; no mutation request emitted; keyboard/ARIA verified; `OntologyWorkspaceViews.spec.ts` updated.

- [ ] Task 7: Implement `CommitChangesDialog`, Save flow, protected branch guard, and proposal branch/MR creation
  - Files: new `src/components/organisms/CommitChangesDialog.vue`, `src/pages/OntologyWorkspace.vue`, `src/composables/useDraftState.ts`, `src/api/versioning.ts`, `src/api/merge-requests.ts`, `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/CommitChangesDialog.spec.ts`, update `src/__tests__/OntologyWorkspaceSave.spec.ts`
  - Subtasks:
    1. Write unit tests (red): required message, diff summary counts, commit vs proposal branch choice, Open MR checkbox, protected `main` disables direct commit, pre-commit validation blocking errors vs warnings, error preserves input, focus trap/Esc/focus return.
    2. Preserve draft persistence: current `handleSave()` calls `draftState.saveDraft()` (`PUT /ontologies/{id}/draft`); keep `useDraftState` autosave/draft save separate from commit. Define explicit UI split (e.g., "Save draft" vs "Commit changes" or Save opening dialog while draft remains persisted); do not lose draft on dialog cancel/error, and do not call commit without draft changes.
    3. Implement dialog with `Dialog.vue`/ui-kit; show semantic diff summary from `compareRevisions`/draft changes; disable submit until message present and not pending.
    4. Wire commit action in workspace to dialog; on confirm call typed API (`createCommit`, `createBranch`/`createMergeRequest` as applicable); handle unavailable/501 honestly; show toast with link to commit/MR.
    5. For protected branch `main` force proposal branch + MR; never send direct commit request.
    6. Log `[ui.commit-dialog] {action, ontologyId, branch, mode, result, errorCode}` via Task 2A logger.
  - Logging: `[ui.commit-dialog]` DEBUG open/submit; INFO success with commit/MR id; ERROR with domain error code.
  - Specs: [REQ-FR-ui.experience.commit-propose-changes](../../specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml), [BR-action.merge-request-workflow](../../specs/business-rules/BR-action.merge-request-workflow.yaml), [BR-integrity.branch-protection](../../specs/business-rules/BR-integrity.branch-protection.yaml), [UC-git.commits.manage-commit-history](../../specs/use-cases/UC-git.commits.manage-commit-history.puml), [REQ-FR-ui.experience.validation-feedback](../../specs/fun-req/REQ-FR-ui.experience.validation-feedback.yaml).
  - DoD: tests green; draft save and commit are distinct; draft is preserved on cancel/error; protected `main` shows only proposal branch + MR and sends no direct commit request; validation blocking/warnings behave per spec; success toast/link; focus trap/Esc/focus return; `OntologyWorkspaceSave.spec.ts` updated.

- [ ] Task 8: Phase 1 E2E and negative UI tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (revision/commit scenarios), `tests/e2e/pages/versioning.page.ts`, new page object/helpers if needed
  - Subtasks:
    1. Add E2E scenarios with route interception: switch branch/tag/commit, read-only banner, return to branch, dirty guard, save → dialog → proposal branch → MR.
    2. Add negative assertions: no mutation request on read-only ref; no direct commit request on protected `main`; Editor/Viewer disabled state where role data is mocked.
    3. Capture screenshots/trace on failure; annotate `// Validates: REQ-FR-ui.experience.revision-context`, `REQ-FR-ui.experience.commit-propose-changes`.
  - Logging: `[e2e.review-workflow]` scenario start/finish; traces on failure.
  - Specs: [REQ-FR-ui.experience.revision-context](../../specs/fun-req/REQ-FR-ui.experience.revision-context.yaml), [REQ-FR-ui.experience.commit-propose-changes](../../specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml), [BR-integrity.branch-protection](../../specs/business-rules/BR-integrity.branch-protection.yaml), [US-git.branches.create-switch](../../specs/user-stories/US-git.branches.create-switch.feature).
  - DoD: Phase 1 E2E green; negative tests fail if read-only or protected-branch guard is removed; no mutation request on read-only ref; no direct commit request on `main`; `// Validates:` annotations present.

**Phase 1 DoD**
- `REQ-FR-ui.experience.revision-context` acceptance criteria are met: searchable refs, read-only snapshot banner, disabled mutation entry points, no mutation requests, dirty confirmation, keyboard/ARIA, `?ref=` restore.
- `REQ-FR-ui.experience.commit-propose-changes` acceptance criteria are met: commit message/summary, draft persistence distinct from commit, protected `main` forces proposal branch + MR, validation blocking/preview, error preserves input, toast/link, focus trap.
- Phase 1 unit and E2E tests are green; negative tests fail if read-only/protected-branch guard is removed; `OntologyWorkspaceViews.spec.ts` and `OntologyWorkspaceSave.spec.ts` updated.

### Phase 2: Semantic Diff 2.0

- [ ] Task 9: Implement `SemanticDiffView` grouping, entity tree, details, stats, filters, and raw toggle
  - Files: new `src/components/organisms/SemanticDiffView.vue`, new subcomponents under `src/components/organisms/diff/` if needed (`DiffEntityTree.vue`, `DiffEntityDetail.vue`), evolve `src/components/organisms/DiffView.vue` (compat props), `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/SemanticDiffView.spec.ts`, update `src/__tests__/VersioningPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): grouping by Classes/Properties/Individuals/Axioms, counts added/removed/modified, entity search, base/target swap, filter conflicts/errors, semantic/raw toggle, loading/empty/error/disabled states, presentation metadata icons/labels.
    2. Implement component using typed diff data; keep raw diff secondary; ensure status not conveyed by color alone.
    3. Use tokens for diff colors; no raw hex/rgba.
    4. Log `[ui.semantic-diff] {action, baseRef, targetRef, groups, totalChanges, mode}` on load/filter/toggle.
  - Logging: `[ui.semantic-diff]` DEBUG load/swap/filter/toggle; ERROR diff load.
  - Specs: [REQ-FR-ui.experience.semantic-diff-review](../../specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml), [REQ-FR-ui.experience.ontology-mental-model](../../specs/fun-req/REQ-FR-ui.experience.ontology-mental-model.yaml), [ADR-DES.PROCESS.merge-request-strategy](../../specs/adr/ADR-DES.PROCESS.merge-request-strategy.md), [UC-git.commits.compare-ontology-versions](../../specs/use-cases/UC-git.commits.compare-ontology-versions.puml).
  - DoD: unit tests green; grouping by Classes/Properties/Individuals/Axioms, counts, IRI/label/details, search, filters, swap, semantic/raw toggle all covered; Compare tab uses new view; old `DiffView` consumers remain compatible; status not color-only; no raw hex/rgba.

- [ ] Task 10: Add inline comments, Viewed state, Create MR CTA, and wire Compare/commit filters/MR Changes
  - Files: `src/components/organisms/SemanticDiffView.vue`, new `src/components/organisms/diff/DiffCommentThread.vue`, `src/api/comments.ts`, `src/api/merge-requests.ts`, `src/pages/VersioningPage.vue`, `src/components/organisms/PropertyPanel.vue` (if comment entry), locales, tests `src/__tests__/SemanticDiffView.spec.ts` (extend), `src/__tests__/VersioningPage.spec.ts`, `src/__tests__/VersioningTabs.spec.ts`
  - Subtasks:
    1. Extend tests (red) for inline comment add/reply/resolve, Viewed checkbox persistence per MR/compare session, Create MR CTA from Compare, commit filter wiring, and keyboard navigation.
    2. Implement comment thread UI anchored to changed entity/axiom; call typed comments API; handle unavailable state.
    3. Persist Viewed state locally per MR id (with API hook when available); reset when MR changes.
    4. Wire `VersioningPage` Compare tab to real `compareRevisions` + commit options, add Create MR CTA, replace placeholder merge_requests view with navigation/embedded list as appropriate; wire or explicitly disable the static branch/author/search filter row with accessible explanation and update tests.
    5. Log `[ui.semantic-diff]` comment/viewed/create-mr actions with ids (no comment text in logs) via Task 2A logger.
  - Logging: `[ui.semantic-diff]` DEBUG actions; INFO Create MR click; ERROR API.
  - Specs: [REQ-FR-ui.experience.semantic-diff-review](../../specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml), [UC-team.comments.discuss-merge-request-changes](../../specs/use-cases/UC-team.comments.discuss-merge-request-changes.puml), [UC-git.commits.compare-ontology-versions](../../specs/use-cases/UC-git.commits.compare-ontology-versions.puml), [ADR-DES.PROCESS.merge-request-strategy](../../specs/adr/ADR-DES.PROCESS.merge-request-strategy.md).
  - DoD: tests green; inline comment add/reply/resolve works; Viewed persists per MR/compare session; Compare CTA works; Compare tab no longer empty; static commit filters wired or explicitly disabled with accessible explanation; `VersioningPage.spec.ts`/`VersioningTabs.spec.ts` updated.

- [ ] Task 11: Phase 2 E2E and a11y tests for Semantic Diff
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (diff scenarios), `tests/e2e/specs/design/a11y.spec.ts`
  - Subtasks:
    1. E2E: open compare with mocked diff, assert groups/counts, swap, filter, raw toggle, add comment + resolve, Viewed persists, Create MR CTA.
    2. Keyboard-only navigation of entity tree and inline thread; axe checks in dark/light.
    3. Annotate `// Validates: REQ-FR-ui.experience.semantic-diff-review`.
  - Logging: E2E scenario logs/traces only.
  - Specs: [REQ-FR-ui.experience.semantic-diff-review](../../specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: Phase 2 E2E and a11y checks green in dark/light; keyboard-only tree/thread navigation passes; axe critical/serious = 0; 320px reflow and status-not-color-only verified.

**Phase 2 DoD**
- `REQ-FR-ui.experience.semantic-diff-review` acceptance criteria are met: entity-type grouping, counts, entity details/IRI, filters/swap, semantic/raw toggle, inline comments/resolve, Viewed persistence, Create MR CTA.
- Compare tab uses real `compareRevisions`; static commit filters are wired or explicitly disabled; `VersioningPage.spec.ts`/`VersioningTabs.spec.ts` updated.
- Phase 2 unit, E2E, keyboard-only, and axe checks are green in dark/light; status is never conveyed by color alone.

### Phase 3: Merge Request detail, Checks, approvals

- [ ] Task 12: Add `MergeRequestDetailPage` route, header, tabs, metadata, timeline, merge box, and list navigation (depends on Tasks 9 and 10)
  - Files: new `src/pages/MergeRequestDetailPage.vue`, new `src/components/organisms/MergeRequestHeader.vue`, `MergeRequestSidebar.vue`, `MergeRequestTimeline.vue`, `src/router/index.ts` (route meta `requiresAuth` + `/ontology/:id/merge_requests/:iid` alias), `src/pages/MergeRequestsPage.vue`, `src/components/organisms/MergeRequests.vue`, `MergeRequestCard.vue`, `src/components/organisms/CommentsThread.vue`/`CommentItem.vue` (resolve/unresolve extension), `src/api/merge-requests.ts`, `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/MergeRequestDetailPage.spec.ts`, update `src/__tests__/MergeRequestsPage.spec.ts`, `src/__tests__/VersioningPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): route `/project/:id/merge_requests/:iid` with `meta.requiresAuth` and alias, header state badge/author/reviewers/branches, tabs Conversation/Commits/Changes/Checks, metadata rail, timeline, merge box blocked reason, conflict link, project selector behavior, list item navigation, real MR rows, empty/loading/error states.
    2. Implement page and subcomponents using existing ui-kit/Dialog/Tab/Badge; use `SemanticDiffView` for Changes; integrate `ConflictResolver` link/action.
    3. Update `MergeRequestsPage`/`MergeRequests`/`MergeRequestCard`: render real MR rows, compute section counts from data, remove hardcoded counts/emptyText-only cards; wire `mr-project-select` to a project-scoped list or hide it with explanation; remove `mr_coming_soon` placeholder in `VersioningPage`.
    4. Ensure comments/@mentions render in Conversation/timeline with links to comments; extend `CommentsThread`/`CommentItem` or add thread wrapper for resolve/unresolve; add i18n keys for both locales.
    5. Log `[ui.merge-request] {action, projectId, iid, tab, state}` on open/tab/merge click/error via Task 2A logger.
  - Logging: `[ui.merge-request]` DEBUG load/tab; INFO merge action; ERROR API with domain code.
  - Specs: [REQ-FR-ui.experience.merge-request-detail](../../specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml), [ADR-DES.UI.merge-request-review-ui-strategy](../../specs/adr/ADR-DES.UI.merge-request-review-ui-strategy.md), [ADR-DES.PROCESS.merge-request-strategy](../../specs/adr/ADR-DES.PROCESS.merge-request-strategy.md), [UC-team.reviews.review-merge-request](../../specs/use-cases/UC-team.reviews.review-merge-request.puml), [UC-team.comments.discuss-merge-request-changes](../../specs/use-cases/UC-team.comments.discuss-merge-request-changes.puml), [BR-action.merge-request-workflow](../../specs/business-rules/BR-action.merge-request-workflow.yaml).
  - DoD: unit tests green; route `/project/:id/merge_requests/:iid` has `requiresAuth` and `/ontology/:id/merge_requests/:iid` alias; header/tabs/metadata/timeline/merge box/conflict link present; real MR rows/project selector work; no `mr_coming_soon`; Conversation supports resolve/unresolve and @mentions; locales updated; `MergeRequestsPage.spec.ts`/`VersioningPage.spec.ts` updated.

- [ ] Task 13: Implement Checks tab and validation integration (depends on Task 12)
  - Files: new `src/components/organisms/ChecksList.vue`, `src/pages/MergeRequestDetailPage.vue`, `src/api/validation.ts`, `src/api/merge-requests.ts`, `src/pages/ValidationPage.vue`, `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/ChecksList.spec.ts`, update `src/__tests__/ValidationPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): pass/fail/warn rendering with icon+text, counts, details link to ValidationPage, blocking error disables Merge and shows reason, warnings do not block, rerun updates statuses/history, aria-live announcement.
    2. Implement `ChecksList`; reuse `ValidationReport`/`runValidation` types; add MR check-run/rerun API methods and history event.
    3. Fix `ValidationPage.vue`: resolve ontology id from `route.params.id` (route `/project/:id/validation`; current code reads `route.params.ontologyId`), replace hardcoded `main` branch badge with current ref from `useVersionContext`, and add locales.
    4. Wire merge box disabled state from checks + approvals; show reason text and link.
    5. Log `[ui.mr-checks] {action, projectId, iid, status, blockingCount, warningCount}` via Task 2A logger.
  - Logging: `[ui.mr-checks]` DEBUG load/rerun; INFO status change; ERROR rerun failure.
  - Specs: [REQ-FR-ui.experience.merge-request-checks](../../specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml), [REQ-FR-api.contract.validation-pr](../../specs/fun-req/REQ-FR-api.contract.validation-pr.yaml), [REQ-FR-ui.experience.validation-feedback](../../specs/fun-req/REQ-FR-ui.experience.validation-feedback.yaml), [REQ-FR-ui.experience.validation-fix](../../specs/fun-req/REQ-FR-ui.experience.validation-fix.yaml).
  - DoD: tests green; Checks render pass/fail/warn with icon+text, counts, details link, rerun/history, aria-live; blocking errors disable Merge while warnings do not; ValidationPage resolves `/project/:id/validation` from `route.params.id` and shows current ref from `useVersionContext`; `ValidationPage.spec.ts` updated.

- [ ] Task 14: Implement review decisions, approvals, role gating, stale approval reset, and conflict integration (depends on Task 13)
  - Files: new `src/components/organisms/ReviewActions.vue` (or `ReviewDecisionDialog.vue`), `src/pages/MergeRequestDetailPage.vue`, `src/api/merge-requests.ts`, `src/auth/session.ts` (reuse role helpers), `src/api/org.ts` (reuse `listMembers`), `src/components/ontology/ConflictResolver.vue` (integration only), `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/ReviewActions.spec.ts`, `src/__tests__/MergeRequestDetailPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): Maintainer sees Approve/Request changes/Comment; Editor/Viewer actions disabled with explanation; Approve updates status/timeline; Request changes returns to author; new commit resets stale approval; Merge disabled until required approvals + passing checks; conflict link opens ConflictResolver.
    2. Implement actions/dialog with typed API; derive permissions from existing `src/auth/session.ts` (`hasRole`/`getUserRole`) and project membership (`api/org.ts listMembers(projectId)`) instead of inventing a new role store; fallback to disabled + explanation when role data is unavailable.
    3. Update timeline/status display; ensure `aria-live`/focus management; add negative UI tests for Editor/Viewer Approve/Merge denial.
    4. Log `[ui.review] {action, projectId, iid, decision, role, result}` via Task 2A logger; never log comment text.
  - Logging: `[ui.review]` DEBUG action; INFO decision; ERROR API/role failure.
  - Specs: [REQ-FR-ui.experience.review-decisions](../../specs/fun-req/REQ-FR-ui.experience.review-decisions.yaml), [BR-action.merge-request-workflow](../../specs/business-rules/BR-action.merge-request-workflow.yaml), [ADR-DES.SECURITY.gitlab-like-organization-model](../../specs/adr/ADR-DES.SECURITY.gitlab-like-organization-model.md), [US-team.reviews.approve](../../specs/user-stories/US-team.reviews.approve.feature).
  - DoD: unit tests green; Maintainer sees Approve/Request changes/Comment; Editor/Viewer Approve/Merge denied with explanation and negative UI tests; stale approval resets on new commit; Merge disabled until required approvals + passing Checks; conflict link opens `ConflictResolver`; role fallback explicit.

- [ ] Task 15: Phase 3 E2E, negative and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (MR detail scenarios), `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/specs/design/pilot.spec.ts`
  - Subtasks:
    1. E2E: MR list → detail, tabs, comments/@mention, checks pass/fail, merge blocked, approvals, stale approval reset, conflict link, role-disabled actions.
    2. Negative tests: failed check blocks merge; missing approval blocks merge; Editor/Viewer merge disabled; read-only/API unavailable states.
    3. Keyboard/a11y/320px checks; annotate `// Validates: REQ-FR-ui.experience.merge-request-detail`, `merge-request-checks`, `review-decisions`, `REQ-FR-api.contract.validation-pr`.
  - Logging: E2E traces/screenshots on failure.
  - Specs: [REQ-FR-ui.experience.merge-request-detail](../../specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml), [REQ-FR-ui.experience.merge-request-checks](../../specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml), [REQ-FR-ui.experience.review-decisions](../../specs/fun-req/REQ-FR-ui.experience.review-decisions.yaml), [REQ-FR-api.contract.validation-pr](../../specs/fun-req/REQ-FR-api.contract.validation-pr.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: Phase 3 E2E, negative, and a11y checks green in dark/light; failed Checks and missing approvals block Merge; role denial and stale-approval reset proven; conflict link and 320px/keyboard paths pass.

**Phase 3 DoD**
- `REQ-FR-ui.experience.merge-request-detail`, `merge-request-checks`, and `review-decisions` acceptance criteria are met.
- `REQ-FR-api.contract.validation-pr` behavior is visible: checks auto-run on MR, blocking errors disable Merge, warnings do not block, history is recorded in MR comments.
- MR list links to detail; no `mr_coming_soon`; route has `requiresAuth` and `/ontology/:id/merge_requests/:iid` alias; Conversation supports resolve/unresolve and @mentions.
- Maintainer approval/merge path works; Editor/Viewer Approve/Merge denied with explanation; stale approvals reset on new commit; conflict link opens `ConflictResolver`.
- Phase 3 unit, negative UI, E2E, and a11y checks are green.

### Phase 4: Inbox and command palette

- [ ] Task 16: Implement Inbox page, API, navigation counters, and dashboard links (depends on Task 12)
  - Files: new `src/pages/InboxPage.vue`, new `src/components/organisms/InboxList.vue`, `src/api/inbox.ts`, `src/router/index.ts`, `src/App.vue` (header/sidebar counters), `src/pages/DashboardPage.vue`, locales, tests `src/__tests__/InboxPage.spec.ts`, update `src/__tests__/DashboardPage.spec.ts`, `src/__tests__/Navigation.spec.ts`
  - Subtasks:
    1. Write unit tests (red): filters Review requested/Mentions/Returned/Failed validation/Waiting for me, mark read/done updates counter, click navigates to MR/comment/check deep link, empty/loading/error, j/k/Enter keyboard, screen reader result count.
    2. Implement Inbox page/list; replace dashboard mock attention/widgets with typed data or unavailable state; wire counters from Inbox/dashboard API.
    3. Add nav item and route `/dashboard/inbox`; ensure gui-tree/router consistent.
    4. Log `[ui.inbox] {action, filter, count, result}`.
  - Logging: `[ui.inbox]` DEBUG load/filter; INFO mark read/done; ERROR API.
  - Specs: [REQ-FR-ui.experience.notification-inbox](../../specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml), [US-team.comments.mention](../../specs/user-stories/US-team.comments.mention.feature), [UC-team.comments.discuss-merge-request-changes](../../specs/use-cases/UC-team.comments.discuss-merge-request-changes.puml), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml).
  - DoD: tests green; Inbox filters/mark read/done/counters/deep links work; dashboard widgets link to filtered Inbox; empty/loading/error states present; `j/k`/Enter keyboard navigation and screen-reader result count work; `DashboardPage.spec.ts`/`Navigation.spec.ts` updated.

- [ ] Task 17: Implement command palette with scoped search and actions
  - Files: new `src/components/organisms/CommandPalette.vue`, new `src/composables/useCommandPalette.ts`, `src/App.vue` (replace/extend `handleShellKeydown`/`handleSearch`), `src/api/search.ts`, `src/router/index.ts` (add `/search` route or redirect), locales, tests `src/__tests__/CommandPalette.spec.ts`, update `src/__tests__/Navigation.spec.ts`
  - Subtasks:
    1. Write unit tests (red): Ctrl+K and `/` open; Esc closes/focus return; scope tabs; qualifiers `is:open`/`author:`/`branch:`; arrow/Enter navigation; `aria-activedescendant`; empty state; actions New class/Run validation/Open MR/Switch branch; result metadata (type icon/label/IRI).
    2. Implement palette without new dependencies; reuse ui-kit primitives/tokens; wire actions to router/dialogs or unavailable explanation.
    3. Update `App.vue`: existing `handleShellKeydown` currently focuses header search on Ctrl+K/`/`, and `handleSearch()` pushes `/search` which has no route. Replace/extend handler to open palette (or keep header search with defined behavior), add `/search` route/redirect to palette, keep `/` inert inside inputs, and update `Navigation.spec.ts`.
    4. Log `[ui.command-palette] {action, scope, queryLength, resultCount}` via Task 2A logger (no raw sensitive query).
  - Logging: `[ui.command-palette]` DEBUG open/scope/select; INFO action; ERROR search API.
  - Specs: [REQ-FR-ui.experience.command-palette](../../specs/fun-req/REQ-FR-ui.experience.command-palette.yaml), [US-a11y.search.fulltext-keyboard](../../specs/user-stories/US-a11y.search.fulltext-keyboard.feature), [UC-browse.search.search-ontology-elements](../../specs/use-cases/UC-browse.search.search-ontology-elements.puml), [ADR-DES.UI.navigation-state-strategy](../../specs/adr/ADR-DES.UI.navigation-state-strategy.md).
  - DoD: tests green; Ctrl+K/`/` open palette, Esc closes with focus return; scopes/qualifiers/actions work; ARIA combobox/listbox/activedescendant verified; `/search` route exists or redirects to palette; `/` inert in inputs; `Navigation.spec.ts` updated; no new dependency/icon library.

- [ ] Task 18: Phase 4 E2E and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (inbox/palette), `tests/e2e/specs/design/a11y.spec.ts`
  - Subtasks:
    1. E2E: inbox filters/mark done/navigation; palette open via Ctrl+K and `/`, scopes, actions, Esc focus return.
    2. Keyboard-only and axe checks; annotate `// Validates: REQ-FR-ui.experience.notification-inbox`, `command-palette`.
  - Logging: E2E traces.
  - Specs: [REQ-FR-ui.experience.notification-inbox](../../specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml), [REQ-FR-ui.experience.command-palette](../../specs/fun-req/REQ-FR-ui.experience.command-palette.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: Phase 4 E2E and a11y checks green in dark/light; keyboard-only Inbox and palette paths pass; axe critical/serious = 0.

**Phase 4 DoD**
- `REQ-FR-ui.experience.notification-inbox` and `REQ-FR-ui.experience.command-palette` acceptance criteria are met.
- Inbox filters, mark read/done, counters, dashboard links, and `j/k` keyboard navigation work; deep links open MR/comment/check.
- Palette opens on Ctrl+K/`/`, closes on Esc with focus return, supports scopes/qualifiers/actions, ARIA combobox/listbox/activedescendant; dead `/search` route is fixed or redirected; `/` is inert in inputs.
- Phase 4 unit, E2E, keyboard-only, and a11y checks are green.

### Phase 5: Entity history, overview, releases

- [ ] Task 19: Implement entity History/Blame panel and deep links (depends on Tasks 4, 9 and 10)
  - Files: new `src/components/organisms/EntityHistoryPanel.vue`, `src/components/organisms/PropertyPanel.vue` (tab structure + i18n), `src/components/organisms/ClassTree.vue` (selection from URL if needed), `src/pages/OntologyWorkspace.vue`, `src/composables/useVersionContext.ts`, `src/composables/useNavigationState.ts`, `src/api/ontology.ts`/`versioning.ts`, locales, tests `src/__tests__/EntityHistoryPanel.spec.ts`, update `src/__tests__/OntologyWorkspaceViews.spec.ts`
  - Subtasks:
    1. Write unit tests (red): History tab for class/property/individual, commit list author/time/message, select commit shows semantic diff, last-change commit per axiom (Blame), Copy IRI/Permalink, URL `?ref=...&entity=...` restore, empty/error states, keyboard.
    2. Define PropertyPanel structure (tabs or History section alongside existing General/Properties/Relations; `PropertyPanel.vue` currently has no tabs) and wire `?entity=` selection through `OntologyWorkspace`/`ClassTree`/`PropertyPanel` so deep links open the correct entity; i18n hardcoded PropertyPanel strings.
    3. Implement panel with typed history/diff API; integrate into PropertyPanel/workspace without growing `OntologyWorkspace.vue` excessively.
    4. Add clipboard actions with accessible feedback; update navigation state; log `[ui.entity-history] {action, entityId, ref, commitSha, result}` via Task 2A logger.
  - Logging: `[ui.entity-history]` DEBUG load/select; INFO copy actions; ERROR API.
  - Specs: [REQ-FR-ui.experience.entity-history](../../specs/fun-req/REQ-FR-ui.experience.entity-history.yaml), [UC-git.commits.manage-commit-history](../../specs/use-cases/UC-git.commits.manage-commit-history.puml), [UC-git.commits.compare-ontology-versions](../../specs/use-cases/UC-git.commits.compare-ontology-versions.puml), [ADR-DES.UI.navigation-state-strategy](../../specs/adr/ADR-DES.UI.navigation-state-strategy.md).
  - DoD: tests green; History/Blame for class/property/individual; commit selection shows semantic diff; last-change commit per axiom; `?ref=...&entity=...` restores ref and selected entity; Copy IRI/Permalink work; PropertyPanel structure explicit and i18n; `OntologyWorkspaceViews.spec.ts` updated.

- [ ] Task 20: Implement ontology Overview page and onboarding checklist
  - Files: new `src/pages/OntologyOverviewPage.vue`, new `src/components/organisms/OnboardingChecklist.vue`, `src/router/index.ts`, `src/api/ontology.ts`/`org.ts`/`validation.ts`/`versioning.ts`, locales, tests `src/__tests__/OntologyOverviewPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): description, metrics classes/properties/individuals/axioms, last validation, recent commits/MRs, members, checklist items/links, completed/dismissed state, skip without blocking, loading/empty/error, 320px/keyboard.
    2. Implement page + checklist; use real typed data where available, explicit unavailable states otherwise.
    3. Add route `/project/:id/overview` and link from project/workspace navigation.
    4. Log `[ui.overview] {action, projectId, section, result}`.
  - Logging: `[ui.overview]` DEBUG load; INFO checklist action; ERROR API.
  - Specs: [REQ-FR-ui.experience.ontology-overview](../../specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml), [UC-org.projects.manage-project-lifecycle](../../specs/use-cases/UC-org.projects.manage-project-lifecycle.puml), [REQ-FR-ui.experience.validation-feedback](../../specs/fun-req/REQ-FR-ui.experience.validation-feedback.yaml), [REQ-FR-ui.experience.usability-metrics](../../specs/fun-req/REQ-FR-ui.experience.usability-metrics.yaml).
  - DoD: tests green; Overview shows description/stats/last validation/recent commits/MRs/members; checklist links to real flows, tracks completion, can be skipped; route in gui-tree/router and linked from project/workspace navigation; loading/empty/error, 320px, keyboard verified.

- [ ] Task 21: Implement Releases page and publish integration
  - Files: new `src/pages/ReleasesPage.vue`, new `src/components/organisms/ReleaseList.vue`, `src/api/releases.ts`, `src/components/ontology/PublishSnapshotDialog.vue`, `src/pages/PublicOntologyPage.vue`, `src/router/index.ts`, locales, tests `src/__tests__/ReleasesPage.spec.ts`, update `src/__tests__/PublishSnapshotDialog.spec.ts`
  - Subtasks:
    1. Write unit tests (red): release list with tag/version/date/author/public link, changelog from commits, diff link to previous release, optimistic publishing status, error notification/retry, history preserved, Maintainer+ publish action vs disabled for others.
    2. Implement Releases page/list and wire publish dialog to typed releases API; link public snapshot to PublicOntologyPage; show immutable public link.
    3. Remove `PublishSnapshotDialog.vue` mock: currently it uses `setTimeout` and hardcoded `https://vedo.app/public/...`; call typed `/projects/{pid}/releases` contract (or show explicit unavailable state on 501), do not call deprecated `/api/v1/ontologies/{id}/publish`, update `PublishSnapshotDialog.spec.ts`, add i18n keys.
    4. Handle unavailable backend honestly; log `[ui.releases] {action, projectId, releaseId, status}` via Task 2A logger.
  - Logging: `[ui.releases]` DEBUG load; INFO publish/retry; ERROR API.
  - Specs: [REQ-FR-ui.experience.release-publishing](../../specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml), [UC-io.publish.publish-ontology-snapshot](../../specs/use-cases/UC-io.publish.publish-ontology-snapshot.puml), [US-io.publish.snapshot](../../specs/user-stories/US-io.publish.snapshot.feature), [ADR-DES.INFRA.ontology-publishing](../../specs/adr/ADR-DES.INFRA.ontology-publishing.md), [ADR-DES.INFRA.publishing-extension](../../specs/adr/ADR-DES.INFRA.publishing-extension.md), [REQ-FR-api.contract.rest-gitlab-alignment](../../specs/fun-req/REQ-FR-api.contract.rest-gitlab-alignment.yaml).
  - DoD: tests green; no `setTimeout` mock or hardcoded public URL in `PublishSnapshotDialog.vue`; typed `/projects/{pid}/releases` client (explicit unavailable on 501); release list/changelog/diff/public link work; Maintainer+ permissions reflected; `PublishSnapshotDialog.spec.ts` updated; i18n added.

- [ ] Task 22: Phase 5 E2E and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (history/overview/releases), `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/specs/design/pilot.spec.ts`
  - Subtasks:
    1. E2E: history deep link, copy actions, overview checklist, releases list/publish/error, public link.
    2. Keyboard/a11y/320px/dark-light checks; annotate `// Validates: REQ-FR-ui.experience.entity-history`, `ontology-overview`, `release-publishing`.
  - Logging: E2E traces.
  - Specs: [REQ-FR-ui.experience.entity-history](../../specs/fun-req/REQ-FR-ui.experience.entity-history.yaml), [REQ-FR-ui.experience.ontology-overview](../../specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml), [REQ-FR-ui.experience.release-publishing](../../specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: Phase 5 E2E and a11y checks green in dark/light; history deep link, copy actions, overview checklist, releases list/publish/error, and public link verified; 320px and keyboard paths pass.

**Phase 5 DoD**
- `REQ-FR-ui.experience.entity-history`, `ontology-overview`, and `release-publishing` acceptance criteria are met.
- PropertyPanel structure/URL `?entity=` selection, Copy IRI/Permalink, Overview checklist links/completion/skip, and Release list/changelog/diff/public link are implemented.
- `PublishSnapshotDialog.vue` has no `setTimeout` mock and no hardcoded public URL; it uses typed `/projects/{pid}/releases` and explicit unavailable state.
- Phase 5 unit, E2E, and a11y checks are green.

### Phase 6: Cross-cutting completion

- [ ] Task 23: i18n parity, design manifest/states refresh, and Antora documentation
  - Files: `apps/services/frontend/src/locales/ru.json`, `en.json`, `design/component-states.md`, `design/manifest.json` (regenerated), `docs/antora/user-guide/modules/ROOT/pages/versioning.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/design-system.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc`, `AGENTS.md` (only if structure map needs new pages/components)
  - Subtasks:
    1. Audit new UI strings for `useI18n` usage; verify en/ru key parity with existing tests/scripts.
    2. Update component states for new core components and regenerate manifest; run `pnpm design:validate`.
    3. Update Antora user/developer docs for revision context, commit dialog, Semantic Diff, MR detail/checks/approvals, inbox, command palette, history, overview, releases; document test/design gates.
    4. Log doc/check results in task evidence; no runtime code logs.
  - Logging: capture command outputs; docs updates are static.
  - Specs: [ADR-DES.UI.design-system-contract](../../specs/adr/ADR-DES.UI.design-system-contract.md), [REQ-FR-ui.experience.gui-implementation](../../specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml), [ADR-DES.UI.wcag-accessibility-strategy](../../specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md), [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md).
  - DoD: locale parity (`ru.json`/`en.json`) green; `design/manifest.json`/`component-states.md` updated; `pnpm design:validate` green; Antora docs describe implemented flows and exact verification commands.

- [ ] Task 24: Update `specs/traceability.yaml` for new test suites and revalidate
  - Files: `specs/traceability.yaml` (submodule; test-suite/validates entries only), `specs/index/` and `specs/manifest.json` (regenerated via SDD reindex)
  - Subtasks:
    1. Add entries for new frontend test files and E2E specs created in this plan; include `// Validates: REQ-...` mappings; remove stale entries for deleted/renamed test files.
    2. Do not modify requirement/ADR content; follow `specs/AGENTS.md` / SDD protocol (`specs_reindex {check:true, write:true}` after edits, or `/sdd` if available).
    3. Run targeted `specs_validate` for changed traceability and confirm index fresh.
  - Logging: capture SDD tool output; no runtime UI logs.
  - Specs: [specs/AGENTS.md](../../specs/AGENTS.md), [specs/traceability.yaml](../../specs/traceability.yaml).
  - DoD: traceability entries for new test suites/validates mappings present; `specs` index is fresh; no requirement/ADR content changed.

- [ ] Task 25: Final verification, cleanup, and report
  - Files: no new production files; update plan checklist statuses if process allows; remove temporary artifacts.
  - Subtasks:
    1. Run full frontend gates from `apps/services/frontend`: `pnpm design:validate`, `pnpm typecheck`, `pnpm lint:ci`, `pnpm test`, `pnpm build`.
    2. Run targeted Playwright suites: review workflow, versioning, merge requests, design/a11y/visual; capture results.
    3. Verify no `.tmp`, no `.pen`, no raw hex/rgba, no hardcoded UI strings; verify dark/light and 320px/keyboard paths.
    4. Produce final report per prompt format: phases implemented, FR acceptance coverage, design artifacts, route reconciliation, commands/results, not implemented/unavailable backend endpoints, risks/follow-ups.
  - Logging: final report includes exact commands and results; no new logs in app code.
  - DoD: all global acceptance criteria checked; final report includes implemented phases, FR acceptance coverage with spec links, design artifacts, route reconciliation, exact commands/results, unavailable backend endpoints, and risks/follow-ups; no unverified claims.
  - Specs: all links in [Specification Map](#specification-map); [design/UI-ACCEPTANCE.md](../../design/UI-ACCEPTANCE.md); [REQ-NFR-ui.usability.accessibility](../../specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml); [REQ-NFR-ui.usability.wcag-mvp-scenarios](../../specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml).

**Phase 6 DoD**
- `pnpm design:validate`, `pnpm typecheck`, `pnpm lint:ci`, `pnpm test`, `pnpm build` are green from `apps/services/frontend`.
- Targeted Playwright review/versioning/MR/design/a11y/visual suites are green; dark/light, 320px/200%, reduced-motion, high-contrast, and keyboard-only checks pass.
- i18n parity (`ru.json`/`en.json`), `design/manifest.json`/`component-states.md`, Antora docs, and `specs/traceability.yaml` are updated; `specs` index is fresh; no requirement/ADR content changed.
- No `.tmp`, no `.pen`, no raw hex/rgba, no hardcoded UI strings; final report delivered.
