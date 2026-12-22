# Implementation Plan: UI Design System Contract (ui-ux-pro-max direction, Vue 3, .pen retirement)

Branch: feature/sdd-spec-migration (current; no new branch created)
Intended implementation branch: feature/ui-design-system-contract (create/switch before `$aif-implement`)
Created: 2026-12-13

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: The pilot closes M7's empty/error/loading-state gap and establishes the design contract needed for demo-ready UI, without waiting for the post-MVP redesign milestones.

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary)

Topic: Publishing model + write-path invariant + GitLab-aligned REST API (exploration completed 2026-08-01).
Relevance: not applicable to this plan. This plan's requirements come from the ui-ux-pro-max design direction (dark/light Developer Tool / IDE, Minimalism & Swiss Style, App Shell), the recomputed design contract (2026-12-13), and the repository audit of the Vue frontend. The publishing/write-path decisions remain owned by their existing plans.

## Decisions and Preconditions
- ADR: `ADR-DES.UI.design-system-contract` (заменяет `ADR-IMPL.PROCESS.ui-design-pencil-adoption`); gating-план миграции с `.pen` — `.ai-factory/plans/pen-to-design-system-contract-migration.md`.
- Design authority: ui-ux-pro-max output for the two canonical queries (dark and light), pinned by skill version/catalog date and immutable JSON records under `design/direction/`.
- Vue 3 stays. No React migration and no Tailwind mandate; the existing CSS-custom-property architecture is kept.
- `.pen` is retired as a source of truth. It is archived read-only after a parity audit; no new `.pen` files are created.
- The legacy "Design Tasks — Library Component First" rule (`.ai-factory/skill-context/aif-plan/SKILL.md`) is intentionally superseded by this plan. Task 22 refreshes skill context after the rules change.
- Working tree currently contains SDD-migration changes. Commit/stash them and create/switch to `feature/ui-design-system-contract` before implementation so `$aif-implement` resolves this plan by branch stem.
- Python 3 is available as `python3` (3.13.5). The ui-ux-pro-max CLI must be invoked with `python3`, not `python`.
- Canonical direction values: dark background `#0F172A`, card `#1B2336`, accent/action `#22C55E`; light background `#F8FAFC`, card `#FFFFFF`; typography JetBrains Mono + IBM Plex Sans; density 8; motion 2.
- Accessibility corrections required by the skill's own `contrast-text-4.5`/visible-focus requirements: dark border `#5B6B84`, light border `#7C8CA3`, light text green `#15803D`, light text destructive `#DC2626`. Accent is a fill color, not a light-theme text color.
- Action roles are split: `--primary`/`--primary-foreground` for fills, `--primary-text` (dark `#22C55E`, light `#15803D`) for text, `--primary-border` for borders; `--destructive`/`--destructive-foreground` for fills and `--destructive-text` (dark `#EF4444`, light `#DC2626`) for text.
- Motion follows the skill: `--motion-fast: 200ms`, `--motion-normal: 250ms`, subtle easing, reduced-motion overrides. The GSAP scroll-reveal snippet is landing-only and is not used in app routes.
- Typography: JetBrains Mono 500/600 for headings/code, IBM Plex Sans 400/500 for body, latin+cyrillic subsets, self-hosted.
- `--primary` keeps its existing action-fill semantics and maps to the skill's `accent`; the skill's `primary` surface maps to a new `--surface-raised`. Text and border usages migrate to the new role tokens.

## Scope
Pilot only: canonical tokens, typography, theme contract, component manifest, 20 core components, 5 key routes, visual/a11y gates, and full `.pen` retirement governance.

Core components (20): PrimaryButton, GhostButton, Badge, Dialog, Avatar, Select, Tab, InputGroup, SearchInput, TextInput, ExpandableSection, Toast, GraphVisualization, ClassTree, PropertyPanel, AiSuggestionPanel, BatchUploader, ApplyProgressModal, ConflictResolver, SequencePreviewRow.

Pilot routes (5): `/dashboard/home`, `/project/:id/workspace`, `/dashboard/projects`, `/dashboard/groups`, `/project/:id/versioning/commits`.

## Out of Scope
- The remaining 60 components and 17 routes (separate expansion plan after the pilot).
- `publish-browse-ui` landing implementation (`design/pages/landing.pen` maps to a different app).
- Deleting dead `ticket/*`, `feedback/*`, and orphan Header/Sidebar variants (recorded as findings; separate cleanup decision).
- Backend/API changes, GraphQL/REST refactors, Tailwind adoption, i18n redesign.
- Fixing unrelated CI breakage (`contract-tests-frontend` junit artifact, `vitest-contract-tests` dead job, stale Playwright `m2.1.real`/`m2.5.real` configs).

