# Implementation Plan: Known Issues Remediation (KI-008…KI-020)

Branch: feature/sdd-spec-migration (current; no new branch created — working tree contains unrelated changes, plan file uses a slug because branch creation was intentionally skipped)
Created: 2026-12-23
Refined: 2026-12-24 (aif-improve: new DropdownMenu task, concrete wiring findings, dependency fixes)

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: The audit findings block the demo chain (project open, dashboard, public view, review routes) and its gate checks (axe, 320px, real-auth E2E).

## Research Context
Source: .ai-factory/RESEARCH.md (Active Summary) — the active summary covers REST/publishing/write-path work and contains no UI or gateway-parity decisions. Constraints carried into this plan: Vue 3 Composition API + TypeScript, Go api-gateway as the single external REST surface, contract-first design artifacts in Git (`design/`), spec anchors in `specs/`, and the audit registry in `specs/known-issues.md`.

## Acceptance Criteria
- [ ] Gateway tests pass: `cd apps/services/api-gateway && go test ./...`
- [ ] Public browse tests pass: `cd apps/services/public-browse-api && cargo test` (or the service's existing test command)
- [ ] Frontend unit tests pass: `cd apps/services/frontend && pnpm test`
- [ ] Frontend static checks pass: `cd apps/services/frontend && pnpm typecheck && pnpm lint:ci && pnpm build`
- [ ] Design contract checks pass: `cd apps/services/frontend && pnpm design:validate`
- [ ] Test stack serves real APIs without mocks: `config.js` contains a non-empty `DEV_JWT_TOKEN` when `VEDO_SKIP_AUTH=true`, and `/api/v1/dashboard` responds `200` for the dev session
- [ ] Playwright design gate passes for dark and light themes (axe critical/serious = 0, 320px/reduced-motion overflow check, refreshed baselines)
- [ ] Playwright GUI smoke/flows pass for every route listed in KI-008…KI-020 without relying on `/api/v1/**` `page.route` mocks for the fixed endpoints
- [ ] Each `KI-008…KI-015` and `KI-020` entry in `specs/known-issues.md` is either `fixed` with the regression test reference or `known limitation` with explicit rationale
- [ ] Test Quality Score (TQS) >= bronze (6.0) for newly added tests; no B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [ ] Traceability annotations are present (`// Validates: REQ-...`) and `specs/traceability.yaml` is updated for every new or changed test suite
- [ ] `bash tools/scripts/specs-validate.sh --fast` passes after registry/spec updates
- [ ] No legacy stubs respond with silent no-ops: every user action either performs its contract action, shows an explicit planned-state message, or reports an explicit error through the UI feedback pattern

## Commit Plan
- **Commit 1** (after tasks 1-3): "fix(platform): restore real-auth test stack, repair broken routes, add menu primitive"
- **Commit 2** (after tasks 4-7): "feat(gateway): implement missing dashboard, inbox, project, public, and review endpoints"
- **Commit 3** (after tasks 8-10): "fix(ui): make dead controls functional and add regression coverage"
- **Commit 4** (after task 11): "docs(specs): close audited known issues and refresh verification gates"

## Tasks

### Phase 0: Test Harness, Routing, and Shared Menu Primitive

- [x] **Task 1: Restore real authentication in the test stack**
  - `deploy/docker-compose.test.yml` sets `VEDO_SKIP_AUTH: "true"` but never passes `VEDO_DEV_JWT_TOKEN`, so `config.js` ships `DEV_JWT_TOKEN: ""` and the frontend falls back to `skip-auth-token`, which the gateway rejects (`401 Invalid or expired token`).
  - Reuse the existing generator `deploy/dev-jwt/gen-dev-jwt.js` instead of inventing a new token mechanism. `Makefile:1075-1077` currently mints the token only when `ENV=dev`, and `docker-up-test` calls `docker-up ENV=test`, so the token is empty — extend the condition to `ENV=dev` or `ENV=test`.
  - Pass `VEDO_DEV_JWT_TOKEN: ${VEDO_DEV_JWT_TOKEN:-}` into the test frontend service in `deploy/docker-compose.test.yml` following the pattern in `deploy/docker-compose.dev.yml:57`, and verify the gateway in the test stack accepts the same signed JWT (matching key/secret configuration). Keep the production guard in `apps/services/frontend/docker-entrypoint.sh` (`VEDO_SKIP_AUTH` must stay `false` in production; token honored only when `VEDO_SKIP_AUTH=true`).
  - Verify `config.js` is generated with the token and that a real browser session without `vedo_session` injection loads `/api/v1/dashboard` without `401` (or with the contract status once Task 4 lands).
  - Logging: entrypoint emits `INFO [entrypoint] dev JWT loaded from VEDO_DEV_JWT_TOKEN` without printing the token value; never log the token or Authorization header in compose, gateway, or tests. Gateway auth failures log at `WARN` with request id only.
  - Specs: `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category A authentication); `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`.
  - Files: `deploy/docker-compose.test.yml`, `config/.env.test`, `Makefile`, `deploy/dev-jwt/gen-dev-jwt.js` (only if test params needed), `apps/services/frontend/docker-entrypoint.sh`, `apps/services/frontend/src/auth/session.ts` (only if fallback token handling needs correction), related tests.
  - Depends on: none.

- [x] **Task 2: Repair the `/metrics` collision and the `/help` dead route**
  - **KI-011**: `apps/services/frontend/nginx.conf:93-104` serves `location = /metrics` as Prometheus `text/plain` and only rewrites to the SPA when query args are present. Remove the `location = /metrics` block so the SPA fallback serves `index.html`; move the Prometheus exposition to a dedicated scrape path (e.g. `/internal/metrics`) and keep the scrape content/headers there.
  - Update `deploy/observability/prometheus/prometheus.yml`: the `vedo-frontend` job (`lines 145-152`) currently scrapes `frontend:5173/metrics` (dev Vite port) with `metrics_path: /metrics`; align the target/port with the compose frontend service and set the new scrape path. Update the `available` arrays in nginx JSON error responses (`nginx.conf:152,157`) to stop advertising `/metrics` as a machine endpoint.
  - **KI-014**: `AppShell.vue:250-253` pushes `/help` with no route. Add a `/help` route that resolves to a real destination: either a localized in-app help page linking to the Antora user/developer guide entry points, or point the sidebar/topbar entries directly at the documented user-guide URL. Do not author new user-guide content in this task; do not leave a route that renders 404.
  - Logging: nginx access log keeps the JSON format; no new runtime logging in the help view. Prometheus config change is verified by curl status/content-type on the new scrape path and by confirming `/metrics` returns `index.html`.
  - Specs: `ADR-DES.INFRA.otel-observability-strategy` → `specs/adr/ADR-DES.INFRA.otel-observability-strategy.md` (metrics endpoint); `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category B navigation); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Files: `apps/services/frontend/nginx.conf`, `deploy/observability/prometheus/prometheus.yml`, `apps/services/frontend/src/router/index.ts`, `src/layouts/AppShell.vue`, `src/components/layout/AppTopbar.vue`, `src/locales/ru.json`, new help view (if in-app), related tests.
  - Depends on: Task 1.

