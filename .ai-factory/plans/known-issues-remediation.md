# Implementation Plan: Known Issues Remediation (KI-008…KI-020)

Branch: feature/sdd-spec-migration (current; no new branch created — working tree contains unrelated changes, plan file uses a slug because branch creation was intentionally skipped)
Created: 2026-12-23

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
- [ ] Each `KI-008…KI-020` entry in `specs/known-issues.md` is either `fixed` with the regression test reference or `known limitation` with explicit rationale
- [ ] Test Quality Score (TQS) >= bronze (6.0) for newly added tests; no B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`)
- [ ] Traceability annotations are present (`// Validates: REQ-...`) and `specs/traceability.yaml` is updated for every new or changed test suite
- [ ] `bash tools/scripts/specs-validate.sh --fast` passes after registry/spec updates
- [ ] No legacy stubs respond with silent no-ops: every user action either performs its contract action or reports an explicit error through the UI feedback pattern

## Commit Plan
- **Commit 1** (after tasks 1-2): "fix(platform): restore real-auth test stack and repair broken routes"
- **Commit 2** (after tasks 3-6): "feat(gateway): implement missing dashboard, inbox, project, public, and review endpoints"
- **Commit 3** (after tasks 7-9): "fix(ui): make dead controls functional and add regression coverage"
- **Commit 4** (after task 10): "docs(specs): close audited known issues and refresh verification gates"

## Tasks

### Phase 0: Test Harness and Routing Foundation

- [ ] **Task 1: Restore real authentication in the test stack**
  - `deploy/docker-compose.test.yml` sets `VEDO_SKIP_AUTH: "true"` but never passes `VEDO_DEV_JWT_TOKEN`, so `config.js` ships `DEV_JWT_TOKEN: ""` and the frontend falls back to `skip-auth-token`, which the gateway rejects (`401 Invalid or expired token`).
  - Add an explicit test-stack dev JWT provisioning step: either pin a test-only `VEDO_DEV_JWT_TOKEN` (signed with the test gateway secret, documented as test-only) in `deploy/docker-compose.test.yml`/`config/.env.test`, or generate it in the test startup script and pass it via `VEDO_DEV_JWT_TOKEN`. Keep the production guard in `apps/services/frontend/docker-entrypoint.sh` (`VEDO_SKIP_AUTH` must stay `false` in production; token honored only when `VEDO_SKIP_AUTH=true`).
  - Verify `config.js` is generated with the token and that a real browser session without `vedo_session` injection loads `/api/v1/dashboard` without `401` (or with the contract status once Task 3 lands).
  - Logging: entrypoint emits `INFO [entrypoint] dev JWT loaded from VEDO_DEV_JWT_TOKEN` without printing the token value; never log the token or Authorization header in compose, gateway, or tests. Gateway auth failures log at `WARN` with request id only.
  - Specs: `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category A authentication); `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`.
  - Files: `deploy/docker-compose.test.yml`, `config/.env.test`, `apps/services/frontend/docker-entrypoint.sh`, test startup script / `Makefile` helper, `apps/services/frontend/src/auth/session.ts` (only if fallback token handling needs correction), related tests.
  - Depends on: none.

- [ ] **Task 2: Repair the `/metrics` collision and the `/help` dead route**
  - **KI-011**: `apps/services/frontend/nginx.conf` serves `location = /metrics` as Prometheus `text/plain`, shadowing the Vue `/metrics` route. Move the Prometheus exposition to a dedicated scrape path (e.g. `/metrics/prometheus` or `/internal/metrics`), keep `location = /metrics` out of nginx so the SPA fallback serves `index.html`, and update `deploy/observability/prometheus/prometheus.yml` plus any Grafana/CI references. Preserve the Prometheus scrape content and headers on the new path.
  - **KI-014**: `AppShell.vue` sidebar/topbar «Справка» pushes `/help` with no route. Add a `/help` route with a real help view (link to Antora developer/user docs entry or a localized in-app help page with sections matching current navigation) OR, if no content exists yet, point the entries to an existing documented destination (e.g. the user guide URL) and replace the dead path. Do not leave a route that renders 404.
  - Logging: nginx access log keeps the JSON format; no new runtime logging in the help view. Prometheus config change is verified by curl status/content-type.
  - Specs: `ADR-DES.INFRA.otel-observability-strategy` → `specs/adr/ADR-DES.INFRA.otel-observability-strategy.md` (metrics endpoint); `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category B navigation); `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`.
  - Files: `apps/services/frontend/nginx.conf`, `deploy/observability/prometheus/prometheus.yml`, `apps/services/frontend/src/router/index.ts`, `src/layouts/AppShell.vue`, `src/components/layout/AppTopbar.vue`, `src/locales/ru.json`, new help view (if in-app), related tests.
  - Depends on: Task 1.

