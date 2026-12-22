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
- **Commit 2** (after tasks 3–5): `feat(frontend): add review API clients and test scaffolding`
- **Commit 3** (after tasks 6–8): `feat(frontend): add revision context and commit proposal flow`
- **Commit 4** (after tasks 9–11): `feat(frontend): implement semantic diff review`
- **Commit 5** (after tasks 12–15): `feat(frontend): add merge request detail, checks and approvals`
- **Commit 6** (after tasks 16–18): `feat(frontend): add inbox and command palette`
- **Commit 7** (after tasks 19–22): `feat(frontend): add entity history, overview and releases`
- **Commit 8** (after tasks 23–25): `docs(frontend): update review workflow docs and traceability`

## Tasks

> Test-writing note for every task below: use BDD naming (`should <expected> when <condition>` for TypeScript/Vitest; `[Condition]_[Action]_[ExpectedResult]` for other languages). Avoid B1–B7 anti-patterns from `.ai-factory/rules/test-quality.md`; new tests must meet TQS ≥ bronze (6.0). Add `// Validates: REQ-...` annotations where a test maps to a requirement.

### Phase 0: Contract, foundations, and red tests

- [ ] Task 1: Reconcile `design/gui-tree.yaml` with project-scoped routes and register new screens/components
  - Files: `design/gui-tree.yaml`, `design/manifest.json` (regenerate), `design/component-states.md`, `apps/services/frontend/scripts/validate-gui-tree.mjs` (only if route checks need updating)
  - Subtasks:
    1. Normalize existing ontology routes to `/project/:id/...` (keep `/ontology/:id/...` aliases in router if already supported) and remove `placeholder` for versioning `merge_requests`.
    2. Add routes: `/project/:id/overview`, `/project/:id/merge_requests/:iid`, `/dashboard/inbox`, `/project/:id/releases` (and any agreed alias) with page/component entries.
    3. Add components: `RevisionContextSwitcher`, `CommitChangesDialog`, `SemanticDiffView`, `MergeRequestDetailPage`, `MergeRequestHeader`, `MergeRequestSidebar`, `ChecksList`, `ReviewActions`, `InboxPage`, `CommandPalette`, `EntityHistoryPanel`, `OntologyOverviewPage`, `OnboardingChecklist`, `ReleasesPage`, `ReleaseList`.
    4. Record required states (loading/empty/error/disabled/focus-visible) for new core components in `design/component-states.md`.
    5. Run `cd apps/services/frontend && pnpm gui-tree:validate` and `pnpm manifest:generate`; verify no `.pen` references.
  - Logging: emit `[design.gui-tree] {action, route, component, result}` in validation script logs if script logging exists; otherwise capture command output in task evidence. No production UI logs.
  - Acceptance: `pnpm gui-tree:validate` green; route list in `gui-tree.yaml` matches `router/index.ts` plus the new routes; manifest includes new components.

- [ ] Task 2: Add semantic diff/check/inbox tokens and state styles (only where existing tokens are insufficient)
  - Files: `design/tokens.json`, `apps/services/frontend/src/styles/tokens.css` (generated via `pnpm tokens:generate`), `design/component-states.md`, `apps/services/frontend/scripts/token-lint.mjs` (only if new variable allowlist needed)
  - Subtasks:
    1. Inspect existing status tokens (`--status-success`, `--status-error`, `--status-warning`, surfaces) and determine whether added/removed/modified diff backgrounds and check statuses need new semantic tokens in dark, light, and highContrast.
    2. Add tokens in `design/tokens.json` only if needed; regenerate CSS with `pnpm tokens:generate`; never edit `tokens.css` manually.
    3. Document component states for diff groups, checks, inline threads, read-only banner, and command palette in `design/component-states.md`.
    4. Run `pnpm tokens:check`, `pnpm token-contrast`, `pnpm token-lint`.
  - Logging: capture generator output; add `[design.tokens] {action, added, mode}` to token generator only if it already logs; no runtime UI logs.
  - Acceptance: token checks green; text contrast ≥4.5:1 and boundary/focus ≥3:1 in both themes; no raw values introduced.