- [x] **Task 3: Add the shared accessible dropdown menu primitive**
  - `apps/services/frontend/src/components/ui-kit/` has no menu/popover primitive (only buttons, dialog, tabs, table, form controls), while `design/gui-tree.yaml:89-93` requires a popup menu for Create (`New project` / `New group`) and Task 8 adds a user menu and a project-actions menu. Without a shared primitive there will be three ad-hoc implementations with inconsistent focus/Escape/ARIA behavior.
  - Contract first: update `design/component-states.md` with the menu states (closed/open, hover, focus, disabled, selected; keyboard navigation, Escape, outside click, focus return) and update `design/gui-tree.yaml` only if the trigger/entry names change; regenerate `design/manifest.json` with `pnpm manifest:generate` and run `pnpm design:validate`.
  - Implement `src/components/ui-kit/DropdownMenu.vue`: trigger slot with `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; list with `role="menu"`/`role="menuitem"`; ArrowUp/ArrowDown/Home/End navigation, Enter/Space activation, Escape closes and returns focus to the trigger, outside click closes, disabled items are skipped, optional dividers and icons from the existing icon family; no layout-shifting press animation; dark/light/high-contrast tokens only.
  - Logging: pure presentational primitive does not log; the owning menus in Task 8 emit their own `logUiEvent` calls. No user data in logs.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md` (§Решение п.2); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (keyboard/focus, 2.4.3/4.1.2).
  - Files: `apps/services/frontend/src/components/ui-kit/DropdownMenu.vue`, `src/__tests__/DropdownMenu.spec.ts`, `design/component-states.md`, `design/manifest.json`, `design/gui-tree.yaml` (if changed).
  - Depends on: Task 2.