### Phase 1: Gateway and Service API Parity

- [ ] **Task 3: Implement dashboard, inbox, and command-palette search endpoints**
  - **KI-008**: `GET /api/v1/dashboard`, `GET /api/v1/inbox` (list/filter), `GET /api/v1/inbox/counters`, `POST /api/v1/inbox/{id}/read`, `POST /api/v1/inbox/{id}/done`, and command-palette search currently answer `404 GATEWAY-NOT-FOUND` or `401`.
  - Read the frontend clients `apps/services/frontend/src/api/dashboard.ts`, `api/inbox.ts`, `api/search.ts` and derive exact request/response shapes before implementing. Add gateway routes that authenticate the session, aggregate from existing services (projects/ontology list from auth/ontology services, MR/commits/comments from versioning/commenting services, or documented zero values where a service has no data yet), and return the contract envelope `{success, data, error, metadata}` consistent with the other REST endpoints.
  - For search: implement the endpoint the palette calls (`/api/v1/search` or the exact URL read from `api/search.ts`), scoped to projects/groups the caller can see; never leak cross-tenant names.
  - Wire retry semantics: a failed load must surface an explicit error and Retry must re-trigger the request (not a silent no-op). If an aggregate sub-source is unavailable, return partial data with a per-widget error marker instead of failing the whole dashboard, where the contract allows it.
  - Logging: gateway handlers log request start/finish with route, status, duration and request id at `INFO`; upstream failures at `ERROR` with service name and error kind (no user names, ontology names, or descriptions); never log Authorization headers or search query text.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `REQ-FR-ui.experience.command-palette` → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`.
  - Files: `apps/services/api-gateway/` (routes, handlers, aggregation client, tests), `apps/services/frontend/src/api/dashboard.ts`, `api/inbox.ts`, `api/search.ts` (only if shape differs), `src/layouts/AppShell.vue`, `src/pages/DashboardPage.vue`, `src/pages/InboxPage.vue`, `src/components/dashboard/*`, related tests.
  - Depends on: Task 1.

- [ ] **Task 4: Restore project resolution for slug and ontology identifiers**
  - **KI-009**: list projects returns `id=44444444-…` / `slug=demo-project`, but `GET /api/v1/projects/{slug}` answers `404`, `GET /api/v1/projects/{ontology_id}` answers `404`/`400 repository/branches`, and project rows navigate to `/project/demo-project/workspace`, which renders `Project not found`.
  - Establish one canonical resolution rule in the gateway: accept the project UUID in `/projects/{pid}`; add a resolver (or slug-to-id lookup) so a slug resolves to the project id, or have the frontend client always resolve slug → UUID before calling project-scoped endpoints. Choose one owner and remove the duplicate path. Ensure `repository/branches` and `repository/commits` receive the UUID (not `ontology_id`) and return real data/empty lists instead of 404/400 for valid projects.
  - Preserve visibility/auth checks: resolving by slug must not bypass project visibility or membership checks; a caller without access gets `404` for private projects and `403` where the contract requires it.
  - Frontend: `ProjectsPage` row navigation uses the canonical identifier; `useVersionContext`/Workspace/Overview load project metadata for that identifier and show explicit error/empty state otherwise.
  - Logging: resolution handler logs `DEBUG` resolve attempt with input kind (`uuid|slug`) and outcome (`found|not_found`), never the raw slug if it may contain private names at `INFO`; errors at `WARN` with request id.
  - Specs: `ADR-DES.API.organization-rest-endpoints` → `specs/adr/ADR-DES.API.organization-rest-endpoints.md`; `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.ontology-overview` → `specs/fun-req/REQ-FR-ui.experience.ontology-overview.yaml`.
  - Files: `apps/services/api-gateway/` project routes/resolver, auth/ontology service client, `apps/services/frontend/src/pages/ProjectsPage.vue`, `src/components/projects/*`, `src/composables/useVersionContext.ts`, `src/router/index.ts`, `src/pages/OntologyWorkspace.vue`, `src/pages/OntologyOverviewPage.vue`, related tests.
  - Depends on: Task 1.

- [ ] **Task 5: Serve published ontologies anonymously for public view**
  - **KI-010**: `GET /api/v1/ontologies/{id}` returns `401`, but the public read-only view (`/public/:id`) must load a published snapshot without authentication.
  - Route public snapshot reads to `public-browse-api` (per `ADR-DES.INFRA.ontology-publishing` / `publishing-extension`) and exempt the public read path from gateway auth (or use the public gateway prefix documented by the ADR). Keep authenticated ontology reads on the existing protected route. A non-published or nonexistent id must return `404` (not `401`/leak), and the snapshot must never expose draft/branch data or secrets.
  - Update `usePublicOntology.ts`/`PublicOntologyPage.vue` to use the public endpoint and render the read-only banner; Retry re-issues the public request.
  - Logging: gateway logs public read at `INFO` with route, status, request id (no ontology content); `public-browse-api` logs missing snapshot at `WARN` with id key only; never log snapshot payload.
  - Specs: `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`; `ADR-DES.UI.public-landing-architecture` → `specs/adr/ADR-DES.UI.public-landing-architecture.md`; `REQ-FR-ui.experience.public-landing` → `specs/fun-req/REQ-FR-ui.experience.public-landing.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category F).
  - Files: `apps/services/api-gateway/` auth exemptions and public routes, `apps/services/public-browse-api/`, `apps/services/frontend/src/composables/usePublicOntology.ts`, `src/pages/PublicOntologyPage.vue`, related tests (including an anonymous-request test that proves the bypass is closed only for published snapshots).
  - Depends on: Task 4.

- [ ] **Task 6: Replace versioning/MR/validation/comments stubs with real wiring and explicit errors**
  - **KI-012**: `repository/commits` returns `503`, `repository/branches` `400`, `/api/v1/versioning/tags` `404`, `projects/{id}/merge_requests` `501`, `ontologies/{id}/validate` `415`, `ontologies/default/comments` `503`; action buttons give no visible feedback; `/comments` without project context calls a default id.
  - For each endpoint read the handler source and the consuming client (`versioning.ts`, `merge-requests.ts`, `validation.ts`, `comments.ts`) first, then either proxy to the real service route (versioning-service project-scoped routes, commenting-service, validation capability) or return the documented planned-status response (`501` + `x-vedo-status: planned`) consistently, with a response body that the UI can present. Remove the accidental `400/415/503` failures for valid requests; `ontologies/default/comments` must not be called without a project context — disable the action with an explanation when no project is selected.
  - Frontend: every action (Validation run/compare, MR filters, commit/branch load, comment submit, Retry) maps failures to an explicit inline error/toast via the shared error-presentation composable; no silent no-op. Loading/empty/error states remain distinguishable.
  - Logging: gateway logs proxied route and upstream status at `INFO`, upstream failures at `ERROR` with error kind; frontend emits `logUiEvent("review.action_failed", {action, errorKind}, "warn")` and similar without comment bodies, query text, or emails.
  - Specs: `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml` (AC-1–AC-6); `REQ-FR-ui.experience.merge-request-detail` → `specs/fun-req/REQ-FR-ui.experience.merge-request-detail.yaml` (AC-1–AC-6); `REQ-FR-ui.experience.merge-request-checks` → `specs/fun-req/REQ-FR-ui.experience.merge-request-checks.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `ADR-DES.UI.error-feedback-strategy` → `specs/adr/ADR-DES.UI.error-feedback-strategy.md`.
  - Files: `apps/services/api-gateway/` versioning/MR/validation/comments routes, `apps/services/frontend/src/api/versioning.ts`, `merge-requests.ts`, `validation.ts`, `comments.ts`, `src/pages/VersioningPage.vue`, `src/pages/MergeRequestsPage.vue`, `src/pages/ValidationPage.vue`, `src/pages/CommentsPage.vue`, `src/components/organisms/*` touched, related tests.
  - Depends on: Task 4.

### Phase 2: Frontend Controls and Coverage

- [ ] **Task 7: Make the dead and contract-violating controls functional**
  - **KI-013**:
    - topbar user menu (`header-avatar-menu`) must open a menu (profile/session info, theme entry if applicable, sign-out) instead of doing nothing;
    - topbar «Создать» must open the popup menu `New project` / `New group` per `design/gui-tree.yaml` (not navigate directly to `/dashboard/projects`), with both entries navigating to the existing create routes;
    - Dashboard «Задать статус» must either open a status dialog/action backed by an endpoint or be removed/hidden if the capability is not in the contract — no no-op button;
    - Projects «Project actions» (`MoreVertical`) must open an accessible menu (open/copy path/… according to the contract) with keyboard support and Escape/focus return;
    - Workspace «Опубликовать» must open the publish flow/dialog or navigate to the documented publish route; if publishing is a planned capability (see KI-001), show a disabled control with a visible explanation instead of a silent no-op;
    - Retry buttons must trigger the request and show loading/error feedback.
  - Follow `design/component-states.md` and `design/gui-tree.yaml`; update the design contract first if a new menu is introduced (manifest/gui-tree regeneration as needed).
  - Logging: `logUiEvent("shell.user_menu.open"/"close", {}, "debug")`, `logUiEvent("shell.create_menu.open", {}, "debug")`, `logUiEvent("projects.row_menu.open", {}, "debug")`, `logUiEvent("workspace.publish.open", {available}, "debug")`; no user names/emails in payloads.
  - Specs: `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `ADR-DES.UI.navigation-state-strategy` → `specs/adr/ADR-DES.UI.navigation-state-strategy.md`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (keyboard/focus); `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`.
  - Files: `apps/services/frontend/src/components/layout/AppTopbar.vue`, `src/layouts/AppShell.vue`, `src/components/projects/ProjectRow.vue`, `src/pages/DashboardPage.vue`, `src/pages/ProjectsPage.vue`, `src/pages/OntologyWorkspace.vue`, `src/components/ui-kit/` menu primitives (reuse existing), `design/gui-tree.yaml` / `design/manifest.json` if contract changes, related tests.
  - Depends on: Tasks 3, 4.

- [ ] **Task 8: Explain OAuth provider availability on the login page**
  - **KI-020**: four of five OAuth providers are `disabled` without explanation; only corporate SSO is active.
  - Add visible, localized explanation next to the disabled buttons (e.g. a short note «Внешние провайдеры пока недоступны; используйте корпоративный SSO» with the disabled state remaining native `disabled` and a tooltip/`aria-describedby` carrying the reason). Do not enable providers that are not configured in `AUTH_BOUNDARY`. Ensure contrast, focus order, and no layout shift at 320px.
  - Logging: no new logging for pure presentation; if selection of an unavailable provider is somehow reachable, `logUiEvent("auth.provider.unavailable", {provider}, "debug")`.
  - Specs: `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml` (category A); `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`.
  - Files: `apps/services/frontend/src/pages/LoginPage.vue`, `src/locales/ru.json`, related tests.
  - Depends on: Task 1.

- [ ] **Task 9: Add regression coverage and refresh E2E/visual gates**
  - Add focused gateway tests (table-driven, real HTTP routes per existing `auth_integration_test.go` / `versioning_routes_test.go` pattern) for dashboard/inbox/counters/search, project resolution (uuid + slug + unauthorized), public anonymous read, and each fixed review endpoint status. Read the handler source before deriving assertions.
  - Add/update frontend Vitest specs with BDD names (`'should <expected> when <condition>'`): user/create/project menus, Retry feedback, `/metrics` and `/help` routes, OAuth disabled explanation, public read-only banner, review action error presentation. BDD naming: `should <expected> when <condition>`. Anti-patterns: see `.ai-factory/rules/test-quality.md`.
  - Update Playwright `tests/e2e/specs/design/*` and `tests/e2e/specs/gui/smoke/*`/`flows/*`: remove mocks for the fixed endpoints where the real-auth test stack now serves them (keep mocks only for intentional fixture isolation), add checks for `/metrics` SPA route, `/help`, menus, and refresh dark/light visual baselines after review.
  - Logging: tests spy on `logUiEvent` where UI events are asserted and must not log secrets/fixture tokens; Playwright fails on unhandled `pageerror` and unexpected `console.error`.
  - Specs: `REQ-NFR-ui.usability.accessibility` → `specs/nonfun-req/REQ-NFR-ui.usability.accessibility.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-FR-ui.experience.semantic-diff-review` → `specs/fun-req/REQ-FR-ui.experience.semantic-diff-review.yaml`.
  - Files: `apps/services/api-gateway/*_test.go`, `apps/services/frontend/src/__tests__/*.spec.ts`, `tests/e2e/specs/design/*`, `tests/e2e/specs/gui/smoke/*`, `tests/e2e/specs/gui/flows/*`, `tests/e2e/specs/design/__screenshots__/*`.
  - Depends on: Tasks 1-8.

### Phase 3: Registry Close-out and Final Gate

- [ ] **Task 10: Close the known-issues registry and run the final gates**
  - Update `specs/known-issues.md`: for each of `KI-008…KI-015`, `KI-020`, set status `fixed` (with the regression test path) or `known limitation` (with rationale and remaining owner) — never leave `open` after the plan; update the registry table statuses/owners in the same change. Keep `KI-001…KI-007` untouched unless a task above resolves one (then annotate with the fix reference and keep the registry rule that an architectural gap links to an ADR candidate).
  - Update `specs/traceability.yaml`: add `vdo:TestSuite` entries for every new/renamed test file and `vdo:validates` triples for every `// Validates: REQ-...` annotation; remove stale triples for deleted/renamed tests. If `specs/` changed, rebuild the corpus: `python3 scripts/ci/build_manifest.py`, `python3 scripts/ci/build_index.py`, then `bash tools/scripts/specs-validate.sh --fast`.
  - Docs checkpoint: update `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` or `configuration.adoc` with how the test stack provides `VEDO_DEV_JWT_TOKEN`, the new Prometheus scrape path, and the public read endpoint if they are developer-facing; do not add work logs to docs.
  - Run the complete gate: `cd apps/services/api-gateway && go test ./...`; `cd apps/services/public-browse-api && cargo test`; `cd apps/services/frontend && pnpm typecheck && pnpm lint:ci && pnpm test && pnpm build && pnpm design:validate`; `bash tools/scripts/specs-validate.sh --fast`; Playwright design gate (dark/light) and GUI smoke/flows against the rebuilt test stack.
  - Logging: no runtime logging; CI/validator output is the evidence, recorded in the commit message.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-FR-ui.experience.gui-implementation` → `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`; `REQ-NFR-ui.usability.error-feedback` → `specs/nonfun-req/REQ-NFR-ui.usability.error-feedback.yaml`; `REQ-NFR-ui.usability.wcag-mvp-scenarios` → `specs/nonfun-req/REQ-NFR-ui.usability.wcag-mvp-scenarios.yaml`; `REQ-FR-ui.experience.notification-inbox` → `specs/fun-req/REQ-FR-ui.experience.notification-inbox.yaml`; `REQ-FR-ui.experience.public-landing` → `specs/fun-req/REQ-FR-ui.experience.public-landing.yaml`.
  - Files: `specs/known-issues.md`, `specs/traceability.yaml`, `specs/manifest.json`, `specs/index/*`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` / `configuration.adoc`, related unit/e2e tests.
  - Depends on: Tasks 1-9.

**Phase 3 DoD:** Every audited KI entry has a closed status and a regression test or documented limitation; all gateway/frontend/spec/design/Playwright gates are green on the real-auth test stack, and the `/metrics` and `/help` routes resolve to the intended UI. Verifies `KI-008…KI-015` and `KI-020`, `REQ-FR-ui.experience.gui-implementation`, `REQ-NFR-ui.usability.error-feedback`, and `REQ-NFR-ui.usability.wcag-mvp-scenarios` categories A–D/F.

## Task Dependency Summary

```text
Task 1 -> Task 2
Task 1 -> Tasks 3, 4, 8
Task 4 -> Task 5, 6
Tasks 3,4 -> Task 7
Tasks 1-8 -> Task 9
Tasks 1-9 -> Task 10
```