- [ ] Task 3: Add typed frontend API clients and remove permanent mocks for review surfaces
  - Files: `apps/services/frontend/src/api/versioning.ts`, `src/api/merge-requests.ts`, `src/api/validation.ts`, `src/api/comments.ts`, `src/api/ontology.ts`, `src/api/dashboard.ts`, new `src/api/inbox.ts`, new `src/api/search.ts`, new `src/api/releases.ts`, `src/utils/structured-logger.ts` (if adding UI event helper)
  - Subtasks:
    1. Write/extend unit tests for API error mapping and unavailable (`501`/`x-vedo-status: planned`) responses before implementation (BDD naming: `should <expected> when <condition>`; TQS ≥ bronze).
    2. Extend `versioning.ts` with project-scoped refs/compare/commit/branch helpers and `?ref=` support; keep existing exported signatures used by pages/tests.
    3. Replace `merge-requests.ts` mock with typed client methods for list/detail/create/update/merge/diffs/checks/reviews; map 501 to a typed `unavailable` result rather than throwing raw errors.
    4. Add `inbox.ts`, `search.ts`, `releases.ts`; extend `validation.ts` for MR checks/rerun/history, `comments.ts` for thread resolve/unresolve, `ontology.ts` for overview metrics/entity history where contracts exist.
    5. Replace `dashboard.ts` mock with typed client or isolate mock behind test-only provider; no mock fallback in production UI.
    6. Log API failures with structured JSON: `[api.merge-requests] {operation, projectId, iid, status, error}` etc.; never log tokens or secrets.
  - Logging: `[api.<module>]` start/success/error with `operation`, `projectId`/`ontologyId`, `ref`, status, duration; use existing structured logger or `console.debug` JSON pattern in dev; no PII/secrets.
  - Acceptance: unit tests green for unavailable/error/success mapping; pages compile with typed clients; no hardcoded MR/dashboard data in production path.

- [ ] Task 4: Extend version context and navigation state for refs, read-only snapshots, and deep links
  - Files: `apps/services/frontend/src/composables/useVersionContext.ts`, `src/composables/useNavigationState.ts`, `src/composables/useDraftState.ts`, `src/router/index.ts` (query/meta conventions only), tests `src/__tests__/useVersionContext.spec.ts` (new), `src/__tests__/Navigation.spec.ts` (if affected)
  - Subtasks:
    1. Write unit tests (red) for branch/tag/commit ref state, `isReadOnly` derived from non-HEAD ref, URL `?ref=` sync, dirty guard, and reset/return to working branch.
    2. Extend `useVersionContext` with `ref`, `refType`, `isReadOnly`, `workingBranch`, `loadRefs`, `selectRef`, `returnToBranch`, and URL/session synchronization per `ADR-DES.UI.version-context-visibility-strategy` and `ADR-DES.UI.navigation-state-strategy`.
    3. Keep dirty-state integration with `useDraftState`; do not clear draft on read-only view.
    4. Expose selected entity/ref navigation helpers for entity history deep links (`?ref=...&entity=...`).
    5. Log context transitions: `[version-context] {action, ontologyId, fromRef, toRef, readOnly, dirty}`.
  - Logging: `[version-context]` DEBUG on load/select/return; WARN when dirty guard blocks switch; ERROR on ref load failure.
  - Acceptance: unit tests green; no component imports context directly without provider/composable; URL restore works.

