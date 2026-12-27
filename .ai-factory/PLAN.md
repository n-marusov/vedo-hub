# Implementation Plan: Terminology Refactor — User Workspace vs Ontology Editor

Branch: feature/m7-mvp-acceptance-security-demo-readiness (current; fast plan, no branch creation)
Created: 2026-12-27
Refined: 2026-12-27 (`$aif-improve`, all approved findings applied; aligned with GUI component reuse/style unification baseline)

## Settings
- Testing: yes — update `AppShellStandalone.spec.ts` and `ShellPermissions.spec.ts` regression tests; run targeted Vitest, typecheck, lint, `design:validate` (including `manifest:check` and `style:unification`) and spec validators
- Logging: verbose — preserve existing structured logging (`logUiEvent`); no new `console.log`; record sdd operation/path/sha256/index_state and validator output
- Docs: yes — mandatory documentation checkpoint; update Antora references to the ontology editor and the Project container wording

## Roadmap Linkage
Milestone: "none"
Rationale: Skipped by user.

## Terminology Contract (source of truth)

| Concept | Russian UI | English UI | Route | Scope |
|---|---|---|---|---|
| User-level area | **Рабочее пространство** | Workspace | `/dashboard/*` | Global shell: Главная, Входящие, Группы, Проекты, Все запросы, Коммиты, Комментарии, Развёртывания |
| Project container | **Проект** | Project | `/project/:id/*` | Access/versioning unit; 1:1 with Ontology |
| Ontology editing screen | **Редактор онтологии** (full), **Редактор** (sidebar) | Ontology Editor / Editor | `/project/:id/workspace` (unchanged) | ClassTree, GraphVisualization, PropertyPanel, revision switcher, AI Import, Save/Commit/Publish |

Rules:
- `nav.workspace` stays reserved for the user-level Workspace; new `nav.project_editor` is used for the project sidebar item.
- `/project/:id/workspace` and `/ontology/:id/workspace` remain canonical routes; `OntologyWorkspace.vue` and route name `ontology-workspace` stay internal names in this refactor.
- Global breadcrumbs (`groups/projects/dashboard.breadcrumb_workspace`, `useProjectBreadcrumbs`) keep «Рабочее пространство».

## Tasks

### Phase 0 — Shared terminology contract (specs, design contract, i18n)

- [ ] **Task 1: Update the SDD glossary via `sdd`**
  - Spec artifact: `glossary` → `specs/glossary.md`.
  - Ensure the write-capable `sdd-specs-write` MCP server (`--allow-write`, per `.mcp.json`) is available; `specs_meta` must report `index_state=fresh`.
  - Add under `### Платформа VEDO Core (VEDO Core)` (as `####` entries, following the existing `> aliases:` + backticked-slug format) and add nested TOC entries:
    - **Рабочее пространство (Workspace)** — пользовательская область `/dashboard/*` (Главная, Входящие, Группы, Проекты, Все запросы, Коммиты, Комментарии, Развёртывания).
    - **Редактор онтологии (Ontology Editor)** — проектный экран редактирования онтологии `/project/:id/workspace` (дерево классов, граф, инспектор свойств, переключатель ревизий, AI Import, Save/Commit/Publish); добавить примечание, что `VEDO Editor` остаётся брендовым названием фронтенда и не равен этому экрану.
  - Update **Проект (Project)**: replace «среда (workspace) для совместной разработки» (line 747) with «контейнер проекта (project container)» and explicitly reference the editor/workspace distinction; keep the 1:1 Project ↔ Ontology invariant.
  - Update glossary line 935 «живого editing workspace» → «живого редактора онтологии»; audit remaining `workspace` occurrences in `specs/glossary.md` and leave only product/brand uses that are explicitly justified.
  - Workflow: `specs_artifact {id:"glossary"}` → full content + `file_sha` → `specs_upsert {id:"glossary", content, replace:true, expected_sha256, dry_run:true}` → show diff → write → `specs_meta` (`fresh`). Do not edit `specs/` manually.
  - Logging: record sdd response fields (`operation`, `path`, `sha256`, `index_state`); no runtime logs.