## Risks and Mitigations
| Risk | Mitigation |
|---|---|
| Raw palette fails contrast (dark/light borders, light accent text) | Token contrast script; documented corrections; gate before components |
| Light/dark palettes come from two separate skill queries | Verify same category/style for both; freeze both JSON artifacts; review pairs |
| Font switch breaks layout or offline installs | Self-host OFL fonts with Cyrillic subset; `font-display: swap`; preload; visual baselines |
| E2E selectors are CSS-class based (~40 selectors) | Add `data-testid`/roles to core components in the same phase as token changes |
| Visual tests are flaky | Deterministic fixtures, disabled animations, fixed viewport/DPR/timezone, `document.fonts.ready` |
| `.pen` archived before parity audit loses design intent | Task 18 parity audit and `_analyze_refs.js` run before Task 19 |
| Traceability/rule drift | Tasks 20–22 update TTL, rules, docs, and skill context; final grep gate |
| CI has no E2E today; new jobs may be slow | Add visual/a11y jobs in the existing test stage with `rules: changes`; cache Playwright image |

## Acceptance Criteria
- [ ] `cd apps/services/frontend && pnpm typecheck` passes.
- [ ] `cd apps/services/frontend && pnpm lint:ci` passes (no mutating lint in CI).
- [ ] `cd apps/services/frontend && pnpm test` passes.
- [ ] `cd apps/services/frontend && pnpm tokens:check` passes (generated CSS matches `design/tokens.json`).
- [ ] `cd apps/services/frontend && pnpm token-lint` passes with no new raw values; core pilot files have zero raw hex/rgba and zero hardcoded font stacks.
- [ ] `cd apps/services/frontend && pnpm token-contrast` passes: text ≥4.5:1, UI boundaries/focus ≥3.0:1 for both themes.
- [ ] Visual gate: 5 routes × dark/light, zero unexpected screenshot diffs; baselines generated in the CI Playwright image.
- [ ] A11y gate: authenticated axe run on 5 routes × 2 themes, 0 critical/serious WCAG 2.2 AA violations; 320 CSS px / 200% zoom reflow and high-contrast/reduced-motion smoke pass.
- [ ] Core GUI E2E flows pass after selector stabilization.
- [ ] TQS ≥ bronze (6.0), no B1–B7 anti-patterns; new tests use BDD naming (`should <expected> when <condition>`).
- [ ] `traceability.ttl` updated: new test suites and canonical design artifacts registered; stale `.pen` entries removed.
- [ ] Zero live `.pen` references outside `design/archive/pen/`, historical `.ai-factory/patches|evolution` records, and historical plan files under `.ai-factory/plans/`.
- [ ] No new hardcoded UI strings: new labels/help/shortcut text use `useI18n`; en/ru locale parity passes.
- [ ] `pnpm install --frozen-lockfile` passes after adding `vue-component-meta` and `@axe-core/playwright`.
- [ ] `RULES.md` contains the contract-first UI rules; `design/README.md`, `design/UI-ACCEPTANCE.md`, `AGENTS.md`, and Antora developer guide are updated.

## Commit Plan
- **Commit 1** (after tasks 1–2): `docs(design): freeze ui-ux-pro-max direction and baseline`
- **Commit 2** (after tasks 3–5): `feat(frontend): generate canonical design tokens`
- **Commit 3** (after tasks 6–8): `feat(frontend): adopt recommended typography and theme contract`
- **Commit 4** (after tasks 9–12a): `feat(frontend): align core components and pilot pages`
- **Commit 5** (after tasks 13–17): `test(e2e): add visual, a11y, and token gates`
- **Commit 6** (after tasks 18–22): `chore(design): retire .pen and publish contract-first rules`

Total tasks: 24.

## Dependencies
- Task 3 → Task 4 → Task 5.
- Task 6 → Task 8.
- Task 9 → Task 9a; Task 9a → Tasks 3, 4, 5.
- Tasks 10, 11, 12 → Task 9a.
- Task 12 → Task 12a.
- Tasks 13, 14, 15 → Tasks 12, 12a (Task 13 additionally → Task 9).
- Task 16 → Tasks 5, 9, 13, 14, 15.
- Task 17 → Tasks 10, 11, 12, 12a.
- Task 18 → Task 19 → Task 20 → Task 21 → Task 22.
- Task 22 → all preceding tasks.

## Tasks

### Phase 0: Direction and Baseline