- [ ] Task 5: Add red E2E, visual, and a11y test scaffolding for the review flow
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (new), `tests/e2e/specs/gui/flows/versioning.spec.ts` (extend existing `git.spec.ts` if more appropriate), `tests/e2e/specs/design/pilot.spec.ts`, `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/pages/versioning.page.ts`, `tests/e2e/pages/merge-requests.page.ts`, new page objects as needed
  - Subtasks:
    1. Add Playwright route interception fixtures for project refs, commit creation, MR list/detail/diffs/checks/reviews, validation, inbox, search, entity history, overview, releases (deterministic JSON, no network dependency).
    2. Add red specs for Phase 1–5 core flows and negative cases: read-only snapshot blocks edit, dirty guard, protected main blocks direct commit, failed check blocks merge, stale approval reset, Editor/Viewer cannot merge, palette keyboard, inbox filters, entity permalink.
    3. Extend design/a11y specs to include new routes in dark/light; add 320px/reduced-motion/high-contrast checks.
    4. Use BDD naming and `// Validates: REQ-...` annotations; add traceability note for new test files (updated in Task 24).
  - Logging: E2E fixtures log `[e2e.review-fixture] {route, scenario}`; Playwright traces/screenshots on failure; no production logging.
  - Acceptance: new tests exist and fail for the right reason (missing UI) before implementation; test fixtures deterministic.

### Phase 1: Revision context and commit/proposal flow

- [ ] Task 6: Implement `RevisionContextSwitcher`, read-only snapshot banner, and workspace toolbar extraction
  - Files: new `apps/services/frontend/src/components/organisms/RevisionContextSwitcher.vue`, `src/components/organisms/OntologyToolbar.vue`, `src/pages/OntologyWorkspace.vue`, `src/components/organisms/PropertyPanel.vue` (read-only prop/actions), `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/RevisionContextSwitcher.spec.ts`, update `src/__tests__/OntologyWorkspaceViews.spec.ts`
  - Subtasks:
    1. Write component unit tests (red): searchable refs list, current ref, dirty badge, select non-HEAD → read-only banner + disabled edit/save/publish, return to branch, keyboard listbox/option/Esc/focus return, dirty confirmation.
    2. Extract workspace toolbar into `OntologyToolbar` (or reuse existing component) with `RevisionContextSwitcher`; remove duplicated inline toolbar in `OntologyWorkspace.vue`.
    3. Wire `useVersionContext`/`useDraftState`; disable mutations in read-only mode and do not send mutation requests.
    4. Add i18n keys for both locales.
    5. Log `[ui.revision-context] {action, ontologyId, ref, readOnly}` on select/return/guard.
  - Logging: `[ui.revision-context]` DEBUG select/return; WARN dirty guard; ERROR ref load.
  - Acceptance: unit tests green; workspace toolbar shows switcher; non-HEAD ref renders banner and blocks edits; `OntologyWorkspaceViews.spec.ts` updated.

- [ ] Task 7: Implement `CommitChangesDialog`, Save flow, protected branch guard, and proposal branch/MR creation
  - Files: new `src/components/organisms/CommitChangesDialog.vue`, `src/pages/OntologyWorkspace.vue`, `src/composables/useDraftState.ts`, `src/api/versioning.ts`, `src/api/merge-requests.ts`, `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/CommitChangesDialog.spec.ts`, update `src/__tests__/OntologyWorkspaceSave.spec.ts`
  - Subtasks:
    1. Write unit tests (red): required message, diff summary counts, commit vs proposal branch choice, Open MR checkbox, protected `main` disables direct commit, pre-commit validation blocking errors vs warnings, error preserves input, focus trap/Esc/focus return.
    2. Implement dialog with `Dialog.vue`/ui-kit; show semantic diff summary from `compareRevisions`/draft changes; disable submit until message present and not pending.
    3. Wire Save in workspace to dialog; on confirm call typed API (`createCommit`, `createBranch`/`createMergeRequest` as applicable); handle unavailable/501 honestly; show toast with link to commit/MR.
    4. For protected branch `main` force proposal branch + MR; never send direct commit request.
    5. Log `[ui.commit-dialog] {action, ontologyId, branch, mode, result, errorCode}`.
  - Logging: `[ui.commit-dialog]` DEBUG open/submit; INFO success with commit/MR id; ERROR with domain error code.
  - Acceptance: tests green; direct commit to main impossible in UI; success toast/link; `OntologyWorkspaceSave.spec.ts` updated.