- [ ] **Task 2: Align FR artifacts via `sdd`**
  - `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`:
    - Replace «Ontology Workspace» / «рабочая область онтологии» with «Редактор онтологии (Ontology Editor)» in F1, F3, description and AC-1.
    - Add keyFact F7 with `source: UC-org.projects.manage-project-lifecycle` and acceptance criterion AC-7 defining the terminology: user-level «Рабочее пространство» / Workspace for `/dashboard/*`; project sidebar item «Редактор» / Editor; page title «Редактор онтологии» / Ontology Editor; route `/project/:id/workspace` unchanged.
    - Keep AC-6 wording about the global «Рабочее пространство» block and project section «Проект».
    - Preserve the refactoring baseline already present in the working-tree artifact: keep AC-2 wording with the `style:unification` gate and existing F6/AC-6 project-scoped sidebar facts; add F7/AC-7 on top of the current `specs_artifact` content and current SHA.
  - `REQ-FR-ui.experience.ontology-overview` → `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`:
    - F1: «После создания проекта пользователь попадает в редактор онтологии; Overview является точкой входа проекта…» instead of «в workspace».
  - `REQ-FR-ui.experience.revision-context` → `specs/fun-req/REQ-FR-ui.experience.revision-context.yaml`:
    - Summary, description and AC-1: «рабочая область онтологии» → «редактор онтологии».
  - `REQ-FR-org.organization.project-creation` → `specs/fun-req/REQ-FR-org.organization.project-creation.yaml`:
    - AC-8: redirect в редактор онтологии `/project/:id/workspace` (route literal unchanged).
  - Workflow per artifact: `specs_artifact` → full content + `file_sha` → `specs_upsert {replace:true, expected_sha256, dry_run:true}` → show diff → write → `specs_meta` (`fresh`).
  - Logging: record per-artifact operation/path/sha256/diff summary; no runtime logs.

- [ ] **Task 3: Align US/UC wording via `sdd`**
  - `US-org.projects.create` → `specs/user-stories/US-org.projects.create.feature`:
    - Scenarios at lines 31 and 60–61: «workspace проекта» / «workspace созданного проекта» → «редактор онтологии проекта» / «редактор онтологии созданного проекта»; keep route literal `/project/:id/workspace`.
  - `UC-org.projects.manage-project-lifecycle` → `specs/use-cases/UC-org.projects.manage-project-lifecycle.puml`:
    - Steps 46–47: same wording change; keep route literal.
  - Workflow: same sdd dry_run → write → `specs_meta`; `.puml` uses full-content upsert only (no `specs_status_transition`).
  - Logging: record sdd operations; no runtime logs.

- [ ] **Task 4: Align conflicting ADR and remaining spec wording via `sdd`**
  - `ADR-DES.API.organization-rest-endpoints` → `specs/adr/ADR-DES.API.organization-rest-endpoints.md` line 110: replace «Project — это workspace-контейнер» with «Project — это контейнер проекта (project container)»; preserve the ADR decision and its Russian status field.
  - `ADR-DES.API.rest-graphql-mutation-boundary` → `specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md` line 104: replace «write-операция на workspace» with «write-операция в редакторе онтологии».
  - Audit all spec occurrences: `rg -n -i "workspace" specs --glob '!specs/index/**' --glob '!specs/archive/**' --glob '!specs/known-issues.md'`.
  - For `editing workspace` in `ADR-DES.INFRA.publishing-extension` (`specs/adr/ADR-DES.INFRA.publishing-extension.md`, lines 19, 29, 77) and `REQ-NFR-stack.functional-suitability.publishing-extension` (`specs/nonfun-req/REQ-NFR-stack.functional-suitability.publishing-extension.yaml:32`), update to «редактор онтологии» when it means the UI editing surface; otherwise leave with an explicit note that it is an architecture term.
  - Leave unchanged and record as intentional: `cargo workspace`, `workspace.dsl`, `--workspace-*` tokens, `specs/contracts/rest/vedo-api.openapi.yaml` legacy `Workspace` tags, and historical `specs/known-issues.md` entries.
  - Workflow: `specs_artifact` → `specs_upsert {replace:true, expected_sha256, dry_run:true}` → diff → write → `specs_meta` (`fresh`); ADR status is not changed via `specs_status_transition`.
  - Logging: record sdd operations and the audit grep result; no runtime logs.