- [ ] Task 1: Freeze the ui-ux-pro-max design direction and record adherence
  - Files: `design/direction/dark.json`, `design/direction/light.json`, `design/direction/design-system/vedo-core/MASTER.md`, `design/direction/design-system/vedo-core/preview.html`, `design/direction/ADHERENCE.md`, `design/direction/README.md`, `specs/adr/ADR-DES.UI.design-system-contract.md`.
  - Do:
    - Run the two canonical queries with `python3 .agents/skills/ui-ux-pro-max/scripts/search.py`:
      - dark: `"ontology knowledge graph editor developer tool data dense dark mode"` with `--design-system --density 8 --motion 2 --variance 3 --tokens dtcg -p "VEDO Core" --json`.
      - light: same query with `light mode`.
    - Persist a human-readable `MASTER.md` and `preview.html` with `--persist --preview --output-dir design/direction`; keep the tool-generated `design-system/vedo-core/` path or normalize it to `design/direction/MASTER.md` in the same commit and update all links.
    - Write `ADHERENCE.md`: every recommendation (category, style, pattern, colors, typography, spacing, motion, constraints, anti-patterns) marked adopted/modified/rejected with a reason.
    - Record skill catalog date, install commit (`7f9d3a9b`), exact queries, dials, and Python version in the ADR and `design/direction/README.md`.
    - ADR lives in the `specs/` submodule and follows `specs/adr/README.md`; commit it separately from the main repo.
  - Logging: capture command stdout/stderr into `design/direction/generate.log`; each generated artifact logs `[design.direction] {artifact, source, query, mode}`.
  - Acceptance: raw JSON is immutable; both modes report `Developer Tool / IDE`; ADR references the exact artifacts; adherence table has no unclassified recommendation.

- [ ] Task 2: Record the UI baseline
  - Files: `design/direction/BASELINE.md`.
  - Do: record current counts and commands: 80 components, 22 pages, 25 routes, 236 hex/rgba in `.vue`, 2346 `var(--)` usages, 270 hardcoded IBM Plex Mono stacks across 42 files, 75 font sizes <12px, 0 manifest, 0 visual baselines, 0 authenticated axe coverage, no E2E in CI.
  - Logging: include the exact `grep`/`rg` commands and raw output summaries in the artifact.
  - Acceptance: every number is reproducible by running the documented command; baseline is referenced by later gates.

### Phase 1: Tokens and Typography

- [ ] Task 3: Create the normalized DTCG token source
  - Files: `design/tokens.json`, `design/customization-variables.md` (rewritten), `design/README.md` (design-artifact section).
  - Do:
    - Merge the dark/light skill token documents into one DTCG file with `primitive` → `semantic` → `mode` layers.
    - Map roles: `--background`, `--foreground`, `--card`, `--muted`, `--muted-foreground`, `--border`, `--primary` (action = skill accent), `--primary-foreground`, `--secondary`, `--destructive`, `--ring`, new `--surface-raised`.
    - Apply accessibility corrections: dark border `#5B6B84`, light border `#7C8CA3`, light text green `#15803D`, light text destructive `#DC2626`.
    - Add extension roles not covered by the skill: status, priority, agent, tool, info, warning; mark each as `extension` with a source note.
    - Inventory all 109 existing variables in `src/styles/tokens.css` (including `--input`, `--popover`, `--accent`, `--secondary-foreground`, `--card-foreground`, and legacy aliases); every variable is mapped, renamed with a compatibility alias, or explicitly removed. No pilot component may reference an undefined variable.
    - Add the action role split: `--primary-text`, `--primary-border`, `--destructive-text`, plus `--surface-raised`, so text and border usages do not rely on the low-contrast fill colors.
    - Adopt spacing `2/4/8/12/16/24/32`; document the 2px step as `--space-0`. Keep radius/shadow scales; replace the motion scale with the skill values (`--motion-fast: 200ms`, `--motion-normal: 250ms`, subtle easing, reduced-motion overrides).
    - Generate high-contrast overrides (`prefers-contrast: high`) for both modes.
    - Remove stale provenance (`design/frontend.pen`) from the customization document.
  - Logging: generator/validation output lists token counts per group and every correction/extension.
  - Acceptance: DTCG validates; every token has a source (`skill`, `correction`, `extension`); contrast pairs are documented; no reference to `frontend.pen`; every existing CSS variable is mapped or explicitly removed; motion and high-contrast modes are present.