- [ ] Task 8: Phase 1 E2E and negative UI tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (revision/commit scenarios), `tests/e2e/pages/versioning.page.ts`, new page object/helpers if needed
  - Subtasks:
    1. Add E2E scenarios with route interception: switch branch/tag/commit, read-only banner, return to branch, dirty guard, save → dialog → proposal branch → MR.
    2. Add negative assertions: no mutation request on read-only ref; no direct commit request on protected `main`; Editor/Viewer disabled state where role data is mocked.
    3. Capture screenshots/trace on failure; annotate `// Validates: REQ-FR-ui.experience.revision-context`, `REQ-FR-ui.experience.commit-propose-changes`.
  - Logging: `[e2e.review-workflow]` scenario start/finish; traces on failure.
  - Acceptance: Phase 1 E2E green; negative tests fail if protection/read-only guard removed.

### Phase 2: Semantic Diff 2.0

- [ ] Task 9: Implement `SemanticDiffView` grouping, entity tree, details, stats, filters, and raw toggle
  - Files: new `src/components/organisms/SemanticDiffView.vue`, new subcomponents under `src/components/organisms/diff/` if needed (`DiffEntityTree.vue`, `DiffEntityDetail.vue`), evolve `src/components/organisms/DiffView.vue` (compat props), `src/locales/ru.json`, `src/locales/en.json`, tests `src/__tests__/SemanticDiffView.spec.ts`, update `src/__tests__/VersioningPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): grouping by Classes/Properties/Individuals/Axioms, counts added/removed/modified, entity search, base/target swap, filter conflicts/errors, semantic/raw toggle, loading/empty/error/disabled states, presentation metadata icons/labels.
    2. Implement component using typed diff data; keep raw diff secondary; ensure status not conveyed by color alone.
    3. Use tokens for diff colors; no raw hex/rgba.
    4. Log `[ui.semantic-diff] {action, baseRef, targetRef, groups, totalChanges, mode}` on load/filter/toggle.
  - Logging: `[ui.semantic-diff]` DEBUG load/swap/filter/toggle; ERROR diff load.
  - Acceptance: unit tests green; compare tab uses new view; old `DiffView` consumers remain compatible.

- [ ] Task 10: Add inline comments, Viewed state, Create MR CTA, and wire Compare/MR Changes
  - Files: `src/components/organisms/SemanticDiffView.vue`, new `src/components/organisms/diff/DiffCommentThread.vue`, `src/api/comments.ts`, `src/api/merge-requests.ts`, `src/pages/VersioningPage.vue`, `src/components/organisms/PropertyPanel.vue` (if comment entry), locales, tests `src/__tests__/SemanticDiffView.spec.ts` (extend), `src/__tests__/VersioningTabs.spec.ts`
  - Subtasks:
    1. Extend tests (red) for inline comment add/reply/resolve, Viewed checkbox persistence per MR/compare session, Create MR CTA from Compare, and keyboard navigation.
    2. Implement comment thread UI anchored to changed entity/axiom; call typed comments API; handle unavailable state.
    3. Persist Viewed state locally per MR id (with API hook when available); reset when MR changes.
    4. Wire `VersioningPage` Compare tab to real `compareRevisions` + commit options, add Create MR CTA, replace placeholder merge_requests view with navigation/embedded list as appropriate.
    5. Log `[ui.semantic-diff]` comment/viewed/create-mr actions with ids (no comment text in logs).
  - Logging: `[ui.semantic-diff]` DEBUG actions; INFO Create MR click; ERROR API.
  - Acceptance: tests green; inline thread works with mocked API; Compare tab no longer empty; `VersioningTabs.spec.ts` updated.

- [ ] Task 11: Phase 2 E2E and a11y tests for Semantic Diff
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (diff scenarios), `tests/e2e/specs/design/a11y.spec.ts`
  - Subtasks:
    1. E2E: open compare with mocked diff, assert groups/counts, swap, filter, raw toggle, add comment + resolve, Viewed persists, Create MR CTA.
    2. Keyboard-only navigation of entity tree and inline thread; axe checks in dark/light.
    3. Annotate `// Validates: REQ-FR-ui.experience.semantic-diff-review`.
  - Logging: E2E scenario logs/traces only.
  - Acceptance: Phase 2 E2E and a11y checks green.