- [ ] **Task 5: Update the design contract first**
  - Files: `design/gui-tree.yaml`, `design/component-states.md`; preserve the refactoring's `design/manifest.json` and shared-primitive entries.
  - `design/gui-tree.yaml:203`: `ProjectSidebar` item `label: Workspace` → `label: Editor` (route stays `/project/:id/workspace`).
  - `design/component-states.md`: update the editor-screen references at line 25 («Workspace загружает `GET /ontologies/:id/properties`…» → «Редактор онтологии загружает…») and line 98 («Workspace desktop grid» → «Редактор онтологии: desktop grid»); reword the new `Panel` row at line 10 («плоская workspace-поверхность» → «плоская поверхность панели») so a generic shared primitive does not reuse the product-level Workspace term; keep line 99 («без навигации авторизованного workspace») and `design/gui-tree.yaml:420` («workspace shell») because they describe the global authenticated shell; keep `--workspace-*` tokens, component names, internal comments (`workspace-style`/`workspace-aligned`) and `.pen` archive references untouched.
  - Verify that the refactoring's shared primitives (`Panel`, `StatCard`, `LinkButton`, `ProjectPage`, `ProjectContextBar`, `ListPagePanel`) contain no editor-screen "Workspace" labels and that the style-unification gate remains green; do not rename components or manifest entries.
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`), `REQ-NFR-ui.usability.style-unification` (`specs/nonfun-req/REQ-NFR-ui.usability.style-unification.yaml`), `REQ-NFR-ui.usability.design-system-consistency` (`specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`), `ADR-DES.UI.design-system-contract` (`specs/adr/ADR-DES.UI.design-system-contract.md`), `glossary` (`specs/glossary.md`).
  - Logging: record `pnpm -C apps/services/frontend design:validate` command and exit code (it now runs `manifest:check`, `style:unification` and `gui-tree:validate`); regenerate `design/manifest.json` with `pnpm manifest:generate` only if a component contract changes.

- [ ] **Task 6: Update the i18n dictionary**
  - Files: `apps/services/frontend/src/locales/ru.json`, `apps/services/frontend/src/locales/en.json`.
  - Add `nav.project_editor`: `"Редактор"` / `"Editor"`.
  - Update:
    - `ontology_workspace.page_label`: `"Редактор онтологии"` / `"Ontology Editor"` (used by `OntologyWorkspace.vue:3`).
    - `ontology_workspace.toolbar_label`: `"Панель инструментов редактора онтологии"` / `"Ontology editor toolbar"` (used by `OntologyToolbar.vue:4`).
    - `overview.open_workspace`: `"Открыть редактор"` / `"Open editor"` (used by `OntologyOverviewPage.vue:20`, `VersioningPage.vue:61`).
    - `projects.action_workspace`: `"Открыть редактор"` / `"Open editor"` (used by `ProjectRow.vue:107`).
    - `projects.page_hint`: `"Каталог проектов: откройте редактор онтологии, обзор проекта или форкните демо-проект."` / `"Project catalog: open the ontology editor or overview, or fork a demo project."` (used by `ProjectsPage.vue:9`).
    - `palette.command_switch_branch_subtitle`: `"Открыть контекст ревизии в редакторе онтологии"` / `"Open revision context in the ontology editor"` (used by `useCommandPalette.ts:88`).
  - Keep `nav.workspace` and `groups/projects/dashboard.breadcrumb_workspace` unchanged; keep global strings `dashboard.fork_desc`, `fork_dialog.description` and `login.hero_title` unchanged.
  - Run locale key-parity tests (`LocalizationPlural.spec.ts`, `LocalizationAndErrors.spec.ts`).
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`), `glossary` (`specs/glossary.md`).
  - Logging: none; no `console.log`.