- [ ] Task 4: Generate CSS tokens and remove the orphan token file
  - Files: `apps/services/frontend/scripts/generate-tokens.mjs`, `apps/services/frontend/package.json`, `apps/services/frontend/src/styles/tokens.css` (generated), delete `apps/services/frontend/src/assets/tokens.css`.
  - Do:
    - Write a dependency-free Node generator that reads `design/tokens.json` and writes deterministic CSS (`:root` dark, `[data-theme="light"]`, reduced-motion, high-contrast).
    - Add `tokens:generate` and `tokens:check` scripts; `--check` exits non-zero on drift.
    - Add `--theme-contract-version: 2.0.0` and the `--font-mono` alias; ensure all variables used by `theme/manager.ts` exist.
    - Delete the orphan `src/assets/tokens.css` (never imported; conflicting light-default model).
  - Logging: `[tokens.generate] {source, output, variables, mode}` and `[tokens.check] {drift}` in JSON.
  - Acceptance: `pnpm tokens:check` green; `main.ts` imports only `styles/tokens.css`; no import of `assets/tokens.css`; generated file contains both themes.

- [ ] Task 5: Add token lint and contrast gates
  - Files: `apps/services/frontend/scripts/token-lint.mjs`, `apps/services/frontend/scripts/token-contrast.mjs`, `apps/services/frontend/scripts/token-lint.baseline.json`, `apps/services/frontend/package.json`.
  - Do:
    - Token lint: fail on new raw hex/rgba, new hardcoded font families, undefined `var(--…)` references, `var(--token, #hex)` fallbacks, and changes above the per-file baseline; warn on font sizes <12px.
    - Contrast: compute WCAG ratios for every text/background and boundary/background pair in both modes; fail text <4.5:1 and UI boundaries/focus <3.0:1.
    - Baseline the remaining legacy files; core pilot files must be at zero.
  - Logging: `[token.lint] {files, violations, baseline}` and `[token.contrast] {pair, ratio, mode, pass}`.
  - Acceptance: both commands pass; baseline only decreases; undefined variables and raw fallbacks are reported; corrections are asserted by the contrast script.

- [ ] Task 6: Self-host the recommended typography
  - Files: `apps/services/frontend/src/assets/fonts/*.woff2`, `apps/services/frontend/src/assets/fonts/LICENSES.md`, `apps/services/frontend/src/styles/fonts.css`, `apps/services/frontend/index.html`, `apps/services/frontend/src/main.ts`, `apps/services/frontend/src/styles/tokens.css` (generated).
  - Do:
    - Vendor JetBrains Mono 500/600 (heading/code) and IBM Plex Sans 400/500 (body) OFL files with latin+cyrillic subsets; include licenses.
    - Add `@font-face` with `font-display: swap`; preload the body regular and heading medium from `public/fonts/`.
    - Update token families to JetBrains Mono / IBM Plex Sans with system fallbacks; keep `--font-family-mono` and add `--font-mono` alias.
    - No CDN dependency (on-prem/air-gapped requirement); update `pnpm-lock.yaml` if any font package is added.
  - Logging: document font inventory/weights/subsets in `fonts.css` comments; build logs font asset paths.
  - Acceptance: no runtime request to Google Fonts; both fonts load offline; Cyrillic glyphs render; preload paths resolve in build; `pnpm install --frozen-lockfile` passes.

- [ ] Task 7: Replace hardcoded font stacks and sub-12px sizes
  - Files: 42 `.vue` files with hardcoded `'IBM Plex Mono', monospace`, plus `src/styles/global.css`; worst offenders: DashboardPage (29), ProjectsPage (16), OntologyWorkspace (15), CreateGroupPage (14), CreateProjectPage (13), GroupsPage (12), MembersPage/PublicOntologyPage (11), ForkDemoDialog (11), MetricsPage (10), App.vue (8).
  - Do:
    - Replace hardcoded mono stacks with `var(--font-family-mono)` (or `var(--font-mono)` where used).
    - Fix undefined `var(--font-mono)` in `ticket/*`; remove the hardcoded stack from `global.css`.
    - Raise user-facing font sizes below 12px; keep documented exceptions only for non-content tokens (e.g. icon sizing), and record them in `token-lint.baseline.json`.
  - Logging: codemod script logs `[fonts.replace] {file, replacements}` and `[fonts.size] {file, from, to}`.
  - Acceptance: `rg "'IBM Plex Mono'" apps/services/frontend/src` returns 0; token lint reports no new font-family violations; no user-facing text below 12px.