### Phase 3: Merge Request detail, Checks, approvals

- [ ] Task 12: Add `MergeRequestDetailPage` route, header, tabs, metadata, timeline, merge box, and list navigation
  - Files: new `src/pages/MergeRequestDetailPage.vue`, new `src/components/organisms/MergeRequestHeader.vue`, `MergeRequestSidebar.vue`, `MergeRequestTimeline.vue`, `src/router/index.ts`, `src/pages/MergeRequestsPage.vue`, `src/components/organisms/MergeRequests.vue`, `MergeRequestCard.vue`, `src/api/merge-requests.ts`, locales, tests `src/__tests__/MergeRequestDetailPage.spec.ts`, update `src/__tests__/MergeRequestsPage.spec.ts`, `src/__tests__/VersioningPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): route `/project/:id/merge_requests/:iid`, header state badge/author/reviewers/branches, tabs Conversation/Commits/Changes/Checks, metadata rail, timeline, merge box blocked reason, conflict link, list item navigation, empty/loading/error states.
    2. Implement page and subcomponents using existing ui-kit/Dialog/Tab/Badge; use `SemanticDiffView` for Changes; integrate `ConflictResolver` link/action.
    3. Update `MergeRequestsPage`/`MergeRequests`/`MergeRequestCard` to render real MR rows and navigate to detail; remove `mr_coming_soon` placeholder in `VersioningPage`.
    4. Ensure comments/@mentions render in Conversation/timeline with links to comments; use `CommentsThread`/`CommentItem` patterns where possible.
    5. Log `[ui.merge-request] {action, projectId, iid, tab, state}` on open/tab/merge click/error.
  - Logging: `[ui.merge-request]` DEBUG load/tab; INFO merge action; ERROR API with domain code.
  - Acceptance: unit tests green; MR list navigates to detail; no placeholder remains; route registered in gui-tree and router.

- [ ] Task 13: Implement Checks tab and validation integration
  - Files: new `src/components/organisms/ChecksList.vue`, `src/pages/MergeRequestDetailPage.vue`, `src/api/validation.ts`, `src/api/merge-requests.ts`, `src/pages/ValidationPage.vue`, locales, tests `src/__tests__/ChecksList.spec.ts`, update `src/__tests__/ValidationPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): pass/fail/warn rendering with icon+text, counts, details link to ValidationPage, blocking error disables Merge and shows reason, warnings do not block, rerun updates statuses/history, aria-live announcement.
    2. Implement `ChecksList`; reuse `ValidationReport`/`runValidation` types; add MR check-run/rerun API methods and history event.
    3. Wire merge box disabled state from checks + approvals; show reason text and link.
    4. Log `[ui.mr-checks] {action, projectId, iid, status, blockingCount, warningCount}`.
  - Logging: `[ui.mr-checks]` DEBUG load/rerun; INFO status change; ERROR rerun failure.
  - Acceptance: tests green; blocking error prevents merge; warnings do not; ValidationPage remains functional.

