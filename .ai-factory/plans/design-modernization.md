# Implementation Plan: Design Modernization — Lattice

Branch: feature/sdd-spec-migration (current; no new branch created, working tree contains unrelated changes; plan file uses a slug because branch creation was intentionally skipped)
Created: 2026-12-23

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: The redesign changes the GUI acceptance surface, accessibility gates, visual baselines, and demo-readiness checks tracked by M7.

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary)

- The active research summary covers REST/publishing/write-path work and contains no design-system decisions.
- Constraints carried into this plan: Vue 3 Composition API + TypeScript, CSS custom properties as the theming mechanism, contract-first design artifacts in Git, no new `.pen` files, no live `.pen` references.
- Design authority for this plan: `design/tokens.json`, `design/direction/`, `design/manifest.json`, `design/gui-tree.yaml`, `design/UI-ACCEPTANCE.md`.

## Acceptance Criteria
- [x] Frontend unit tests pass: `cd apps/services/frontend && pnpm test`
- [ ] Frontend static checks pass: `cd apps/services/frontend && pnpm typecheck && pnpm lint:ci && pnpm build` (typecheck/build pass; `lint:ci` still reports pre-existing formatting debt)
- [x] Design contract checks pass: `cd apps/services/frontend && pnpm design:validate`
- [x] Theme-aware logo passes the light/dark visual checklist, including no dark background tile in light theme
- [x] SDD specification sync passes: `tools/scripts/specs-validate.sh --fast` and `specs/manifest.json` / `specs/index/*` match the updated ADR and requirements
- [x] Playwright design gate passes for dark and light themes, including axe critical/serious = 0, 320px/reduced-motion overflow check, and refreshed visual baselines
- [x] Pilot GUI smoke tests pass for shell, dashboard, projects, workspace, versioning, merge request, inbox, releases, and groups
- [ ] Test Quality Score (TQS) >= bronze (6.0) for newly added tests
- [ ] No B1–B7 test anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [x] Traceability annotations are present (`// Validates: REQ-...`) and `specs/traceability.yaml` is updated for every new or changed test suite
- [x] `token-lint` passes with zero raw-color/hardcoded-font baseline for migrated frontend files
- [x] No legacy shell duplicates, dead CSS, or obsolete `.pen` references remain
- [x] Documentation checkpoint completed and `pnpm design:validate` still passes after it

## Commit Plan
- **Commit 1** (after tasks 1-5): "feat(design): establish Lattice token contract, theme-aware logo, and synchronize specs"
- **Commit 2** (after tasks 6-9): "feat(ui): add Lattice primitives and app shell"
- **Commit 3** (after tasks 10-14): "feat(ui): modernize core workspace and catalog routes"
- **Commit 4** (after tasks 15-19): "feat(ui): modernize review, secondary, and public surfaces"
- **Commit 5** (after tasks 20-22): "test(ui): add Lattice component and visual regression coverage"
- **Commit 6** (after tasks 23-24): "docs(design): finalize Lattice contract and remove legacy design debt"

## Tasks

### Phase 0: Design Contract Reset

- [x] **Task 1: Author the Lattice v3 design token contract**
  - Replace the old navy/green direction in `design/tokens.json` with the Lattice palette and scales:
    - graphite canvas `#090B10`, surfaces `#10131A` / `#161A23`, cobalt action `#3F5BE0`, cyan/violet/amber/emerald/rose semantic families;
    - porcelain light mode `#F7F8FA` / white surfaces with a dark-enough cobalt accent;
    - typography stack: Inter for UI, JetBrains Mono only for code/IDs/SPARQL/SHACL/diff;
    - 4/8px spacing rhythm, 6/10/14px radii, quiet shadows, 120–180ms standard motion;
    - semantic graph/diff/status/check tokens and high-contrast mode values;
    - layout tokens for shell (240px expanded / 64px collapsed sidebar, 56px topbar) and workspace panes (tree and inspector widths + responsive drawer thresholds).
  - Update `design/tokens.json` meta: `version` to `3.0.0`, new `meta.query`, `meta.dials`, and `meta.catalogDate` for the Lattice direction.
  - Regenerate `design/direction/dark.json` and `design/direction/light.json` through `.agents/skills/ui-ux-pro-max/scripts/search.py` using the Lattice query and dials; do not hand-edit these immutable skill outputs. Update `design/direction/README.md` with the new query/dials/catalog date and update `design/direction/MASTER.md` + `ADHERENCE.md` with the adopted/changed/rejected Lattice decisions.
  - Keep legacy variable aliases only as temporary migration aliases; mark them for removal in Task 23.
  - Logging: no application runtime logging; `scripts/generate-tokens.mjs` and `scripts/token-contrast.mjs` emit INFO summaries and WARN/ERROR for invalid values. Record validation output in the commit message.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.1–4); `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml` (F1–F2, AC-1–AC-2); `REQ-NFR-stack.maintainability.ui-design-tool` → `specs/nonfun-req/REQ-NFR-stack.maintainability.ui-design-tool.yaml`.
  - Files: `design/tokens.json`, `design/direction/README.md`, `design/direction/MASTER.md`, `design/direction/ADHERENCE.md`, `design/direction/dark.json`, `design/direction/light.json`.
  - Depends on: none.