- [ ] Task 8: Align the theme manager contract and add tests
  - Files: `apps/services/frontend/src/theme/types.ts`, `apps/services/frontend/src/theme/manager.ts`, `apps/services/frontend/src/theme/manager.spec.ts`, `apps/services/frontend/src/api/preferences.ts`, `apps/services/frontend/src/components/organisms/Header.vue`, `apps/services/frontend/src/App.vue`, `apps/services/frontend/src/styles/customer-overrides.css`.
  - Do:
    - Fix `THEME_CONTRACT_VERSION`/CSS version mismatch; update `knownVars` to include the new semantic/status/priority variables plus `--theme-mode`, `--design-source`, `--input`; add missing `--font-size-xs` or remove its usage.
    - Validate `font_family_sans` (do not bypass validation); reject unknown override keys; update `customer-overrides.css` to the new variable allowlist and document it.
    - Resolve the stale theme paths: either wire `api/preferences.ts` `theme` into `applyThemeMode` (including `system`) or remove the dead preference; align `Header.vue` and `App.vue` so both read the same `data-theme` state.
    - Tests: valid/invalid mode, 3/6/8-digit hex, invalid font family, unknown key, missing CSS variable, dark/light attribute behavior, persisted preference.
  - Logging: keep structured `theme.mode.applied`, `theme.override.applied`, `theme.override.invalid_color` events; add `theme.contract.mismatch` and `theme.preference.applied`.
  - Acceptance: `pnpm test` passes; no unvalidated override path; Header/App agree on the applied mode; no dead theme preference; tests reach TQS ≥ bronze.

### Phase 2: Core Components and Pilot Pages

- [ ] Task 9: Generate the component manifest and define the core 20
  - Files: `apps/services/frontend/package.json`, `apps/services/frontend/scripts/component-manifest.mjs`, `design/manifest.json`, `design/component-layers.md`, `design/component-states.md`.
  - Do:
    - Add `vue-component-meta` as a dev dependency; generate props/slots/events/emits for every SFC; update `pnpm-lock.yaml`.
    - Define the manifest schema: `name`, `layer`, `source`, `props`, `slots`, `events`, `states`, `testids`, `examples`.
    - Classify components into `ui-kit`, `organism`, `feature`, `page`; record the 20 core components and their import counts.
    - Create `design/component-states.md` for the core 20 and fix the `data-testid` convention (`<layer>-<component>-<action>`).
    - Add `manifest:check` to fail on drift.
  - Logging: `[ui.manifest] {components, core, generatedAt}`.
  - Acceptance: manifest includes all 80 SFCs; core 20 listed with schema fields; state matrix exists; `manifest:check` green.

- [ ] Task 9a: Split action and destructive color roles and migrate usages (depends on Tasks 3, 4, 5)
  - Files: `design/tokens.json`, `apps/services/frontend/src/styles/tokens.css` (generated), component and page files containing `color: var(--primary)`, `border-color: var(--primary)`, or `color: var(--destructive)`.
  - Do:
    - Define `--primary-text`, `--primary-border`, `--destructive-text` in both modes; keep `--primary`/`--destructive` as fill roles.
    - Migrate 93 `color: var(--primary)` usages to `--primary-text`, 38 `border-color: var(--primary)` usages to `--primary-border`, and 9 `color: var(--destructive)` usages to `--destructive-text`.
    - Preserve `background: var(--primary)` usages on the fill token; remove inline hex fallbacks in the migrated rules.
    - Re-run contrast checks for text and border pairs in both modes.
  - Logging: `[color.roles] {file, role, replacements}`; `[token.contrast]` covers the new pairs.
  - Acceptance: no `color: var(--primary)` or `color: var(--destructive)` remains; text ≥4.5:1 and borders ≥3.0:1 in both modes; visual baselines show no unintended changes.

- [ ] Task 10: Align the 12 core ui-kit components (depends on Task 9a)
  - Files: `src/components/ui-kit/{PrimaryButton,GhostButton,Badge,Dialog,Avatar,Select,Tab,InputGroup,SearchInput,TextInput,ExpandableSection,Toast}.vue`.
  - Do: replace raw colors/fonts with tokens; add focus-visible, disabled/loading/error states, 24×24 targets, and `data-testid` for core interactions; ensure dark/light parity; add state examples to the manifest notes.
  - Logging: component-level `console.warn` only for invalid prop/state; no debug logs in production paths.
  - Acceptance: zero raw hex/rgba in these files; token lint clean; visual/a11y checks pass for states; `data-testid` present on primary actions.