- [ ] Task 14: Implement review decisions, approvals, role gating, stale approval reset, and conflict integration
  - Files: new `src/components/organisms/ReviewActions.vue` (or `ReviewDecisionDialog.vue`), `src/pages/MergeRequestDetailPage.vue`, `src/api/merge-requests.ts`, `src/components/ontology/ConflictResolver.vue` (integration only), locales, tests `src/__tests__/ReviewActions.spec.ts`, `src/__tests__/MergeRequestDetailPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): Maintainer sees Approve/Request changes/Comment; Editor/Viewer actions disabled with explanation; Approve updates status/timeline; Request changes returns to author; new commit resets stale approval; Merge disabled until required approvals + passing checks; conflict link opens ConflictResolver.
    2. Implement actions/dialog with typed API; derive permissions from current user/role data (fallback to disabled + explanation when unavailable).
    3. Update timeline/status display; ensure `aria-live`/focus management.
    4. Log `[ui.review] {action, projectId, iid, decision, role, result}`; never log comment text.
  - Logging: `[ui.review]` DEBUG action; INFO decision; ERROR API/role failure.
  - Acceptance: unit tests green; stale approval reset covered; no merge action for Editor/Viewer.

- [ ] Task 15: Phase 3 E2E, negative and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (MR detail scenarios), `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/specs/design/pilot.spec.ts`
  - Subtasks:
    1. E2E: MR list → detail, tabs, comments/@mention, checks pass/fail, merge blocked, approvals, stale approval reset, conflict link, role-disabled actions.
    2. Negative tests: failed check blocks merge; missing approval blocks merge; Editor/Viewer merge disabled; read-only/API unavailable states.
    3. Keyboard/a11y/320px checks; annotate `// Validates: REQ-FR-ui.experience.merge-request-detail`, `merge-request-checks`, `review-decisions`, `REQ-FR-api.contract.validation-pr`.
  - Logging: E2E traces/screenshots on failure.
  - Acceptance: Phase 3 E2E/a11y green.

### Phase 4: Inbox and command palette

- [ ] Task 16: Implement Inbox page, API, navigation counters, and dashboard links
  - Files: new `src/pages/InboxPage.vue`, new `src/components/organisms/InboxList.vue`, `src/api/inbox.ts`, `src/router/index.ts`, `src/App.vue` (header/sidebar counters), `src/pages/DashboardPage.vue`, locales, tests `src/__tests__/InboxPage.spec.ts`, update `src/__tests__/DashboardPage.spec.ts`, `src/__tests__/Navigation.spec.ts`
  - Subtasks:
    1. Write unit tests (red): filters Review requested/Mentions/Returned/Failed validation/Waiting for me, mark read/done updates counter, click navigates to MR/comment/check deep link, empty/loading/error, j/k/Enter keyboard, screen reader result count.
    2. Implement Inbox page/list; replace dashboard mock attention/widgets with typed data or unavailable state; wire counters from Inbox/dashboard API.
    3. Add nav item and route `/dashboard/inbox`; ensure gui-tree/router consistent.
    4. Log `[ui.inbox] {action, filter, count, result}`.
  - Logging: `[ui.inbox]` DEBUG load/filter; INFO mark read/done; ERROR API.
  - Acceptance: tests green; dashboard widgets link to filtered inbox; counters sync.

- [ ] Task 17: Implement command palette with scoped search and actions
  - Files: new `src/components/organisms/CommandPalette.vue`, new `src/composables/useCommandPalette.ts`, `src/App.vue`, `src/api/search.ts`, `src/router/index.ts` (navigation helpers if needed), locales, tests `src/__tests__/CommandPalette.spec.ts`, update `src/__tests__/Navigation.spec.ts`
  - Subtasks:
    1. Write unit tests (red): Ctrl+K and `/` open; Esc closes/focus return; scope tabs; qualifiers `is:open`/`author:`/`branch:`; arrow/Enter navigation; `aria-activedescendant`; empty state; actions New class/Run validation/Open MR/Switch branch; result metadata (type icon/label/IRI).
    2. Implement palette without new dependencies; reuse ui-kit primitives/tokens; wire actions to router/dialogs or unavailable explanation.
    3. Ensure existing header search remains functional and `/` doesn't trigger in text inputs.
    4. Log `[ui.command-palette] {action, scope, queryLength, resultCount}` (no raw query if sensitive? query length or sanitized).
  - Logging: `[ui.command-palette]` DEBUG open/scope/select; INFO action; ERROR search API.
  - Acceptance: tests green; keyboard/ARIA verified; no new icon library.