- [x] **Task 2: Add self-hosted typography and regenerate CSS tokens**
  - Add self-hosted Inter and JetBrains Mono WOFF2 assets with Latin and Cyrillic coverage under `apps/services/frontend/src/assets/fonts/`; declare `@font-face` with `font-display: swap`; do not use a runtime Google Fonts CDN.
  - Update `apps/services/frontend/src/styles/global.css` and `apps/services/frontend/src/main.ts` to load the new font faces and base typography.
  - Run `pnpm tokens:generate` from `apps/services/frontend`; never hand-edit `src/styles/tokens.css`.
  - Update `design/customization-variables.md` only as a derived reference; do not add new source-of-truth values there.
  - Logging: no runtime logs from CSS/font loading; generator and contrast-checker stdout is the audit trail. Log font load failures only if a runtime font loader is introduced, using `logUiEvent("ui.font.load_failed", {family}, "warn")`.
  - Specs: `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml` (F2, AC-2); `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.1, п.4); `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`.
  - Files: `apps/services/frontend/src/assets/fonts/*`, `apps/services/frontend/src/styles/global.css`, `apps/services/frontend/src/styles/tokens.css`, `apps/services/frontend/src/main.ts`, `design/customization-variables.md`.
  - Depends on: Task 1.

- [x] **Task 3: Update the shell/layout contract and design acceptance rules**
  - Update `design/gui-tree.yaml` shell dimensions and navigation structure: sidebar 240px expanded / 64px collapsed, topbar 56px, mobile navigation drawer, contextual page header, command-palette trigger.
  - Reconcile the workspace contract in `design/gui-tree.yaml`: replace fixed `GroupSidebar (256px)`, `ClassTree (320px)`, and `PropertyPanel (372px)` values (lines 289–303) with token references and responsive drawer rules for the three-pane Lattice workspace; keep the structure aligned with `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Update `design/component-states.md` for the core primitives that will be touched (button, input, select, dialog, tabs, data table, toast) and their loading/empty/error/disabled/focus states.
  - Update `design/UI-ACCEPTANCE.md` with the Lattice visual/a11y gates, dark/light parity requirement, 320px/200% zoom requirement, and baseline refresh procedure.
  - Logging: no application runtime logging; document validator output (`validate-gui-tree.mjs`, `manifest` check) in the commit message.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.1–4); `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (categories A–D, F).
  - Files: `design/gui-tree.yaml`, `design/component-states.md`, `design/UI-ACCEPTANCE.md`.
  - Depends on: Tasks 1, 2.

- [x] **Task 4: Refine the theme-aware VEDO Core logo and brand lockup**
  - Replace the dark-navy `design/vedo-core-logo-1.jpg` raster tile currently used via `<img>` in `App.vue:10`, `LoginPage.vue:10`, and `PublicOntologyPage.vue:6`; in light theme it renders as an incongruous dark square and has no light-surface variant.
  - Create clean vector brand assets under `design/brand/` (dark-surface and light-surface variants plus a simplified mark for 24–32px contexts), and generate optimized SVG/PNG outputs for `apps/services/frontend/src/assets/brand/`; use `currentColor` or semantic tokens where possible. Keep the raster source only as archival reference, not as the live UI asset.
  - Add `BrandLogo.vue` under `apps/services/frontend/src/components/brand/` with `size`, `variant` (`auto|dark|light`), and `decorative` props. It must render the mark without a background tile on light surfaces, preserve an accessible name/label when standalone, mark the icon `aria-hidden` when paired with visible "VEDO Core" text, and keep minimum clear space.
  - Replace direct logo `<img>` usage in `App.vue`, `LoginPage.vue`, and `PublicOntologyPage.vue`; update `publish-browse-ui` only if its text brand lockup needs the same mark. Preserve existing brand text, navigation, and auth/public behavior.
  - Update `design/gui-tree.yaml` logo/brand entries, `design/README.md` asset inventory, and `design/UI-ACCEPTANCE.md` with a light/dark logo checklist (visibility on canvas/surfaces, no dark tile in light theme, 24/32/56px readability, clear space, no distortion). Add a light-theme logo screenshot to the visual evidence.
  - Logging: pure SVG rendering does not log; the asset generator/validator emits INFO/WARN for invalid or missing variants. If a raster fallback is introduced, emit `logUiEvent("brand.logo.load_failed", {variant}, "warn")` without user data.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.1–4); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (non-text contrast/visibility).
  - Files: `design/brand/*`, `design/vedo-core-logo-1.jpg` (archival only), `design/gui-tree.yaml`, `design/README.md`, `design/UI-ACCEPTANCE.md`, `apps/services/frontend/src/components/brand/BrandLogo.vue`, `apps/services/frontend/src/assets/brand/*`, `apps/services/frontend/src/App.vue`, `apps/services/frontend/src/pages/LoginPage.vue`, `apps/services/frontend/src/pages/PublicOntologyPage.vue`, related tests.
  - Depends on: Tasks 1, 3.

- [x] **Task 5: Synchronize SDD specifications and generated corpus with the Lattice contract**
  - Update `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`: replace the stale default palette table (`#3B82F6`, `#8B5CF6`, Tailwind classes at lines 61–79) and the Tailwind claim at line 92 with Lattice semantic-token references and generated CSS variable names; align typography (Inter + JetBrains Mono), motion, radius, spacing, and z-index notes with `design/tokens.json`; add an `Обновлено: 2026-12-23` line.
  - Reconcile `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml` with `design/gui-tree.yaml`: remove stale `.pen`-era fixed dimensions and screen identifiers (`1920×1080`, `400px`) while preserving the screen scope, provider list, API expectations, and acceptance intent; keep component roles that remain implemented (`GroupSidebar`, `SidebarCompact`) and reference the responsive Lattice layout instead.
  - Update `specs/fun-req/REQ-FR-ui.experience.customization.yaml`: replace hardcoded `#4CAF50` / `#0050B3` examples in F1 and AC-1 with a semantic token override example (`--primary` / `--accent`) that matches the Lattice contract.
  - Check `specs/adr/ADR-DES.UI.design-system-contract.md` and `specs/adr/README.md` for wording or summaries that need updating; do not create a new ADR unless the contract decision itself changes.
  - Rebuild the generated corpus: `python3 scripts/ci/build_manifest.py`, `python3 scripts/ci/build_index.py`, then run `tools/scripts/specs-validate.sh --fast` (includes `validate_yaml`, `validate_traceability`, `validate_markdown`, `build_manifest --check`, `build_index --check`). Commit `specs/` separately as a submodule change per `AGENTS.md`.
  - Logging: no runtime logging; validator stdout/stderr is the audit trail. Record commands and pass/fail results in the commit message; do not add work-log prose to specs.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `ADR-DES.UI.design-system-customization-strategy` → `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml`.
  - Files: `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`, `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`, `specs/fun-req/REQ-FR-ui.experience.customization.yaml`, `specs/adr/README.md` (if changed), `specs/manifest.json`, `specs/index/*`.
  - Depends on: Tasks 1, 2, 3, 4.
**Phase 0 DoD:** Lattice tokens are generated for dark/light/high-contrast, typography is self-hosted, the theme-aware logo exists for both themes, the GUI/state/acceptance contracts describe the same shell and primitive states, and SDD ADR/requirements plus `specs/manifest.json`/`specs/index/*` are synchronized and validated. Verifies `ADR-DES.UI.design-system-contract` §Решение, `ADR-DES.UI.design-system-customization-strategy`, `REQ-FR-ui.experience.customization` AC-1–AC-2, `REQ-FR-ui.experience.gui-implementation`, and `REQ-NFR-ui.usability.wcag-mvp-scenarios` navigation/auth categories.

### Phase 1: Primitives and Application Shell

- [x] **Task 6: Rebuild action and form primitives**
  - Refactor existing `apps/services/frontend/src/components/ui-kit/` primitives to the Lattice tokens: `PrimaryButton.vue`, `GhostButton.vue`, `IconButton.vue`, `OAuthButton.vue`, `TextInput.vue`, `InputGroup.vue`, `Select.vue`, `Checkbox.vue`, `Radio.vue`, `SearchInput.vue`, `Avatar.vue`.
  - Enforce consistent sizes, 44px mobile hit areas, visible focus rings, disabled/loading states, and no layout-shifting press animations.
  - Add accessible labels/error association and `aria-describedby` support where forms need helper/error text.
  - Logging: pure presentational primitives do not log; owning forms emit `logUiEvent("ui.form.validation_failed", {form, fieldCount}, "warn")` without field values or user input.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.2); `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (2.4.7, 3.3.1, 3.3.2); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Files: `apps/services/frontend/src/components/ui-kit/PrimaryButton.vue`, `GhostButton.vue`, `IconButton.vue`, `OAuthButton.vue`, `TextInput.vue`, `InputGroup.vue`, `Select.vue`, `Checkbox.vue`, `Radio.vue`, `SearchInput.vue`, `Avatar.vue`.
  - Depends on: Tasks 2, 3, 5.

- [x] **Task 7: Rebuild overlay and feedback primitives**
  - Refactor `Dialog.vue`, `Toast.vue`, `Badge.vue`, `BadgeInfo.vue`, `ProgressBar.vue`, `ExpandableSection.vue`, `Divider.vue`, `Spacer.vue` to Lattice surfaces, borders, radii, and motion tokens.
  - Ensure Dialog moves focus inside, traps Tab, closes on Escape, restores focus to the opener, and uses an accessible name/description. Ensure Toast announces politely and does not obscure sticky controls.
  - Add shared `EmptyState.vue`, `ErrorState.vue`, and `Skeleton.vue` components if no equivalent exists, or adapt existing `RoadmapPlaceholder.vue` usage to the new components without changing behavior.
  - Logging: emit `logUiEvent("ui.dialog.open", {dialog}, "debug")`, `logUiEvent("ui.dialog.close", {dialog, reason}, "debug")`, and `logUiEvent("ui.toast.show", {tone}, "debug")`; never log toast message text or user content.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (focus order, focus visible, error identification).
  - Files: `apps/services/frontend/src/components/ui-kit/Dialog.vue`, `Toast.vue`, `Badge.vue`, `BadgeInfo.vue`, `ProgressBar.vue`, `ExpandableSection.vue`, `Divider.vue`, `Spacer.vue`, `EmptyState.vue`, `ErrorState.vue`, `Skeleton.vue`.
  - Depends on: Tasks 2, 3, 5.

- [x] **Task 8: Add shared layout and data-display patterns**
  - Reuse and refactor the existing `apps/services/frontend/src/components/ui-kit/Tab.vue` (tablist) and `TableColumn.vue` (sortable column) instead of introducing parallel tab/table-column conventions; add `PageHeader.vue`, `Toolbar.vue`, `SegmentedControl.vue`, `DataTable.vue`, and `StatusBadge.vue` under `src/components/ui-kit/` or `src/components/layout/`.
  - `DataTable` must compose `TableColumn.vue` and support sortable columns, sticky header, row hover, keyboard row activation, horizontal-scroll wrapper on narrow screens, and accessible empty/loading/error states.
  - StatusBadge must carry icon/shape/text in addition to color.
  - Logging: emit `logUiEvent("ui.table.sort", {table, direction}, "debug")` and `logUiEvent("ui.tabs.change", {tabs}, "debug")`; no row data or labels in logs.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (2.1.1, 2.4.3, 4.1.2); `ADR-DES.UI.merge-request-review-ui-strategy` → `specs/adr/ADR-DES.UI.merge-request-review-ui-strategy.md` (status not by color alone).
  - Files: `apps/services/frontend/src/components/ui-kit/Tab.vue`, `TableColumn.vue`, `PageHeader.vue`, `Toolbar.vue`, `SegmentedControl.vue`, `DataTable.vue`, `StatusBadge.vue`.
  - Depends on: Tasks 2, 3, 5, 6, 7.

- [x] **Task 9: Refactor the app shell and responsive navigation**
  - Split `apps/services/frontend/src/App.vue` into `src/layouts/AppShell.vue`, `src/components/layout/AppTopbar.vue`, `WorkspaceSidebar.vue`, `MobileNavDrawer.vue`, and `SkipLink.vue` (or equivalent names under `src/layouts/`).
  - Implement the Lattice shell: 240/64px sidebar, 56px topbar, grouped navigation, workspace switcher, active cobalt rail, compact command-search trigger, theme menu, user menu, and mobile drawer with focus trap and Escape close.
  - Add a skip link that targets `#main-content`; ensure sticky header/sidebar do not hide focused elements (`scroll-padding-top`).
  - Preserve existing route names, badge counts, auth redirect behavior, and `useNavigationState` persistence.
  - Logging: `logUiEvent("shell.nav.toggle", {collapsed})`, `logUiEvent("shell.drawer.open", {source})`, `logUiEvent("shell.drawer.close", {reason})`, `logUiEvent("shell.theme.change", {mode})`, and `logUiEvent("shell.route.navigate", {routeName}, "debug")`; no user names, emails, or query text.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`; `REQ-FR-ui.experience.command-palette` → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category B navigation, categories A/D keyboard flows).
  - Files: `apps/services/frontend/src/App.vue`, `src/layouts/AppShell.vue`, `src/components/layout/AppTopbar.vue`, `WorkspaceSidebar.vue`, `MobileNavDrawer.vue`, `SkipLink.vue`, `src/theme/manager.ts` (if theme preference wiring is required).
  - Depends on: Tasks 4, 6, 7, 8.

**Phase 1 DoD:** The shell and core primitives exist as reusable Lattice components with dark/light/high-contrast styling, keyboard/focus behavior, and mobile navigation. Verifies `ADR-DES.UI.navigation-state-strategy`, `ADR-DES.UI.design-system-contract` §Решение п.2, `REQ-FR-ui.experience.gui-implementation`, and `REQ-NFR-ui.usability.wcag-mvp-scenarios` category B.

### Phase 2: Core Routes

- [x] **Task 10: Redesign the Dashboard as a command center**
  - Refactor `apps/services/frontend/src/pages/DashboardPage.vue` (927 lines) into focused components under `src/components/dashboard/`: `DashboardKpiStrip.vue`, `AttentionQueue.vue`, `ActivityFeed.vue`, `RecentOntologies.vue`, and `ForkQuickStart.vue`.
  - Remove hardcoded severity/type colors from script (`DashboardPage.vue:286-290`, `317-321`) and replace them with tokens/StatusBadge.
  - Replace nested card chrome with surface hierarchy, compacts spacing, and the new typography. Preserve dashboard REST fetches, loading skeleton, error+retry, empty states, and clickable widget/recent-ontology behavior.
  - Make clickable rows/buttons semantic; no clickable `article` without keyboard and role support.
  - Logging: `logUiEvent("dashboard.load.failed", {errorKind}, "error")`, `logUiEvent("dashboard.widget.open", {widget})`, `logUiEvent("dashboard.ontology.open", {source})`; no ontology names, descriptions, or user data.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.ontology-overview` → `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml` (overview navigation consistency).
  - Files: `apps/services/frontend/src/pages/DashboardPage.vue`, `src/components/dashboard/*`, `src/__tests__/DashboardPage.spec.ts`.
  - Depends on: Tasks 7, 8, 9.

- [x] **Task 11: Redesign the Projects catalog as a data list**
  - Refactor `apps/services/frontend/src/pages/ProjectsPage.vue` (671 lines) into `ProjectToolbar.vue`, `ProjectRow.vue`, and `ProjectEmptyState.vue` (or equivalent under `src/components/projects/`).
  - Remove inline spacing styles and raw colors (`ProjectsPage.vue:261`, `564`, `595`, `617`); use `Toolbar`, `DataTable`/list patterns, `Badge`, and `StatusBadge`.
  - Make each project row a semantic link/button with a separate accessible actions menu; preserve search, sort, fork-demo dialog, visibility icons, counters, loading, error, empty states, and route navigation.
  - Logging: `logUiEvent("projects.action", {action, projectId})`, `logUiEvent("projects.load.failed", {errorKind}, "error")`, `logUiEvent("projects.sort.change", {field, direction}, "debug")`; no project descriptions or member data.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`.
  - Files: `apps/services/frontend/src/pages/ProjectsPage.vue`, `src/components/projects/*`, `src/__tests__/ProjectsPage.spec.ts`.
  - Depends on: Tasks 8, 9.

- [x] **Task 12: Modernize auth and public ontology surfaces**
  - Restyle `LoginPage.vue`, `AuthCallbackPage.vue`, `PublicOntologyPage.vue`, and `NotFoundPage.vue` with Lattice tokens, full dark/light parity, and a consistent brand lockup.
  - Implement visible keyboard focus, label/description/error wiring for login, inline errors plus an error summary after submit, and a read-only banner for published snapshots.
  - Preserve OAuth provider flows, Keycloak redirects, public read-only data loading, and route guards.
  - Logging: `logUiEvent("auth.provider.select", {provider}, "debug")`, `logUiEvent("auth.login.failed", {provider, errorKind}, "warn")`, `logUiEvent("public_ontology.load.failed", {errorKind}, "error")`; never log tokens, emails, or redirect URLs with secrets.
  - Specs: `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category A authentication, category F public view); `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Files: `apps/services/frontend/src/pages/LoginPage.vue`, `AuthCallbackPage.vue`, `PublicOntologyPage.vue`, `NotFoundPage.vue`, `src/components/auth/*`, related tests.
  - Depends on: Tasks 4, 6, 7, 9.

- [x] **Task 13: Restructure the Ontology Workspace layout and toolbar**
  - Decompose `apps/services/frontend/src/pages/OntologyWorkspace.vue` (2417 lines) into layout components while reusing existing organisms: refactor `src/components/organisms/OntologyToolbar.vue` (already used at `OntologyWorkspace.vue:21`), `PropertyPanel.vue`, `GroupSidebar.vue`, and `SidebarCompact.vue`; add only missing layout wrappers such as `WorkspacePaneLayout.vue` and `WorkspaceBottomPanel.vue` under `src/components/workspace/`. Do not create parallel `WorkspaceToolbar`/panel duplicates.
  - Implement the three-pane IDE layout: class/property tree left, graph/editor center, inspector right; contextual top toolbar with revision context, save/validate/commit actions; bottom panel tabs for details, validation, history, and SPARQL where supported.
  - Collapse the inspector and tree into drawers at narrow widths; preserve `RevisionContextSwitcher` behavior, read-only snapshot banner/disabled actions, unsaved-change confirmation, and existing API wiring.
  - Logging: `logUiEvent("workspace.panel.toggle", {panel, open})`, `logUiEvent("workspace.readonly.enter", {reason})`, `logUiEvent("workspace.commit_dialog.open", {source})`, `logUiEvent("workspace.action.failed", {action, errorKind}, "error")`; no ontology IDs in debug logs where avoidable, and never raw SPARQL or comment text.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.revision-context` → `specs/fun-req/REQ-FR-ui.experience.revision-context.yaml` (AC-1–AC-5); `REQ-FR-ui.experience.commit-propose-changes` → `specs/fun-req/REQ-FR-ui.experience.commit-propose-changes.yaml`; `REQ-FR-ui.experience.entity-history` → `specs/fun-req/REQ-FR-ui.experience.entity-history.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category C editing).
  - Files: `apps/services/frontend/src/pages/OntologyWorkspace.vue`, `src/components/workspace/*`, `src/components/organisms/OntologyToolbar.vue`, `PropertyPanel.vue`, `GroupSidebar.vue`, `SidebarCompact.vue`, `RevisionContextSwitcher.vue`, `src/__tests__/OntologyWorkspace*.spec.ts`.
  - Depends on: Tasks 8, 9.

- [x] **Task 14: Apply unified ontology semantics to tree, graph, and inspector**
  - Introduce a single presentation metadata source (e.g. `src/utils/ontology-presentation.ts`) for class/property/individual/relation presentation: icon, label, semantic color token, allowed actions, and diff/status badges.
  - Update `ClassTree.vue`, `GraphVisualization.vue`, `CustomEdge.vue`, `DiffEntityTree.vue`, `DiffEntityDetail.vue`, and inspector/property panels to consume the same metadata; statuses must not rely on color alone.
  - Add keyboard navigation for tree and graph nodes plus a table/list fallback for graph canvas; preserve 2D performance and selection/focus behavior. Check `REQ-FR-ui.experience.graph-navigation` AC-2–AC-4.
  - Logging: `logUiEvent("graph.interaction", {action, nodeKind}, "debug")`, `logUiEvent("graph.fallback.open", {reason})`, `logUiEvent("graph.load.failed", {errorKind}, "error")`; no entity labels or IRIs.
  - Specs: `REQ-FR-ui.experience.ontology-mental-model` → `specs/fun-req/REQ-FR-ui.experience.ontology-mental-model.yaml`; `REQ-FR-ui.experience.graph-navigation` → `specs/fun-req/REQ-FR-ui.experience.graph-navigation.yaml` (AC-1–AC-4); `ADR-DES.UI.ontology-mental-model-strategy` → `specs/adr/ADR-DES.UI.ontology-mental-model-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (categories B/C, keyboard and non-text alternatives).
  - Files: `apps/services/frontend/src/utils/ontology-presentation.ts`, `src/components/organisms/ClassTree.vue`, `GraphVisualization.vue`, `CustomEdge.vue`, `PropertyPanel.vue`, `src/components/diff/*`, `src/components/ontology/*`, `src/__tests__/OntologyWorkspaceViews.spec.ts`.
  - Depends on: Tasks 2, 7, 8.

**Phase 2 DoD:** Dashboard, projects, auth/public pages, workspace layout, and graph/tree semantics use the Lattice system, expose all existing states, and retain keyboard access. Verifies `REQ-FR-ui.experience.revision-context` AC-1–AC-5, `REQ-FR-ui.experience.graph-navigation` AC-1–AC-4, `REQ-FR-ui.experience.ontology-mental-model`, and `REQ-NFR-ui.usability.wcag-mvp-scenarios` categories A–C/F.

### Phase 3: Review, Secondary, and Public Surfaces

- [x] **Task 15: Modernize versioning, semantic diff, and history**
  - Restyle `VersioningPage.vue`, `SemanticDiffView.vue`, `DiffView.vue`, `DiffEntityTree.vue`, `DiffEntityDetail.vue`, `DiffCommentThread.vue`, `EntityHistoryPanel.vue`, and `CommitHistory.vue` with the Lattice diff tokens.
  - Implement split/unified diff toggle, sticky change summary, entity grouping, filters, base/target swap, raw Turtle/OWL secondary mode, inline comment thread styling, and Viewed state where supported.
  - Remove nested card chrome and legacy raw colors; ensure statuses use icon/text/color and diff rows remain readable in dark/light/high-contrast.
  - Logging: `logUiEvent("diff.mode.change", {mode})`, `logUiEvent("diff.filter.change", {filterKind}, "debug")`, `logUiEvent("diff.viewed.toggle", {viewed}, "debug")`, `logUiEvent("versioning.load.failed", {section, errorKind}, "error")`; no entity IRIs, labels, or diff contents.
  - Specs: `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml` (AC-1–AC-6); `ADR-DES.UI.merge-request-review-ui-strategy` → `specs/adr/ADR-DES.UI.merge-request-review-ui-strategy.md`; `REQ-FR-ui.experience.revision-context` → `specs/fun-req/REQ-FR-ui.experience.revision-context.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category D versioning).
  - Files: `apps/services/frontend/src/pages/VersioningPage.vue`, `src/components/organisms/SemanticDiffView.vue`, `DiffView.vue`, `DiffEntityTree.vue`, `DiffEntityDetail.vue`, `DiffCommentThread.vue`, `EntityHistoryPanel.vue`, `CommitHistory.vue`, `src/__tests__/VersioningPage.spec.ts`, `SemanticDiffView.spec.ts`.
  - Depends on: Tasks 8, 9, 14.

- [x] **Task 16: Modernize merge request review and inbox**
  - Restyle `MergeRequestsPage.vue`, `MergeRequestDetailPage.vue`, `MergeRequestHeader.vue`, `MergeRequestSidebar.vue`, `MergeRequestTimeline.vue`, `ChecksList.vue`, `ReviewActions.vue`, `InboxPage.vue`, and `InboxList.vue`.
  - Implement the MR page layout: header with state/source→target, tabs Conversation/Commits/Changes/Checks, metadata sidebar, timeline, and merge box; make merge blocking reasons explicit with icon/text and link to conflict resolution.
  - Ensure keyboard-operable tabs, 320px no-horizontal-scroll behavior, empty states for missing assignees/reviewers/checks, and disabled Merge state when blocked.
  - Logging: `logUiEvent("mr.tab.change", {tab})`, `logUiEvent("review.action", {action, decision})`, `logUiEvent("inbox.filter.change", {filterKind}, "debug")`, `logUiEvent("review.load.failed", {section, errorKind}, "error")`; never log comment bodies, mentions, or user emails.
  - Specs: `REQ-FR-ui.experience.merge-request-detail` → `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml` (AC-1–AC-6); `REQ-FR-ui.experience.merge-request-checks` → `specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml`; `REQ-FR-ui.experience.review-decisions` → `specs/fun-req/REQ-FR-ui.experience.review-decisions.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `ADR-DES.UI.merge-request-review-ui-strategy` → `specs/adr/ADR-DES.UI.merge-request-review-ui-strategy.md`.
  - Files: `apps/services/frontend/src/pages/MergeRequestsPage.vue`, `MergeRequestDetailPage.vue`, `pages/InboxPage.vue`, `src/components/organisms/MergeRequest*.vue`, `ChecksList.vue`, `ReviewActions.vue`, `InboxList.vue`, related tests.
  - Depends on: Tasks 8, 9, 15.

- [x] **Task 17: Modernize organization and catalog pages**
  - Restyle `GroupsPage.vue`, `GroupDetailPage.vue`, `MembersPage.vue`, `CreateGroupPage.vue`, `CreateProjectPage.vue`, `ReleasesPage.vue`, `DeploymentsPage.vue`, `CommitsPage.vue`, `RecentCommitsPage.vue`, and `IssuesPage.vue` with shared page header, toolbar, table/list, status, and empty/error/loading patterns.
  - Remove hardcoded/inline visual values; preserve API fetches, dialogs, role/membership actions, release flows, and route behavior.
  - Ensure destructive actions use Dialog with explicit confirmation and focus return; verify 320px layout for tables via horizontal-scroll wrappers.
  - Logging: `logUiEvent("org.action", {action, entityKind})`, `logUiEvent("releases.action", {action})`, `logUiEvent("deployments.action", {action})`, `logUiEvent("catalog.load.failed", {page, errorKind}, "error")`; no member names, emails, or descriptions.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `ADR-DES.UI.dangerous-actions-recovery-strategy` → `specs/adr/ADR-DES.UI.dangerous-actions-recovery-strategy.md`.
  - Files: `apps/services/frontend/src/pages/GroupsPage.vue`, `GroupDetailPage.vue`, `MembersPage.vue`, `CreateGroupPage.vue`, `CreateProjectPage.vue`, `ReleasesPage.vue`, `DeploymentsPage.vue`, `CommitsPage.vue`, `RecentCommitsPage.vue`, `IssuesPage.vue`, `src/components/projects/*`, related tests.
  - Depends on: Tasks 8, 9.

- [x] **Task 18: Modernize query, validation, metrics, comments, and AI pages**
  - Restyle `SPARQLPage.vue`, `SPARQLQueryEditor.vue`, `SparqlBuilder.vue`, `SavedQueryLibrary.vue`, `QueryResultView.vue`, `ShaclPage.vue`, `SHACLRuleBuilder.vue`, `ValidationPage.vue`, `ValidationReport.vue`, `MetricsPage.vue`, `CommentsPage.vue`, `AgentPolicyPage.vue`, and `AgentSandboxPage.vue`.
  - Apply the new density, editor/result split, toolbar, tabs, table, badge, and diff/status tokens. Keep syntax highlighting secondary to a plain-text accessible textarea/editor path.
  - Ensure result tables scroll horizontally without page overflow; loading/error/empty states and retry actions remain explicit.
  - Logging: `logUiEvent("query.run", {dialect, outcome})`, `logUiEvent("validation.run", {outcome})`, `logUiEvent("ai.action", {action, outcome})`, `logUiEvent("comments.action", {action, outcome})`; never log raw queries, validation input text, prompts, or comment bodies.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md` (SPARQL plain-text fallback); `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml`.
  - Files: `apps/services/frontend/src/pages/SPARQLPage.vue`, `ShaclPage.vue`, `ValidationPage.vue`, `MetricsPage.vue`, `CommentsPage.vue`, `AgentPolicyPage.vue`, `AgentSandboxPage.vue`, `src/components/organisms/SPARQLQueryEditor.vue`, `SparqlBuilder.vue`, `SavedQueryLibrary.vue`, `QueryResultView.vue`, `SHACLRuleBuilder.vue`, `ValidationReport.vue`, related tests.
  - Depends on: Tasks 8, 9.

- [x] **Task 19: Align the public landing and demo viewer**
  - Update `apps/services/publish-browse-ui/src/pages/LandingPage.vue` and `DemoOntologyView.vue` to use the Lattice tokens, typography, hero/CTA hierarchy, demo showcase cards, and read-only graph/list presentation.
  - Establish a deterministic way for `publish-browse-ui` to consume generated tokens from `design/tokens.json`: add `apps/services/publish-browse-ui/scripts/generate-tokens.mjs` with `tokens:generate`/`tokens:check` scripts that emit `apps/services/publish-browse-ui/src/styles/tokens.css`; document the command in `design/README.md`. Do not duplicate source-of-truth palette values by hand.
  - Preserve no-auth landing behavior, demo links, Keycloak CTA, unavailable fallback, and existing landing tests.
  - Logging: no new analytics/telemetry; if a shared logger is introduced, restrict to `landing.cta.click` and `demo.open` at debug level without user identifiers. Keep error logs free of PII.
  - Specs: `ADR-DES.UI.public-landing-architecture` → `specs/adr/ADR-DES.UI.public-landing-architecture.md`; `REQ-FR-ui.experience.public-landing` → `specs/fun-req/REQ-FR-ui.experience.public-landing.yaml`; `REQ-FR-ui.experience.public-landing-hero` → `specs/fun-req/REQ-FR-ui.experience.public-landing-hero.yaml`; `REQ-FR-ui.experience.public-landing-demo-showcase` → `specs/fun-req/REQ-FR-ui.experience.public-landing-demo-showcase.yaml`; `REQ-NFR-ui.usability.public-landing-accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.public-landing-accessibility.yaml`.
  - Files: `apps/services/publish-browse-ui/src/pages/LandingPage.vue`, `DemoOntologyView.vue`, `apps/services/publish-browse-ui/src/styles/tokens.css`, `apps/services/publish-browse-ui/scripts/generate-tokens.mjs`, `apps/services/publish-browse-ui/package.json`, `apps/services/publish-browse-ui/src/__tests__/LandingPage.spec.ts`, `landing-flow.spec.ts`, `design/README.md`.
  - Depends on: Tasks 1, 2, 4, 6, 7.

**Phase 3 DoD:** Versioning/review, organization/catalog, query/validation, and public surfaces are visually consistent with Lattice and preserve their specified interactions and states. Verifies `REQ-FR-ui.experience.semantic-diff-review` AC-1–AC-6, `REQ-FR-ui.experience.merge-request-detail` AC-1–AC-6, and public landing requirements.

### Phase 4: Verification, Cleanup, and Documentation

- [x] **Task 20: Update Vitest coverage for the Lattice components and pages**
  - Update existing tests affected by refactoring: `DashboardPage.spec.ts`, `ProjectsPage.spec.ts`, `Navigation.spec.ts`, `OntologyWorkspaceSave.spec.ts`, `OntologyWorkspaceViews.spec.ts`, `VersioningPage.spec.ts`, `MergeRequestDetailPage.spec.ts`, `SemanticDiffView.spec.ts`, `Toast.spec.ts`, and related component specs.
  - Add focused tests for `AppShell`/mobile drawer, `BrandLogo` dark/light variants and accessible naming, keyboard focus trap in `Dialog`, `DataTable` sorting/keyboard activation, theme toggle, read-only workspace banner/disabled actions, graph table fallback, and status icon/text semantics.
  - Use BDD naming: `should <expected> when <condition>`; avoid B1–B7 anti-patterns. New tests must meet TQS >= bronze.
  - Logging: tests spy on `logUiEvent` for shell/review/diff/workspace actions and assert no sensitive fields; no real console noise on passing paths.
  - Specs: `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml`.
  - Files: `apps/services/frontend/src/__tests__/*.spec.ts`, new component tests under `apps/services/frontend/src/__tests__/`.
  - Depends on: Tasks 6-19.

- [x] **Task 21: Update Playwright design, accessibility, and GUI smoke coverage**
  - Update `tests/e2e/specs/design/pilot.spec.ts`, `a11y.spec.ts`, `fixtures.ts`, and the design visual config as needed for the new shell/layout; refresh dark/light screenshot baselines after review.
  - Extend/add keyboard-only and axe checks for: shell navigation/drawer, theme-aware logo visibility in light/dark themes (no dark tile in light mode), login error flow, revision switcher, MR tabs and merge box, semantic diff modes, graph table fallback, and public landing.
  - Update affected `tests/e2e/specs/gui/smoke/*` and `flows/*` selectors/mocks; keep test behavior aligned with existing API mocks.
  - Assert no page errors/console errors on pilot routes; use Playwright trace/screenshot artifacts on failure. No sensitive fixture data in logs.
  - Logging: Playwright captures console/page errors as test diagnostics; fail on unhandled `pageerror` or unexpected `console.error`, and never write auth tokens or fixture secrets into logs.
  - Specs: `ADR-DES.UI.wcag-accessibility-strategy` → `specs/adr/ADR-DES.UI.wcag-accessibility-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Files: `tests/e2e/specs/design/*`, `tests/e2e/config/playwright.visual.config.ts`, `tests/e2e/specs/gui/smoke/*`, `tests/e2e/specs/gui/flows/*`, `tests/e2e/specs/design/__screenshots__/*`.
  - Depends on: Tasks 6-19.

- [x] **Task 22: Update traceability.yaml**
  - Add `vdo:TestSuite` entries for every new or renamed frontend consumer test and Playwright spec.
  - Add `vdo:validates` triples for every `// Validates: REQ-...` annotation; remove stale triples for deleted or renamed test files.
  - Re-run spec validators from `scripts/ci/` if the `specs/` tree was touched; do not leave stale traceability entries.
  - Logging: no runtime logging; validator stdout/stderr is the audit trail.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`.
  - Files: `specs/traceability.yaml` (and generated `specs/manifest.json` / `specs/index/*` only if `specs/` changed).
  - Depends on: Tasks 5, 20, 21.

- [x] **Task 23: Remove legacy design debt and enforce the zero-baseline token gate**
  - Remove dead `apps/services/frontend/src/components/Header.vue` and `Sidebar.vue` after confirming no imports; remove obsolete CSS/legacy tokens that are no longer referenced by the migrated shell/components.
  - Replace remaining raw hex/rgba and hardcoded font stacks in migrated files; update `apps/services/frontend/scripts/token-lint.baseline.json` to zero or near-zero and keep the baseline monotonic.
  - Remove dead styles from `App.vue`, `global.css`, and page scopes; verify no `.pen` references were introduced.
  - Logging: no runtime logging; `token-lint.mjs` emits INFO summary and ERROR for regressions. Record the final counts in the commit message.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.1–4); `REQ-NFR-stack.maintainability.ui-design-tool` → `specs/nonfun-req/REQ-NFR-stack.maintainability.ui-design-tool.yaml`; `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml`.
  - Files: `apps/services/frontend/src/components/Header.vue`, `Sidebar.vue`, `src/App.vue`, `src/styles/*`, `scripts/token-lint.baseline.json`, affected migrated SFCs.
  - Depends on: Tasks 6-19.

- [x] **Task 24: Complete the documentation checkpoint and final design-gate pass**
  - Update `design/README.md`, `design/component-states.md`, `design/gui-tree.yaml`, `design/customization-variables.md`, and `design/UI-ACCEPTANCE.md` with the final Lattice artifacts, brand/logo asset inventory, component inventory, routes, and verification commands.
  - Update the developer documentation entry point (`docs/antora/developer-guide/modules/ROOT/pages/development.adoc`) with how to run design/token/a11y/visual gates; keep user-facing docs aligned if any visible terminology changed.
  - Run the complete gate: `pnpm tokens:check`, `pnpm token-contrast`, `pnpm token-lint`, `pnpm manifest:check`, `pnpm gui-tree:validate`, `pnpm design:refs`, `pnpm typecheck`, `pnpm lint:ci`, `pnpm test`, `pnpm build`, `tools/scripts/specs-validate.sh --fast`, and the Playwright design/gui checks.
  - Logging: no runtime logging; CI/test output is the evidence. Do not add session narratives or work logs to documentation.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.customization` → `specs/fun-req/REQ-FR-ui.experience.customization.yaml`; `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`.
  - Files: `design/README.md`, `design/component-states.md`, `design/gui-tree.yaml`, `design/customization-variables.md`, `design/UI-ACCEPTANCE.md`, `docs/antora/developer-guide/modules/ROOT/pages/development.adoc`.
  - Depends on: Tasks 20-23.

**Phase 4 DoD:** All unit, specification-sync, design-contract, visual, axe, keyboard, responsive, and build checks are green; legacy shell files and raw-color debt are removed; documentation and design artifacts describe the shipped Lattice system. Verifies `REQ-NFR-ui.usability.accessibility` AC-1, `REQ-NFR-ui.usability.wcag-mvp-scenarios` categories A–D/F, `REQ-FR-ui.experience.gui-implementation`, `REQ-FR-ui.experience.customization`, and `ADR-DES.UI.design-system-contract` §Решение п.4.

## Task Dependency Summary

```text
Tasks 1 -> 2 -> 3
Tasks 1,3 -> 4
Tasks 1,2,3,4 -> 5
Tasks 2,3,5 -> 6,7
Tasks 2,3,5,6,7 -> 8
Tasks 4,6,7,8 -> 9
Tasks 7,8,9 -> 10
Tasks 8,9 -> 11,13,17,18
Tasks 4,6,7,9 -> 12
Tasks 2,7,8 -> 14
Tasks 8,9,14 -> 15
Tasks 8,9,15 -> 16
Tasks 1,2,4,6,7 -> 19
Tasks 6-19 -> 20,21,23
Tasks 5,20,21 -> 22
Tasks 20-23 -> 24
```