- [ ] Task 11: Align the 8 feature hotspots (depends on Task 9a)
  - Files: `src/components/organisms/{GraphVisualization,ClassTree,PropertyPanel}.vue`, `src/components/ontology/{AiSuggestionPanel,BatchUploader,ApplyProgressModal,ConflictResolver,SequencePreviewRow}.vue`.
  - Do:
    - Remove `var(--token, #hex)` fallbacks and bare colors (61 values in OntologyWorkspace’s hosted components; 39/31/29/23/13 in the feature files).
    - Move graph/chart colors into tokens; add empty/loading/error/partial states; ensure AI provenance labels and approval affordances use semantic colors.
    - Add `data-testid`/roles for graph nodes, tree nodes, upload/progress, conflicts.
  - Logging: keep existing AI/upload structured logs; add `ui.state` events for empty/error transitions where missing.
  - Acceptance: zero raw hex/rgba in these files; graph colors come from tokens; states are covered by screenshots.

- [ ] Task 12: Align the 5 pilot routes and shell (depends on Task 9a)
  - Files: `src/App.vue`, `src/pages/DashboardPage.vue`, `src/pages/OntologyWorkspace.vue`, `src/pages/ProjectsPage.vue`, `src/pages/GroupsPage.vue`, `src/pages/GroupDetailPage.vue`, `src/pages/VersioningPage.vue`.
  - Do:
    - Replace raw colors/font stacks with tokens; apply the App Shell pattern (sidebar + filterable table + detail panel) where applicable; keep the ontology graph split as a documented App Shell extension.
    - Align the inline shell in `App.vue` (header/sidebar markup, 8 hardcoded mono usages) with the same tokens and theme handling.
    - Complete empty/loading/error/retry states for each route; add `data-testid` to route-level actions and containers using the convention from Task 9.
    - Update `design/gui-tree.yaml` only for metadata/provenance (structure changes belong to Task 13).
  - Logging: route-level `ui.route.state` with route, state, retry count; no PII.
  - Acceptance: token lint zero for these files; 5 routes render in both themes; states are screenshot- and axe-covered.

- [ ] Task 12a: Adopt skill interaction constraints and i18n on pilot routes (depends on Task 12)
  - Files: `apps/services/frontend/src/App.vue`, pilot pages, `apps/services/frontend/src/composables/useI18n.ts`, `apps/services/frontend/src/locales/en.json`, `apps/services/frontend/src/locales/ru.json`, optional `src/components/ui-kit/ShortcutHelp.vue`.
  - Do:
    - Add a keyboard shortcut map and a `?` help surface; ensure all core pilot actions are keyboard-reachable.
    - Add in-app documentation links for pilot routes.
    - Add data export for loaded pilot tables/graph (CSV/JSON) where an API exists; otherwise record the backend dependency in the ADR.
    - Decide virtualization for lists >200 rows: implement with `@tanstack/vue-virtual` (update `pnpm-lock.yaml`) or record an ADR with a follow-up. Do not silently drop the skill's `virtualize-lists` constraint.
    - Route every new label, help text, and shortcut string through `useI18n`; update en/ru parity and add a missing-key test.
  - Logging: `[ui.shortcut] {opened}`, `[ui.export] {route, format, rows}`, `[ui.i18n] {missingKeys}`.
  - Acceptance: keyboard help and shortcuts work; export exists or the ADR records why not; virtualization is implemented or explicitly decided; en/ru parity test passes; no new hardcoded English.

### Phase 3: Gates and CI

- [ ] Task 13: Validate the page specification against the manifest and routes (depends on Task 9)
  - Files: `design/gui-tree.yaml`, `apps/services/frontend/scripts/validate-gui-tree.mjs`, `apps/services/frontend/package.json`.
  - Do:
    - Remove `source: design/frontend.pen`; reference `design/manifest.json`, `design/tokens.json`, and the router.
    - Validate every component reference exists in the manifest and every route exists in `src/router/index.ts`; check the 5 pilot routes explicitly.
    - Add a `gui-tree:validate` script to `package.json` for CI.
  - Logging: `[gui-tree.validate] {routes, components, missing}`.
  - Acceptance: validation green; no stale source path; unknown components fail.