- [ ] Task 18: Phase 4 E2E and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (inbox/palette), `tests/e2e/specs/design/a11y.spec.ts`
  - Subtasks:
    1. E2E: inbox filters/mark done/navigation; palette open via Ctrl+K and `/`, scopes, actions, Esc focus return.
    2. Keyboard-only and axe checks; annotate `// Validates: REQ-FR-ui.experience.notification-inbox`, `command-palette`.
  - Logging: E2E traces.
  - Acceptance: Phase 4 E2E/a11y green.

### Phase 5: Entity history, overview, releases

- [ ] Task 19: Implement entity History/Blame panel and deep links
  - Files: new `src/components/organisms/EntityHistoryPanel.vue`, `src/components/organisms/PropertyPanel.vue` (tab/entry), `src/pages/OntologyWorkspace.vue`, `src/composables/useVersionContext.ts`, `src/composables/useNavigationState.ts`, `src/api/ontology.ts`/`versioning.ts`, locales, tests `src/__tests__/EntityHistoryPanel.spec.ts`, update `src/__tests__/OntologyWorkspaceViews.spec.ts`
  - Subtasks:
    1. Write unit tests (red): History tab for class/property/individual, commit list author/time/message, select commit shows semantic diff, last-change commit per axiom (Blame), Copy IRI/Permalink, URL `?ref=...&entity=...` restore, empty/error states, keyboard.
    2. Implement panel with typed history/diff API; integrate into PropertyPanel/workspace without growing `OntologyWorkspace.vue` excessively.
    3. Add clipboard actions with accessible feedback; update navigation state.
    4. Log `[ui.entity-history] {action, entityId, ref, commitSha, result}`.
  - Logging: `[ui.entity-history]` DEBUG load/select; INFO copy actions; ERROR API.
  - Acceptance: tests green; deep link restores context; panel accessible.

- [ ] Task 20: Implement ontology Overview page and onboarding checklist
  - Files: new `src/pages/OntologyOverviewPage.vue`, new `src/components/organisms/OnboardingChecklist.vue`, `src/router/index.ts`, `src/api/ontology.ts`/`org.ts`/`validation.ts`/`versioning.ts`, locales, tests `src/__tests__/OntologyOverviewPage.spec.ts`
  - Subtasks:
    1. Write unit tests (red): description, metrics classes/properties/individuals/axioms, last validation, recent commits/MRs, members, checklist items/links, completed/dismissed state, skip without blocking, loading/empty/error, 320px/keyboard.
    2. Implement page + checklist; use real typed data where available, explicit unavailable states otherwise.
    3. Add route `/project/:id/overview` and link from project/workspace navigation.
    4. Log `[ui.overview] {action, projectId, section, result}`.
  - Logging: `[ui.overview]` DEBUG load; INFO checklist action; ERROR API.
  - Acceptance: tests green; checklist links to real flows; route in gui-tree/router.

- [ ] Task 21: Implement Releases page and publish integration
  - Files: new `src/pages/ReleasesPage.vue`, new `src/components/organisms/ReleaseList.vue`, `src/api/releases.ts`, `src/components/ontology/PublishSnapshotDialog.vue`, `src/pages/PublicOntologyPage.vue`, `src/router/index.ts`, locales, tests `src/__tests__/ReleasesPage.spec.ts`, update `src/__tests__/PublishSnapshotDialog.spec.ts`
  - Subtasks:
    1. Write unit tests (red): release list with tag/version/date/author/public link, changelog from commits, diff link to previous release, optimistic publishing status, error notification/retry, history preserved, Maintainer+ publish action vs disabled for others.
    2. Implement Releases page/list and wire publish dialog to typed releases API; link public snapshot to PublicOntologyPage; show immutable public link.
    3. Handle unavailable backend honestly.
    4. Log `[ui.releases] {action, projectId, releaseId, status}`.
  - Logging: `[ui.releases]` DEBUG load; INFO publish/retry; ERROR API.
  - Acceptance: tests green; public link opens read-only page; publish permissions reflected.