**Phase 0 DoD**
- `sdd` `specs_meta` reports `index_state=fresh`; no `.tmp` directory remains; `bash tools/scripts/specs-validate.sh --fast` exits 0.
- Verifies `glossary` terms, `REQ-FR-ui.experience.gui-implementation` AC-1/AC-7, `REQ-FR-ui.experience.ontology-overview` AC-1, `REQ-FR-ui.experience.revision-context` AC-1, `REQ-FR-org.organization.project-creation` AC-8, `US-org.projects.create`, `UC-org.projects.manage-project-lifecycle`, the ADR/spec wording audit from Task 4, and the refactoring gates `REQ-NFR-ui.usability.style-unification` AC-6 and `REQ-NFR-ui.usability.design-system-consistency` AC-6.
- `pnpm -C apps/services/frontend design:validate` exits 0, including `manifest:check`, `style:unification` and `gui-tree:validate`; ru/en locale key parity tests are green.
- Commit the phase changes after these criteria pass using Commit 1 below: commit `specs/` changes inside the `specs` submodule first, then commit the parent repo (gitlink + `design/` + `locales/`); keep the pre-existing GUI refactoring baseline separate (or include it deliberately; see Risks).

### Phase 1 — Frontend navigation, UI labels and E2E selector

- [ ] **Task 7: Add/update the terminology regression test first (TDD RED)**
  - Files: `apps/services/frontend/src/__tests__/AppShellStandalone.spec.ts`, `apps/services/frontend/src/__tests__/ShellPermissions.spec.ts`.
  - `AppShellStandalone.spec.ts`:
    - On `/dashboard/home`, global sidebar items include `nav.home` and no `project.editor` item; existing line 133 `project.workspace` assertion → `project.editor`.
    - On `/project/:id/workspace`, the sidebar contains only project-scoped items (every item has `section` = `t('nav.project_section')`, no `nav.home`), the project item uses key `project.editor` and its label equals `t('nav.project_editor')` (default English locale: `"Editor"`), distinct from `t('nav.workspace')` (`"Workspace"`); existing line 148 `project.workspace` → `project.editor`. This preserves the refactoring's project-scoped sidebar behavior from F6/AC-6.
  - `ShellPermissions.spec.ts:107,122`: update project-route expectations from `'Workspace'` to `'Editor'` (active project item and accessible sidebar names list); keep global breadcrumb `'Workspace'` expectations in `ProjectPage.spec.ts`, `CreateProjectPage.spec.ts`, `CreateGroupPage.spec.ts`, `GroupDetailPage.spec.ts`, `ProjectsPage.spec.ts` unchanged.
  - Add `// Validates: REQ-FR-ui.experience.gui-implementation`.
  - BDD naming: `'should <expected> when <condition>'`; anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Run the targeted tests and confirm they fail before Task 8.
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`) AC-6/AC-7.
  - Logging: no new runtime logs; existing test setup only.

- [ ] **Task 8: Implement the project editor label**
  - `apps/services/frontend/src/layouts/AppShell.vue`: `projectNavItems` item key `project.editor`, label `t('nav.project_editor')`; keep global `mainItems`, `WorkspaceSidebar`/`MobileNavDrawer` heading fallback on `t('nav.workspace')`, and the refactored project-scoped sidebar logic (`sidebarItems` returns only `projectNavItems` on project routes; heading uses `t('nav.project_section')`); `useProjectBreadcrumbs` unchanged.
  - `apps/services/frontend/src/router/index.ts`: meta title `'Ontology Editor'`; keep `/project/:id/workspace` and `/ontology/:id/workspace` unchanged.
  - `apps/services/frontend/src/components/workspace/WorkspaceBottomPanel.vue:32`: default aria label `'Workspace panel'` → `'Ontology editor panel'` (user-facing fallback).
  - Keep the refactoring's shared component reuse and style unification: do not introduce raw `<button>` elements, local shared-control `.btn*`/`.tab*`/`.form-*`/`.ui-*` styles, or duplicate page frames; use `ProjectPage`, `ProjectContextBar`, `Panel`, `Tab`, `LinkButton`, `PrimaryButton` and `GhostButton` where touching pages/components; keep the global `nav.workspace` breadcrumb root in `ProjectPage`/`useProjectBreadcrumbs` and `ProjectContextBar` free of hardcoded editor labels.
  - Update any remaining project-sidebar label assertions in frontend tests (`project.workspace` → `project.editor`, `'Workspace'` → `'Editor'` on project routes) while leaving global Workspace breadcrumb expectations unchanged.
  - Run targeted tests, typecheck, and `pnpm -C apps/services/frontend design:validate` (including `style:unification` and `manifest:check`).
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`) AC-1/AC-6/AC-7; `REQ-FR-org.organization.project-creation` (`specs/fun-req/REQ-FR-org.organization.project-creation.yaml`) AC-8 (route unchanged); `REQ-FR-ui.experience.project-breadcrumb-origin` (`specs/fun-req/REQ-FR-ui.experience.project-breadcrumb-origin.yaml`) AC-1–AC-3; `REQ-NFR-ui.usability.style-unification` (`specs/nonfun-req/REQ-NFR-ui.usability.style-unification.yaml`) AC-1/AC-6; `REQ-NFR-ui.usability.design-system-consistency` (`specs/nonfun-req/REQ-NFR-ui.usability.design-system-consistency.yaml`) AC-6.
  - Logging: preserve existing `logUiEvent` calls; no new `console.log`.