- [ ] Task 14: Add visual regression for the 5 pilot routes (depends on Tasks 12, 12a)
  - Files: `tests/e2e/config/playwright.visual.config.ts`, `tests/e2e/specs/visual/pilot.spec.ts`, `tests/e2e/__screenshots__/**`, `tests/e2e/package.json`.
  - Do:
    - Two projects (dark/light) with `data-theme` set before navigation; deterministic fixtures (mock GraphQL/REST, fixed timezone/locale/DPR, disabled animations, `document.fonts.ready`).
    - `toHaveScreenshot` for 5 routes; `snapshotPathTemplate`; maxDiffPixelRatio/ threshold documented.
    - Add state fixtures for loading, empty, and error where the route supports them; reuse authenticated fixtures; do not audit the login redirect.
    - Generate baselines inside the CI Playwright image (`mcr.microsoft.com/playwright:v1.61.1-noble`) so local font rendering cannot poison them.
  - Logging: `[visual] {route, theme, state, snapshot, diff}`; artifacts on failure.
  - Acceptance: 10 route baselines plus state baselines committed; rerun is stable in CI; CI job produces reports.

- [ ] Task 15: Add the a11y gate and token contrast enforcement (depends on Tasks 12, 12a)
  - Files: `tests/e2e/package.json`, `tests/e2e/specs/a11y/pilot.spec.ts`, `tests/e2e/config/playwright.a11y.config.ts`, `apps/services/frontend/scripts/token-contrast.mjs`.
  - Do:
    - Add `@axe-core/playwright`; authenticate via fixtures; run WCAG 2.2 AA tags on 5 routes × dark/light.
    - Fail on critical/serious; allow documented exclusions only with an ADR reference.
    - Include keyboard checks (focus visible, tab order), reduced-motion/high-contrast smoke, and 320 CSS px / 200% zoom reflow checks.
    - Replace the unauthenticated axe/contrast specs that currently audit the login redirect.
  - Logging: `[a11y] {route, theme, violations, tags}` and `[a11y.reflow] {route, width, zoom}`.
  - Acceptance: 0 critical/serious; reflow passes; contrast script green; existing unauthenticated axe spec is replaced.

- [ ] Task 16: Wire new gates into CI and fix mutating lint (depends on Tasks 5, 9, 13, 14, 15)
  - Files: `deploy/ci/gitlab-ci.yml`, `apps/services/frontend/package.json`, `tests/e2e/package.json`, `Makefile`.
  - Do:
    - Switch `frontend-lint` to `pnpm run lint:ci`.
    - Add `frontend-token-lint` (token-lint + contrast + tokens:check) and `frontend-contract` (manifest:check + gui-tree:validate) in the lint stage.
    - Add `frontend-e2e-visual`/`frontend-e2e-a11y` in the test stage with the Playwright image and `deploy/docker-compose.test.yml`; publish reports/artifacts.
    - Pin the Playwright image to the lockfile version (1.61.1); run `pnpm install --frozen-lockfile` in every frontend job.
    - Scope jobs with `rules: changes` for frontend, tests, design, and CI files.
  - Logging: CI job logs the exact commands, image tag, and artifact paths.
  - Acceptance: pipeline green on the pilot MR; frozen lockfile install passes; no mutating lint; contract-first gates (tokens, manifest, gui-tree) run in CI; artifacts available.

- [ ] Task 17: Stabilize core E2E selectors (depends on Tasks 10, 11, 12, 12a)
  - Files: `tests/e2e/pages/*.page.ts`, `tests/e2e/specs/gui/flows/{editor,graph-visualization,abox-crud,org-lifecycle}.spec.ts`, core components/pages.
  - Do:
    - Add `data-testid`/accessible roles to core components/pages using the `<layer>-<component>-<action>` convention from Task 9; replace CSS-class selectors in core flows.
    - Update page objects; keep class selectors only in non-pilot specs, documented.
    - Remove the hardcoded expired JWT in `screens-rendering.spec.ts` (use the fixture).
  - Logging: test annotations include route/state/testid; no console noise.
  - Acceptance: core GUI specs pass; no CSS-class selectors in core page objects; auth fixture is the only token source.

### Phase 4: .pen Retirement and Governance

- [ ] Task 18: Run the .pen parity audit
  - Files: `design/pen-parity.md` (temporary; moved to `design/archive/pen/` in Task 19).
  - Do:
    - Run `node .ai-factory/scripts/_analyze_refs.js design/pages/<page>.pen broken` for all 26 pages; record broken refs.
    - Map every page to a route/component or mark a decision: `landing` → `publish-browse-ui` (out of scope); `GroupDetailPage` has no dedicated page; 6 versioning views map to `VersioningPage`; `dialogs.pen` maps to modal components.
    - Record traceability gaps: `landing`, `create-group`, `create-project` are missing DesignArtifact entries.
  - Logging: capture validator output per page in the audit artifact.
  - Acceptance: all 26 pages mapped or explicitly decided; no “unknown” entries.