- [ ] Task 22: Phase 5 E2E and a11y tests
  - Files: `tests/e2e/specs/gui/flows/review-workflow.spec.ts` (history/overview/releases), `tests/e2e/specs/design/a11y.spec.ts`, `tests/e2e/specs/design/pilot.spec.ts`
  - Subtasks:
    1. E2E: history deep link, copy actions, overview checklist, releases list/publish/error, public link.
    2. Keyboard/a11y/320px/dark-light checks; annotate `// Validates: REQ-FR-ui.experience.entity-history`, `ontology-overview`, `release-publishing`.
  - Logging: E2E traces.
  - Acceptance: Phase 5 E2E/a11y green.

### Phase 6: Cross-cutting completion

- [ ] Task 23: i18n parity, design manifest/states refresh, and Antora documentation
  - Files: `apps/services/frontend/src/locales/ru.json`, `en.json`, `design/component-states.md`, `design/manifest.json` (regenerated), `docs/antora/user-guide/modules/ROOT/pages/versioning.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/design-system.adoc`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc`, `AGENTS.md` (only if structure map needs new pages/components)
  - Subtasks:
    1. Audit new UI strings for `useI18n` usage; verify en/ru key parity with existing tests/scripts.
    2. Update component states for new core components and regenerate manifest; run `pnpm design:validate`.
    3. Update Antora user/developer docs for revision context, commit dialog, Semantic Diff, MR detail/checks/approvals, inbox, command palette, history, overview, releases; document test/design gates.
    4. Log doc/check results in task evidence; no runtime code logs.
  - Logging: capture command outputs; docs updates are static.
  - Acceptance: locale parity green; `design:validate` green; docs describe implemented flows and verification commands.

- [ ] Task 24: Update `specs/traceability.yaml` for new test suites and revalidate
  - Files: `specs/traceability.yaml` (submodule; test-suite/validates entries only), `specs/index/` and `specs/manifest.json` (regenerated via SDD reindex)
  - Subtasks:
    1. Add entries for new frontend test files and E2E specs created in this plan; include `// Validates: REQ-...` mappings; remove stale entries for deleted/renamed test files.
    2. Do not modify requirement/ADR content; follow `specs/AGENTS.md` / SDD protocol (`specs_reindex {check:true, write:true}` after edits, or `/sdd` if available).
    3. Run targeted `specs_validate` for changed traceability and confirm index fresh.
  - Logging: capture SDD tool output; no runtime UI logs.
  - Acceptance: traceability entries present; index fresh; no requirement/ADR content changed.

- [ ] Task 25: Final verification, cleanup, and report
  - Files: no new production files; update plan checklist statuses if process allows; remove temporary artifacts.
  - Subtasks:
    1. Run full frontend gates from `apps/services/frontend`: `pnpm design:validate`, `pnpm typecheck`, `pnpm lint:ci`, `pnpm test`, `pnpm build`.
    2. Run targeted Playwright suites: review workflow, versioning, merge requests, design/a11y/visual; capture results.
    3. Verify no `.tmp`, no `.pen`, no raw hex/rgba, no hardcoded UI strings; verify dark/light and 320px/keyboard paths.
    4. Produce final report per prompt format: phases implemented, FR acceptance coverage, design artifacts, route reconciliation, commands/results, not implemented/unavailable backend endpoints, risks/follow-ups.
  - Logging: final report includes exact commands and results; no new logs in app code.
  - Acceptance: all acceptance criteria above checked; unresolved backend dependencies explicitly listed; no unverified claims.