**Phase 0 DoD:** The test stack serves real APIs with a valid dev JWT, `/metrics` resolves to the Vue route while Prometheus scrapes a dedicated path, `/help` resolves to a real destination, and a reusable accessible menu primitive exists in the design contract and ui-kit. Verifies `KI-011`, `KI-014`, `KI-015`, `ADR-DES.UI.design-system-contract` §Решение п.2 and `REQ-NFR-ui.usability.wcag-mvp-scenarios` category A/B.

### Phase 1: Gateway and Service API Parity

- [x] **Task 4: Implement dashboard, inbox, and command-palette search endpoints**
  - **KI-008**: `GET /api/v1/dashboard`, `GET /api/v1/inbox` (list/filter), `GET /api/v1/inbox/counters`, `POST /api/v1/inbox/{id}/read`, `POST /api/v1/inbox/{id}/done`, and command-palette search currently answer `404 GATEWAY-NOT-FOUND` or `401`.
  - Read the frontend clients `apps/services/frontend/src/api/dashboard.ts`, `api/inbox.ts`, `api/search.ts` and derive exact request/response shapes before implementing. Add gateway routes that authenticate the session, aggregate from existing services (projects/ontology list from auth/ontology services, MR/commits/comments from versioning/commenting services, or documented zero values where a service has no data yet), and return the contract envelope `{success, data, error, metadata}` consistent with the other REST endpoints.
  - Search semantics: `apps/services/public-browse-api/src/lib.rs:74` already serves `/api/v1/search` for published ontologies, while the palette calls authenticated `/search` (`api/search.ts:95`). Implement the gateway authenticated search scoped to projects/groups the caller can see, with its own contract — do not reuse the public endpoint and do not leak cross-tenant names; read `api/search.ts` first to match the client's query/response fields.
  - Wire retry semantics: a failed load must surface an explicit error and Retry must re-trigger the request (not a silent no-op). If an aggregate sub-source is unavailable, return partial data with a per-widget error marker instead of failing the whole dashboard, where the contract allows it.
  - Logging: gateway handlers log request start/finish with route, status, duration and request id at `INFO`; upstream failures at `ERROR` with service name and error kind (no user names, ontology names, or descriptions); never log Authorization headers or search query text.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `REQ-FR-ui.experience.command-palette` → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`.
  - Files: `apps/services/api-gateway/` (routes, handlers, aggregation client, tests), `apps/services/frontend/src/api/dashboard.ts`, `api/inbox.ts`, `api/search.ts` (only if shape differs), `src/layouts/AppShell.vue`, `src/pages/DashboardPage.vue`, `src/pages/InboxPage.vue`, `src/components/dashboard/*`, related tests.
  - Depends on: Task 1.

- [x] **Task 5: Restore project resolution for slug and ontology identifiers**
  - **KI-009**: list projects returns `id=44444444-…` / `slug=demo-project`, but `GET /api/v1/projects/{slug}` answers `404`, `GET /api/v1/projects/{ontology_id}` answers `404`/`400 repository/branches`, and project rows navigate to `/project/demo-project/workspace`, which renders `Project not found`.
  - Root cause in the frontend: `ProjectsPage.vue:156-158` navigates with `project.slug || project.id`, while `GET /api/v1/projects/:id` is handled by `orgHandler` (gRPC auth) that only resolves UUIDs and versioning-service rejects non-UUID ids with `400 repository/branches`. Establish one owner for resolution:
    - pick either a gateway slug→UUID resolver (lookup in the org/auth service list) or make the frontend resolve slug → UUID from the list payload before navigating/calling project-scoped endpoints;
    - the frontend must always pass `project.id` (UUID) to `/projects/{pid}` and `/projects/{pid}/repository/*`; `ontology_id` is an internal field and must never be used as project id (`api/ontology.ts:144`, `useVersionContext.ts`);
    - ensure `repository/branches` and `repository/commits` return real data/empty lists for valid projects instead of 404/400.
  - Preserve visibility/auth checks: resolving by slug must not bypass project visibility or membership checks; a caller without access gets `404` for private projects and `403` where the contract requires it.
  - Frontend: `ProjectsPage` row navigation uses the canonical identifier; `useVersionContext`/Workspace/Overview load project metadata for that identifier and show explicit error/empty state otherwise.
  - Logging: resolution handler logs `DEBUG` resolve attempt with input kind (`uuid|slug`) and outcome (`found|not_found`), never the raw slug if it may contain private names at `INFO`; errors at `WARN` with request id.
  - Specs: `ADR-DES.API.organization-rest-endpoints` → `specs/adr/ADR-DES.API.organization-rest-endpoints.md`; `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.ontology-overview` → `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`.
  - Files: `apps/services/api-gateway/` project routes/resolver, auth/ontology service client, `apps/services/frontend/src/pages/ProjectsPage.vue`, `src/components/projects/*`, `src/composables/useVersionContext.ts`, `src/router/index.ts`, `src/pages/OntologyWorkspace.vue`, `src/pages/OntologyOverviewPage.vue`, related tests.
  - Depends on: Task 1.

- [x] **Task 6: Serve published ontologies anonymously for public view**
  - **KI-010**: `GET /api/v1/ontologies/{id}` returns `401`, but the public read-only view (`/public/:id`) must load a published snapshot without authentication.
  - The gateway currently has no proxy to `public-browse-api`, and `public-browse-api` exposes `/api/v1/ontologies/:ontology_id` (`src/lib.rs:67`), which collides with the protected gateway route. `apps/services/api-gateway/main.go:128` already exempts `/api/v1/public/` and `/api/v1/docs/` from auth.
  - Add a `PUBLIC_BROWSE_API_URL` proxy in the gateway under `/api/v1/public/*` (e.g. `/api/v1/public/ontologies/:id` and the class-tree route) mapping to the `public-browse-api` handlers (strip the `/public` prefix in the proxy or add public-prefixed routes in `public-browse-api`). Keep authenticated ontology reads on the existing protected route. A non-published or nonexistent id must return `404` (not `401`/leak), and the snapshot must never expose draft/branch data or secrets.
  - Wire the compose/test environment variable for `PUBLIC_BROWSE_API_URL` following the existing `*_SERVICE_URL` pattern. Update `usePublicOntology.ts`/`PublicOntologyPage.vue` to use the public endpoint and render the read-only banner; Retry re-issues the public request.
  - Logging: gateway logs public read at `INFO` with route, status, request id (no ontology content); `public-browse-api` logs missing snapshot at `WARN` with id key only; never log snapshot payload.
  - Specs: `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`; `ADR-DES.UI.public-landing-architecture` → `specs/adr/ADR-DES.UI.public-landing-architecture.md`; `REQ-FR-ui.experience.public-landing` → `specs/fun-req/REQ-FR-ui.experience.public-landing.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category F).
  - Files: `apps/services/api-gateway/` auth exemptions and public proxy, `deploy/docker-compose*.yml` env vars, `apps/services/public-browse-api/`, `apps/services/frontend/src/composables/usePublicOntology.ts`, `src/pages/PublicOntologyPage.vue`, related tests (including an anonymous-request test proving the bypass covers only published snapshots).
  - Depends on: Task 1.

- [x] **Task 7: Replace versioning/MR/validation/comments stubs with real wiring and explicit errors**
  - **KI-012**: `repository/commits` returns `503`, `repository/branches` `400`, `/api/v1/versioning/tags` `404`, `projects/{id}/merge_requests` `501`, `ontologies/{id}/validate` `415`, `ontologies/default/comments` `503`; action buttons give no visible feedback; `/comments` without project context calls a default id.
  - Read the handler source and the consuming client (`versioning.ts`, `merge-requests.ts`, `validation.ts`, `comments.ts`) before changing assertions. Separate intentional planned stubs from miswired routes — do **not** implement the M10 MR workflow or the M11 publishing pipeline in this task:
    - **Planned by ADR (leave the stub, fix the UI):** `/projects/:id/merge_requests` and `/projects/:id/repository/branches/merge` are explicit `501 + x-vedo-status: planned` stubs (`routes.go:182-185`); `/projects/:id/merge_requests/:iid/notes` (`api/comments.ts:145,163`) is not registered and has no MR backend yet. Surface a clear "planned" state in the UI instead of a generic failure; do not fake merge behavior.
    - **Missing gateway registrations used by the frontend (must work):** `/projects/:id/repository/validate`, `/projects/:id/repository/validation/checks`, `/projects/:id/repository/validation/history` (`api/validation.ts:131-183`) and `/versioning/tags` (`api/versioning.ts:281`) are not registered in `apps/services/api-gateway/routes.go` and currently return `404 GATEWAY-NOT-FOUND`. Register/proxy them to the owning service (project-scoped versioning/ontology-service validation endpoints as available).
    - **Miswired/failing:** `/ontologies/:id/validate` is proxied to ontology-service but returns `415` — read the ontology-service handler (expected content-type/Idempotency-Key) and fix the request contract or route; `/ontologies/:id/comments` returns `503` — inspect the commenting-service health/route and fix; `CommentsPage.vue` must not call `ontologies/default/comments` without a project context — disable and explain when no project is selected.
  - Frontend: every action (Validation run/compare, MR filters, commit/branch/tag load, comment submit, Retry) maps failures/planned responses to an explicit inline error, planned notice, or toast via the shared error-presentation composable; no silent no-op. Loading/empty/error/planned states remain distinguishable.
  - Logging: gateway logs proxied route and upstream status at `INFO`, upstream failures at `ERROR` with error kind; frontend emits `logUiEvent("review.action_failed", {action, errorKind}, "warn")` and similar without comment bodies, query text, or emails.
  - Specs: `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml` (AC-1–AC-6); `REQ-FR-ui.experience.merge-request-detail` → `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml` (AC-1–AC-6); `REQ-FR-ui.experience.merge-request-checks` → `specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`.
  - Files: `apps/services/api-gateway/` versioning/MR/validation/comments routes, `apps/services/frontend/src/api/versioning.ts`, `merge-requests.ts`, `validation.ts`, `comments.ts`, `src/pages/VersioningPage.vue`, `src/pages/MergeRequestsPage.vue`, `src/pages/ValidationPage.vue`, `src/pages/CommentsPage.vue`, `src/components/organisms/*` touched, related tests.
  - Depends on: Task 5.

**Phase 1 DoD:** Dashboard/inbox/search, project resolution, public snapshot reads and the review endpoints are reachable through the gateway with contract statuses; planned M10/M11 capabilities are clearly marked as planned in the UI, not silent no-ops. Verifies `KI-008`, `KI-009`, `KI-010`, `KI-012`, `REQ-FR-ui.experience.gui-implementation`, `REQ-FR-ui.experience.notification-inbox`, `REQ-FR-ui.experience.command-palette`, and `REQ-FR-ui.experience.semantic-diff-review` AC-1–AC-6.

### Phase 2: Frontend Controls and Coverage

- [x] **Task 8: Make the dead and contract-violating controls functional**
  - **KI-013**, with concrete wiring:
    - `AppTopbar.vue:73` user menu: the `.header-avatar-menu` button has no `@click` — wire it to `DropdownMenu` with session/profile info and sign-out; keyboard accessible, Escape/focus return;
    - `AppShell.vue:246-249` `handleCreate`: currently `router.push('/dashboard/projects')` — replace with the `DropdownMenu` popup `New project` / `New group` per `design/gui-tree.yaml:89-93`, entries navigate to the existing create routes;
    - `DashboardPage.vue:20` status button: no handler — either open a status dialog/action backed by an endpoint or remove/hide it if the capability is not in the contract (no no-op button);
    - `ProjectsPage.vue` `onProjectAction`: only logs `projects.action` and no menu appears; `ProjectRow.vue:30` emits `action` — wire to `DropdownMenu` with accessible actions and focus return;
    - `OntologyWorkspace.vue` `handlePublish`: only logs `ui.workspace.publish_requested`; publishing is a planned capability (KI-001 / M11) — render it as disabled with a visible explanation instead of a silent no-op (or open the documented publish flow if one already exists);
    - Retry buttons must trigger the request and show loading/error feedback.
  - Reuse the `DropdownMenu` primitive from Task 3; follow `design/component-states.md` and `design/gui-tree.yaml`; update the design contract first if a new menu/state is introduced (`pnpm manifest:generate`, `pnpm design:validate`).
  - Logging: `logUiEvent("shell.user_menu.open"/"close", {}, "debug")`, `logUiEvent("shell.create_menu.open", {}, "debug")`, `logUiEvent("projects.row_menu.open", {}, "debug")`, `logUiEvent("workspace.publish.open", {available}, "debug")`; no user names/emails in payloads.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (keyboard/focus); `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`.
  - Files: `apps/services/frontend/src/components/layout/AppTopbar.vue`, `src/layouts/AppShell.vue`, `src/components/projects/ProjectRow.vue`, `src/pages/DashboardPage.vue`, `src/pages/ProjectsPage.vue`, `src/pages/OntologyWorkspace.vue`, `src/components/ui-kit/DropdownMenu.vue` (consume), `design/gui-tree.yaml` / `design/manifest.json` if contract changes, related tests.
  - Depends on: Tasks 3, 4, 5.

- [x] **Task 9: Explain OAuth provider availability on the login page**
  - **KI-020**: `LoginPage.vue:44-55` hardcodes four of five OAuth providers `disabled: true` without explanation; only corporate SSO is active.
  - Add a visible, localized explanation next to the disabled buttons (add a locale key in `src/locales/ru.json`, e.g. «Внешние провайдеры пока недоступны; используйте корпоративный SSO»), keep the native `disabled` state, and attach `aria-describedby`/tooltip with the reason (extend `OAuthButton.vue` with an optional description prop if it does not already accept one). Do not enable providers that are not configured in `AUTH_BOUNDARY`. Ensure contrast, focus order, and no layout shift at 320px.
  - Logging: no new logging for pure presentation; if selection of an unavailable provider is somehow reachable, `logUiEvent("auth.provider.unavailable", {provider}, "debug")`.
  - Specs: `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category A); `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`.
  - Files: `apps/services/frontend/src/pages/LoginPage.vue`, `src/components/ui-kit/OAuthButton.vue` (if description support needed), `src/locales/ru.json`, related tests.
  - Depends on: none.

- [x] **Task 10: Add regression coverage and refresh E2E/visual gates**
  - Add focused gateway tests (table-driven, real HTTP routes per existing `auth_integration_test.go` / `versioning_routes_test.go` pattern) for dashboard/inbox/counters/search, project resolution (uuid + slug + unauthorized), public anonymous read, and each fixed review endpoint status. Read the handler source before deriving assertions.
  - Add/update frontend Vitest specs with BDD names (`'should <expected> when <condition>'`): DropdownMenu keyboard/Escape/focus return, user/create/project menus, Retry feedback, `/metrics` and `/help` routes, OAuth disabled explanation, public read-only banner, planned-state and review action error presentation. BDD naming: `should <expected> when <condition>`. Anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Update Playwright `tests/e2e/specs/design/*` and `tests/e2e/specs/gui/smoke/*`/`flows/*`: remove mocks for the fixed endpoints where the real-auth test stack now serves them (keep mocks only for intentional fixture isolation), add checks for `/metrics` SPA route, `/help`, menus, and refresh dark/light visual baselines after review.
  - Logging: tests spy on `logUiEvent` where UI events are asserted and must not log secrets/fixture tokens; Playwright fails on unhandled `pageerror` and unexpected `console.error`.
  - Specs: `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml`.
  - Files: `apps/services/api-gateway/*_test.go`, `apps/services/frontend/src/__tests__/*.spec.ts`, `tests/e2e/specs/design/*`, `tests/e2e/specs/gui/smoke/*`, `tests/e2e/specs/gui/flows/*`, `tests/e2e/specs/design/__screenshots__/*`.
  - Depends on: Tasks 1-9.

### Phase 3: Registry Close-out and Final Gate

- [x] **Task 11: Close the known-issues registry and run the final gates**
  - Update `specs/known-issues.md`: for each of `KI-008…KI-015`, `KI-020`, set status `fixed` (with the regression test path) or `known limitation` (with rationale and remaining owner) — never leave `open` after the plan; update the registry table statuses/owners in the same change. Keep `KI-001…KI-007` untouched unless a task above resolves one (then annotate with the fix reference and keep the registry rule that an architectural gap links to an ADR candidate).
  - Update `specs/traceability.yaml`: add `vdo:TestSuite` entries for every new/renamed test file and `vdo:validates` triples for every `// Validates: REQ-...` annotation; remove stale triples for deleted/renamed tests. If `specs/` changed, rebuild the corpus: `python3 scripts/ci/build_manifest.py`, `python3 scripts/ci/build_index.py`, then `bash tools/scripts/specs-validate.sh --fast`.
  - Docs checkpoint: update `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` or `configuration.adoc` with how the test stack provides `VEDO_DEV_JWT_TOKEN`, the new Prometheus scrape path, and the public read endpoint if they are developer-facing; do not add work logs to docs.
  - Run the complete gate: `cd apps/services/api-gateway && go test ./...`; `cd apps/services/public-browse-api && cargo test`; `cd apps/services/frontend && pnpm typecheck && pnpm lint:ci && pnpm test && pnpm build && pnpm design:validate`; `bash tools/scripts/specs-validate.sh --fast`; Playwright design gate (dark/light) and GUI smoke/flows against the rebuilt test stack.
  - Logging: no runtime logging; CI/validator output is the evidence, recorded in the commit message.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `REQ-FR-ui.experience.public-landing` → `specs/fun-req/REQ-FR-ui.experience.public-landing.yaml`.
  - Files: `specs/known-issues.md`, `specs/traceability.yaml`, `specs/manifest.json`, `specs/index/*`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` / `configuration.adoc`, related unit/e2e tests.
  - Depends on: Tasks 1-10.

**Phase 3 DoD:** Every audited KI entry has a closed status and a regression test or documented limitation; all gateway/frontend/spec/design/Playwright gates are green on the real-auth test stack, and `/metrics`, `/help`, and the menu controls behave per contract. Verifies `KI-008…KI-015` and `KI-020`, `REQ-FR-ui.experience.gui-implementation`, `REQ-NFR-ui.usability.error-feedback`, and `REQ-NFR-ui.usability.wcag-mvp-scenarios` categories A–D/F.

## Task Dependency Summary

```text
Task 1 -> Task 2 -> Task 3
Task 1 -> Tasks 4, 5, 6
Task 5 -> Task 7
Tasks 3,4,5 -> Task 8
Task 9 -> independent
Tasks 1-9 -> Task 10
Tasks 1-10 -> Task 11
```