- [ ] Task 19: Archive the .pen workflow
  - Files: `design/archive/pen/**`, `design/README.md`, `design/gui-tree.yaml`, `.ai-factory/scripts/_analyze_refs.js` (reference update).
  - Do:
    - `mkdir -p design/archive/pen`; `git mv design/pages design/archive/pen/pages`; `git mv design/ui-kit.lib.pen design/archive/pen/ui-kit.lib.pen`; move the old README to `design/archive/pen/README.pen.md`.
    - Write a new `design/README.md` describing canonical artifacts (`tokens.json`, `manifest.json`, `gui-tree.yaml`, `direction/`, `golden/`) and the archive policy.
    - Keep `design/vedo-core-logo-1.jpg` as a brand asset; update its path only if moved.
    - Update/remove `_analyze_refs.js` references; the script is archived with the .pen workflow.
  - Logging: archive script logs `[design.archive] {from, to, files}`.
  - Acceptance: no `.pen` outside `design/archive/pen/`; README has no Pencil instructions; logo still resolves.

- [ ] Task 20: Remove live .pen references and update traceability
  - Files: `AGENTS.md`, `apps/services/frontend/src/App.vue`, page/component comments, `src/styles/tokens.css` headers, `design/customization-variables.md`, `design/gui-tree.yaml`, `.ai-factory/traceability/traceability.ttl`, `.ai-factory/rules/base.md`, `.ai-factory/RULES.md` (reference only).
  - Do:
    - Replace stale `design/frontend.pen` and `ui-kit.lib.pen` references with `design/tokens.json`, `design/manifest.json`, `design/gui-tree.yaml`, or `design/direction/`.
    - Remove the 23 page-level and 2 coarse `DesignArtifact` entries; add canonical entries for tokens, manifest, GUI tree, and direction artifacts; fix the directory-as-file entry.
    - Update `rules/base.md` design-artifact mapping and remove stale `specs/ui` references.
    - Treat `.ai-factory/plans/**` as historical records: do not rewrite old plans; exclude them from the live-ref gate. `design/archive/pen/**` is also historical and gets no new DesignArtifact entries.
  - Logging: `[traceability.design] {added, removed, staleRefs, excludedHistorical}`.
  - Acceptance: `rg "\.pen|frontend\.pen|ui-kit\.lib\.pen"` outside `design/archive/pen/`, `.ai-factory/patches|evolution`, and `.ai-factory/plans/**` returns 0; TTL validates; archived files are not registered as active artifacts.

- [ ] Task 21: Publish contract-first rules and documentation
  - Files: `.ai-factory/RULES.md`, `design/README.md`, `design/UI-ACCEPTANCE.md`, `AGENTS.md`, `docs/antora/developer-guide/modules/ROOT/pages/design-system.adoc`, `docs/antora/developer-guide/modules/ROOT/nav.adoc`.
  - Do:
    - Replace §Design-First Frontend Development with contract-first rules: canonical tokens/manifest/gui-tree; reuse-or-extend manifest rule; UI acceptance rubric ≥16/20 with no zeros in a11y/states; screenshot+axe gates; `.pen` archived; design review via screenshots/MASTER.
    - Create `design/UI-ACCEPTANCE.md` with the 10-criterion rubric (≥16/20, no zeros in a11y/states) and examples; link it from `design/README.md`.
    - Document the `data-testid` convention and the action-role tokens (`--primary-text`, `--primary-border`, `--destructive-text`).
    - Document the adopted ui-ux-pro-max direction, role mapping, corrections, font policy, and gates.
    - Update AGENTS.md tree and Antora nav.
  - Logging: docs task records the rule diff and nav entry in the commit message.
  - Acceptance: rules are enforceable by the gates; Antora build links resolve; no design-first language remains; the ADR boundary check confirms no forbidden design-system patterns or stale artifact paths remain in the implementation.

- [ ] Task 22: Refresh skill context and run final verification
  - Files: `.ai-factory/skill-context/**`, `.ai-factory/traceability/traceability.ttl`, verification report artifact.
  - Do:
    - Run `$aif-evolve` (or the project’s equivalent) to regenerate skill context so the legacy `.pen` library-first rule is replaced by contract-first rules.
    - Re-run all gates and record results: typecheck, lint:ci, unit, tokens:check, token-lint, contrast, visual, a11y, core E2E.
    - Update traceability for new test suites and design artifacts; verify TQS ≥ bronze and no B1–B7.
    - Note unrelated CI breakage as known issues (do not fix here).
  - Logging: final verification report includes command, exit code, artifact path, and timestamp.
  - Acceptance: all global acceptance criteria pass; skill context contains no `.pen`-first rule; traceability has no dangling references.