- [ ] **Task 9: Update the E2E page-object aria selector**
  - File: `tests/e2e/pages/ontology-workspace.page.ts`.
  - Update line 255: `getByRole('main', { name: /ontology workspace/i })` → `getByRole('main', { name: /ontology editor/i })` because `ontology_workspace.page_label` becomes `"Ontology Editor"`; update the line 3 comment to «ontology editor».
  - Keep internal identifiers/testids (e.g. `workspace-create`, `workspace-save`, `data-testid` values) unchanged.
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`) AC-1/AC-7.
  - Logging: none.

**Phase 1 DoD**
- Verifies `REQ-FR-ui.experience.gui-implementation` AC-1/AC-6/AC-7, `REQ-FR-org.organization.project-creation` AC-8, and keeps `REQ-NFR-ui.usability.style-unification` AC-6 and `REQ-NFR-ui.usability.design-system-consistency` AC-6 green.
- `pnpm -C apps/services/frontend test -- src/__tests__/AppShellStandalone.spec.ts src/__tests__/ShellPermissions.spec.ts src/__tests__/LocalizationPlural.spec.ts src/__tests__/LocalizationAndErrors.spec.ts` exits 0.
- `pnpm -C apps/services/frontend typecheck` exits 0; `pnpm -C apps/services/frontend lint:ci` exits 0; `pnpm -C apps/services/frontend design:validate` exits 0, including `manifest:check` and `style:unification`.
- `rg -n "ontology workspace" tests/e2e/pages/ontology-workspace.page.ts` returns no selector/comment references to the old aria label.
- Commit the phase changes after these criteria pass using Commit 2 below.

### Phase 2 — Documentation and traceability

- [ ] **Task 10: Update documentation references**
  - `docs/antora/user-guide/modules/ROOT/pages/versioning.adoc`: lines 8, 20, 23, 26 and 136 — replace editor-screen «workspace» / «workspace toolbar» with «editor» / «editor toolbar»; keep line 177 «authenticated workspace shell» (global shell) unchanged.
  - `docs/antora/user-guide/modules/ROOT/pages/query-abox-and-collaboration.adoc:15`: «The workspace ABox view supports» → «The editor ABox view supports».
  - `docs/antora/ontology-editor/modules/ROOT/pages/classes.adoc:13`: «Open the ontology workspace.» → «Open the ontology editor.»
  - `docs/antora/ontology-editor/modules/ROOT/pages/properties.adoc:32`: «…in the ontology workspace.» → «…in the ontology editor.»
  - `docs/antora/ontology-editor/modules/ROOT/pages/quickstart.adoc:23`: «The ontology workspace opens…» → «The ontology editor opens…»
  - `docs/antora/ontology-editor/modules/ROOT/pages/versioning.adoc:50,74`: replace «the workspace» with «the editor».
  - `docs/antora/developer-guide/modules/ROOT/pages/project-ontology-model.adoc`: line 4 description `Project is the workspace container` → `Project is the project container`; line 17 «the Project is the workspace» → «the Project is the project container»; line 28 «Workspace container:» → «Project container:».
  - `docs/antora/developer-guide/modules/ROOT/pages/organization-model.adoc:22`: «Project (workspace)» → «Project (container)»; keep line 71 «into the user's workspace» unchanged (user-level Workspace).
  - Keep `docs/antora/user-guide/modules/ROOT/pages/ontology-editing.adoc:80` «personal workspace» unchanged (user-level Workspace); confirm «Ontology Editor» wording remains correct.
  - Specs: `glossary` (`specs/glossary.md`), `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`).
  - Logging: none.

- [ ] **Task 11: Update traceability for the modified tests**
  - Inspect `specs/traceability.yaml` `verifiedBy` for `REQ-FR-ui.experience.gui-implementation`; add `apps/services/frontend/src/__tests__/AppShellStandalone.spec.ts` and `apps/services/frontend/src/__tests__/ShellPermissions.spec.ts` if missing; preserve traceability entries for the refactoring's shared-component tests (`Panel.spec.ts`, `ProjectPage.spec.ts`, `ProjectContextBar.spec.ts`, `StatCard.spec.ts`) and add them if the refactoring left them untracked; remove stale triples for changed/renamed test files if any. Note: `tests/e2e/pages/ontology-workspace.page.ts` is a page object, not a test suite — do not add it as a `test_path`; record that decision if checked.
  - Preserve the dirty `specs/` submodule baseline from the GUI/style-unification refactoring (`REQ-FR-ui.experience.gui-implementation` AC-2/F6/AC-6, `REQ-NFR-ui.usability.style-unification`, `REQ-NFR-ui.usability.design-system-consistency`, `ADR-DES.UI.design-system-contract`) when running sdd upserts/reindex.
  - Run `specs_reindex {check:true, write:true}` via sdd and confirm `specs_meta` reports `index_state=fresh`; if `drift.manifest` remains, regenerate `specs/manifest.json` and `specs/index/` with `python3 scripts/ci/build_manifest.py` and `python3 scripts/ci/build_index.py` per `specs/AGENTS.md`.
  - Specs: `REQ-FR-ui.experience.gui-implementation` (`specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`), `specs/traceability.yaml`.
  - Logging: record reindex operation/drift/`corpus_sha256`.

**Phase 2 DoD**
- Verifies the `glossary` terminology is reflected in docs and `REQ-FR-ui.experience.gui-implementation` AC-7.
- `rg -n -i "workspace toolbar|workspace ABox|Project is the workspace|Project \\(workspace\\)|ontology workspace" docs/antora` returns no stale editor-screen references; remaining matches must be user-level Workspace or global shell wording and are listed in the phase notes.
- `specs_meta.index_state=fresh`; `bash tools/scripts/specs-validate.sh --fast` exits 0.
- Commit the phase changes after these criteria pass using Commit 3 below.

## Files to Modify

- `specs/glossary.md`
- `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`
- `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`
- `specs/fun-req/REQ-FR-ui.experience.revision-context.yaml`
- `specs/fun-req/REQ-FR-org.organization.project-creation.yaml`
- `specs/user-stories/US-org.projects.create.feature`
- `specs/use-cases/UC-org.projects.manage-project-lifecycle.puml`
- `specs/adr/ADR-DES.API.organization-rest-endpoints.md`
- `specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`
- `specs/adr/ADR-DES.INFRA.publishing-extension.md` (only if `editing workspace` means the editor screen)
- `specs/nonfun-req/REQ-NFR-stack.functional-suitability.publishing-extension.yaml` (only if `editing workspace` means the editor screen)
- `specs/traceability.yaml`
- `specs/manifest.json`, `specs/index/*` (generated via sdd/reindex; commit together with artifacts)
- `design/gui-tree.yaml`
- `design/component-states.md`
- `design/manifest.json` (generated; preserve refactoring primitives, regenerate only if component contracts change)
- `apps/services/frontend/src/locales/ru.json`
- `apps/services/frontend/src/locales/en.json`
- `apps/services/frontend/src/layouts/AppShell.vue`
- `apps/services/frontend/src/router/index.ts`
- `apps/services/frontend/src/components/workspace/WorkspaceBottomPanel.vue`
- `apps/services/frontend/src/__tests__/AppShellStandalone.spec.ts`
- `apps/services/frontend/src/__tests__/ShellPermissions.spec.ts`
- `tests/e2e/pages/ontology-workspace.page.ts`
- `docs/antora/user-guide/modules/ROOT/pages/versioning.adoc`
- `docs/antora/user-guide/modules/ROOT/pages/query-abox-and-collaboration.adoc`
- `docs/antora/ontology-editor/modules/ROOT/pages/classes.adoc`
- `docs/antora/ontology-editor/modules/ROOT/pages/properties.adoc`
- `docs/antora/ontology-editor/modules/ROOT/pages/quickstart.adoc`
- `docs/antora/ontology-editor/modules/ROOT/pages/versioning.adoc`
- `docs/antora/developer-guide/modules/ROOT/pages/project-ontology-model.adoc`
- `docs/antora/developer-guide/modules/ROOT/pages/organization-model.adoc`

## Risks & Considerations

- **`specs/` is a git submodule.** Commit the spec artifacts and generated index inside the `specs` submodule first, then update the gitlink in the parent repository.
- **sdd write gate.** `.mcp.json` declares `sdd-specs-write` with `--allow-write`; if the session only exposes the read-only server, mount/use the write server. Every `specs_upsert` starts with `dry_run:true` and waits for diff confirmation; never bypass sdd with manual `specs/` edits.
- **Uncommitted GUI refactoring baseline.** The worktree already contains the GUI component-reuse and style-unification refactoring: shared primitives (`Panel`, `StatCard`, `LinkButton`, `ProjectPage`, `ProjectContextBar`, `ListPagePanel`), composables (`useProjectBreadcrumbs`, `useProjectOrigin`), `unification.css`, `check-style-unification.mjs`, `package.json` `style:unification`, refactored pages, updated `design/component-states.md`/`design/manifest.json`, and dirty `specs/` updates (`REQ-FR-ui.experience.gui-implementation` AC-2/F6/AC-6, `REQ-NFR-ui.usability.style-unification`, `REQ-NFR-ui.usability.design-system-consistency`, `ADR-DES.UI.design-system-contract`). Treat it as baseline: do not revert, reformat, or duplicate it; preserve shared components; commit the refactoring separately before Phase 0 or deliberately include it in Commit 1 rather than staging hunks blindly.
- **Style unification and shared component contract.** `design:validate` now includes `manifest:check` and `style:unification`; do not add raw `<button>` elements or local `.btn*`/`.tab*`/`.form-*`/`.ui-*` shared-control styles in pages/components; keep required primitives in `design/manifest.json`; `OntologyWorkspace.vue` is an allowlisted standalone editor shell. Shared `ProjectPage`/`useProjectBreadcrumbs`/`ProjectContextBar` keep the global `nav.workspace` breadcrumb root and carry no editor-screen "Workspace" labels.
- **Do not remove `nav.workspace`.** Global shell, `WorkspaceSidebar`/`MobileNavDrawer` fallback, and breadcrumbs depend on it.
- **Do not rename the route or internal component in this pass.** Deep links and tests rely on `/project/:id/workspace`; only user-facing terminology changes.
- **Layout tokens are not UI terminology.** Keep `--workspace-*` CSS variables, internal component names, and `data-testid` values unchanged.
- **E2E selector coupling.** `tests/e2e/pages/ontology-workspace.page.ts:255` locates the page by the `aria-label` from `ontology_workspace.page_label`; it must change in the same phase as the locale value.
- **Documentation scope.** Do not rewrite genuine user-level Workspace references (`personal workspace`, `authenticated workspace shell`, fork into user's workspace) or architecture/code terms (`cargo workspace`, `workspace.dsl`, OpenAPI legacy `Workspace`).

## Test Coverage

- Frontend targeted Vitest: `pnpm -C apps/services/frontend test -- src/__tests__/AppShellStandalone.spec.ts src/__tests__/ShellPermissions.spec.ts src/__tests__/LocalizationPlural.spec.ts src/__tests__/LocalizationAndErrors.spec.ts`
- Frontend typecheck/lint: `pnpm -C apps/services/frontend typecheck`, `pnpm -C apps/services/frontend lint:ci`
- Design contract: `pnpm -C apps/services/frontend design:validate` (runs `manifest:check`, `style:unification`, `gui-tree:validate`)
- Specs: `sdd` `specs_meta` fresh, `bash tools/scripts/specs-validate.sh --fast`
- Grep checks:
  - `rg -n "nav\\.workspace|nav\\.project_editor|ontology_workspace\\.page_label" apps/services/frontend/src`
  - `rg -n "project\\.workspace" apps/services/frontend/src` (expect no matches after Task 8)
  - `rg -n "ontology workspace" tests/e2e/pages/ontology-workspace.page.ts` (expect no matches after Task 9)
  - `rg -n -i "workspace toolbar|workspace ABox|Project is the workspace|Project \\(workspace\\)|ontology workspace" docs/antora` (expect only justified user-level/global shell matches)
  - `rg -n -i "workspace" specs --glob '!specs/index/**' --glob '!specs/archive/**' --glob '!specs/known-issues.md'` (audit; leave only intentional architecture/API/token/legacy uses)

## Acceptance Criteria

- [ ] All targeted frontend tests pass: `pnpm -C apps/services/frontend test -- src/__tests__/AppShellStandalone.spec.ts src/__tests__/ShellPermissions.spec.ts src/__tests__/LocalizationPlural.spec.ts src/__tests__/LocalizationAndErrors.spec.ts`
- [ ] `ShellPermissions.spec.ts` project-route expectations use `'Editor'`; global routes and breadcrumbs still use `'Workspace'`.
- [ ] Refactored shared primitives (`ProjectPage`, `ProjectContextBar`, `Panel`, `StatCard`, `LinkButton`, `ListPagePanel`) remain in `design/manifest.json`; `style:unification` reports 0 violations.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0)
- [ ] No B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [ ] Traceability annotations present (`// Validates: REQ-...`) and `specs/traceability.yaml` consistent
- [ ] `specs/glossary.md` defines «Рабочее пространство» and «Редактор онтологии», updates «Проект», and has no conflicting editor-screen «workspace» wording
- [ ] Updated FR/US/UC/ADR artifacts pass `sdd` validation with `specs_meta.index_state=fresh`
- [ ] Global sidebar retains «Рабочее пространство»; project sidebar item shows «Редактор» / «Editor»; page label is «Редактор онтологии» / «Ontology Editor»
- [ ] `/project/:id/workspace` and `/ontology/:id/workspace` remain valid routes
- [ ] E2E page object locates the main region by `/ontology editor/i`; no stale `/ontology workspace/i` selector remains
- [ ] `WorkspaceBottomPanel.vue` default aria label is `'Ontology editor panel'`
- [ ] `pnpm -C apps/services/frontend design:validate` exits 0, including `manifest:check` and `style:unification`
- [ ] `docs/antora` user/developer/ontology-editor references contain no stale editor-screen "workspace" wording; genuine user-level Workspace references remain
- [ ] `bash tools/scripts/specs-validate.sh --fast` exits 0 and no `.tmp` remains

## Commit Plan

| # | Tasks | Message |
|---|---|---|
| 1 | 1–6 | `refactor(terminology): distinguish user workspace from ontology editor in glossary, specs, design, i18n` |
| 2 | 7–9 | `refactor(frontend): label ontology editing screen as Ontology Editor` |
| 3 | 10–11 | `docs(terminology): align docs and traceability with workspace/editor distinction` |

Pre-existing GUI refactoring baseline: commit it separately before Commit 1 or include it deliberately in Commit 1; do not mix it silently into later phase commits.
