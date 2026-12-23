# Implementation Plan: Complete Remaining US — Query/MCP, ABox Operations, Social Hub, Agent Capabilities

Branch: `feature/implement-remaining-us` (target branch; not created because the current worktree has uncommitted changes)
Created: 2026-12-23

## Settings

- Testing: yes
- Logging: verbose (DEBUG by default; `LOG_LEVEL` override; structured JSON with `trace_id`/`request_id`)
- Docs: yes (mandatory documentation checkpoint at completion)

## Roadmap Linkage

Milestone: "M6 MCP Server & API Contract; M8 Query Experience 1.0; M11 Publishing, Import/Export & Public Browse 1.0; M15 Scale, Ecosystem & Marketplace; M16 Agent Capabilities, Formal Rules & Autonomous Draft Pilot"
Rationale: the remaining US map directly to M6 (MCP), M8 (query UX/ABox), M11 (DOI/release metadata/landing), M15 (Social Hub), and M16 (agent autonomy/sandbox/gate).

## Research Context

Source: `.ai-factory/RESEARCH.md` (Active Summary)

Goal:
- Complete the remaining user-facing US and E2E coverage for Query/MCP, ABox operations, Social Hub, publishing/landing, and agent capabilities.

Constraints and decisions:
- Write-path invariant: no direct ontology writes; changes go through branch → commit → Merge Request → review → merge.
- External agent gets read-only model fragments scoped by capability (`read`, `propose:abox`, `propose:tbox`, `mr:create`); never `write:direct`, `merge:self`, `publish:public`.
- Agent autonomy is limited: create/fill only in its own sandbox; `deterministic-gate` performs structural merge in the sandbox; human acceptance/publication required outside.
- MCP is a thin read/query/proposal surface with shared RBAC and audit; no LLM client inside the MCP server.
- Publishing/social metadata must not bypass existing publication and visibility gates.
- DOI belongs to `PublishedSnapshot` (`apps/shared/proto/publisher/v1/publisher.proto`); do not duplicate release/DOI storage in the social service.
- Existing E2E suite already covers 4 query US (`construct`, `execute`, `export`, `unified-response`) at a basic level; remaining work must complete their missing UI/API pieces.

Code baseline (verified):
- `apps/services/api-gateway/routes.go` registers `GET /projects/:id/releases` and `GET/POST /projects/:id/merge_requests` as `501 planned` stubs; `planned_stubs_test.go` asserts the 501 behavior.
- `apps/services/publisher-service` currently serves legacy `/api/v1/ontologies/:ontology_id/publish|snapshots`; project-scoped releases are not implemented.
- `apps/services/frontend/src/api/releases.ts` already calls `GET/POST /projects/{id}/releases`, `GET /releases/{id}`, and `diff`; `apps/services/frontend/src/api/deployments.ts` still returns mock data.
- `apps/services/ontology-service/src/individuals.rs` already supports `q`/`class_id` on list and cascade delete, but writes directly to Neo4j (no `?ref=` commit path).
- `apps/services/frontend/src/pages/SPARQLPage.vue` hardcodes `ProductOntology`/`main`; `SPARQLQueryEditor.vue` exposes a format selector that `onExportQuery` ignores (always CSV).
- `design` scripts (`tokens:generate`, `manifest:generate`, `design:validate`) are defined in `apps/services/frontend/package.json`, not the root package.
- `apps/services/api-gateway/auth/auth.go` defaults `POST`/`PUT`/`PATCH` to Editor (weight 1) and `DELETE` to Maintainer (weight 2), so social Viewer actions and agent tokens need explicit route/capability handling.
- `deploy/keycloak/vedo-core-realm.json` has human roles plus a generic `service` role; machine capability scopes are not defined.

## Commit Plan

- **Commit 1** (after tasks 1-4): "docs(design): add contracts and migrations for remaining US surfaces"
- **Commit 2** (after tasks 5-9): "feat(query): add introspection, saved queries, visual SPARQL builder, MCP server, and MCP audit"
- **Commit 3** (after tasks 10-14): "feat(abox): add branch-scoped writes, search, bulk operations, XLSX export, and linked-individual navigation"
- **Commit 4** (after tasks 15-19): "feat(social): add project releases, landing flow, social hub, DOI, sponsorship, commissions, and deploy-on-push"
- **Commit 5** (after tasks 20-22): "feat(agent): add capability scopes, sandbox, deterministic gate, and autonomy boundaries"
- **Commit 6** (after tasks 23-25): "test(e2e): add API, GUI, and security coverage for remaining US"
- **Commit 7** (after tasks 26-28): "chore(release): update traceability, docs, and rollout gates"
- **Commit 8** (after tasks 29-34): "fix: close remaining acceptance criteria gaps"

## Tasks

### Phase 1: Contracts and shared foundations

- [x] **Task 1: Update design contract for the new UI surfaces**
  - Update `design/tokens.json` only if new tokens are required, then run `pnpm --dir apps/services/frontend tokens:generate`.
  - Update `design/manifest.json` for new components: visual SPARQL builder, saved-query library, unified result view, ABox bulk toolbar, individual export dialog, reference-link navigation, star button, issue list/form, author profile, DOI/release citation card, sponsorship/commissions panels, landing/demo views, agent sandbox/policy views; run `pnpm --dir apps/services/frontend manifest:generate`.
  - Update `design/gui-tree.yaml` for new routes/pages and align the existing `QueryPage`/`SPARQLPage` naming with `apps/services/frontend/src/router/index.ts`; run `pnpm --dir apps/services/frontend design:validate`.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `US-browse.search.construct-sparql-query` → `specs/user-stories/US-browse.search.construct-sparql-query.feature`; `US-social.profiles.view-author-profile` → `specs/user-stories/US-social.profiles.view-author-profile.feature`; `US-agent.sandbox.create-draft` → `specs/user-stories/US-agent.sandbox.create-draft.feature`; `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`.
  - Logging: `pnpm design:validate` output; log validation errors at ERROR; no runtime logs.
  - Acceptance: `pnpm --dir apps/services/frontend design:validate` passes; manifest contains all new components/routes; `gui-tree.yaml` page names match router names.

- [x] **Task 2: Define the REST/OpenAPI contract for remaining endpoints**
  - Extend `apps/services/api-gateway/docs/openapi.json` and route registration in `apps/services/api-gateway/routes.go` for:
    - query: `GET /api/v1/projects/{pid}/introspection`, saved-query CRUD, query export jobs;
    - ABox: individual search query param + bulk edit/delete + XLSX export + linked-individual reads;
    - publishing: project-scoped releases (`GET/POST /projects/{pid}/releases`, `GET .../{release_id}`, `GET .../diff`);
    - social: stars, issues, profiles, DOI registration/citation, sponsorships, commissions, deployments;
    - agent: sandbox, proposal/MR, deterministic gate, autonomy policy, audit.
  - Use project-scoped routes; keep `501 Not Implemented` + `x-vedo-status: planned` only for not-yet-wired routes during the phase; remove stubs in the task that implements them and update `apps/services/api-gateway/planned_stubs_test.go`.
  - Specs: `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `REQ-FR-api.contract.query-export-api` → `specs/fun-req/REQ-FR-api.contract.query-export-api.yaml`; `US-query.introspection.load-schema` → `specs/user-stories/US-query.introspection.load-schema.feature`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`.
  - Logging: DEBUG route registration with path/status; INFO planned-stub registration and retirement; ERROR on route conflict.
  - Acceptance: OpenAPI validates and contains every new in-scope route; every planned stub removed in a later task also removes its 501 test expectation; legacy `/ontologies/*` OpenAPI gaps are tracked separately, not silently included in this acceptance.

- [x] **Task 3: Update proto and Keycloak contracts for capability scopes and releases**
  - Update `apps/shared/proto/auth/v1/org.proto` (or the auth proto) with machine principal/capability scope fields/RPCs needed for `read`, `propose:abox`, `propose:tbox`, `mr:create` and explicit denial of `write:direct`, `merge:self`, `publish:public`.
  - Update `apps/shared/proto/publisher/v1/publisher.proto` for project-scoped release RPCs and DOI/visibility metadata; update generated Go/Rust stubs via `make proto-lint proto-generate`.
  - Update `deploy/keycloak/vedo-core-realm.json` with service-account/client scopes or document the machine-token issuance path; update `apps/services/api-gateway/auth/auth.go` claims to parse capability scopes without losing human role semantics.
  - Specs: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `US-agent.gate.run-deterministic-gate` → `specs/user-stories/US-agent.gate.run-deterministic-gate.feature`; `US-social.doi.register-doi` → `specs/user-stories/US-social.doi.register-doi.feature`.
  - Logging: DEBUG proto regeneration and claim parsing; INFO capability scope grant/deny config; ERROR proto/client mismatch; never log raw tokens.
  - Acceptance: `make proto-lint` and `make proto-generate` pass; gateway builds with new claims; generated stubs exist in Go/Rust; Keycloak config validates.

- [x] **Task 4: Add migrations and configuration for new persistence/services**
  - Add migrations in the owning service directories:
    - saved queries + `query_exports` in existing PostgreSQL (per `ADR-DES.DATA.query-export-strategy`);
    - `mcp_audit_logs` / `mcp_audit_access_log` in Support DB;
    - machine capability scopes/service accounts in `apps/services/auth-service/migrations/`;
    - sandbox/proposal/MR metadata in `apps/services/versioning-service/migrations/`;
    - social metadata (`stars`, `issues`, `profiles`, `sponsorships`, `commissions`) in `apps/services/social-service/migrations/001_initial_schema.sql`; DOI/release metadata stays in publisher/release storage.
  - Add/update `deploy/docker-compose.yml`, `deploy/docker-compose.test.yml`, `config/.env.dev`, `config/.env.test`, `config/.env.staging` for new service URLs/ports/flags, healthchecks, `depends_on`, and publish-browse-ui exposure for E2E.
  - Specs: `ADR-DES.DATA.query-export-strategy` → `specs/adr/ADR-DES.DATA.query-export-strategy.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`.
  - Logging: INFO migration start/complete with version; ERROR migration failure with db/version; never log secrets.
  - Acceptance: migrations apply on a clean DB; compose test config starts all new services and healthchecks pass.

### Phase 2: Query experience, MCP, and audit (M6/M8)

- [x] **Task 5: Implement ontology introspection and scope-limited model API**
  - Add `GET /api/v1/projects/{pid}/introspection` backed by ontology-service and gRPC; return classes, properties, datatypes, labels, relationship types, and branch/commit binding.
  - Enforce capability scope `read`; reject foreign projects/drafts and whole-ontology export; write an audit event for every fragment retrieval.
  - Add cache headers (5 minutes for full TBox schema) per `REQ-FR-ui.experience.sparql-gui-search`.
  - Specs: `US-query.introspection.load-schema` → `specs/user-stories/US-query.introspection.load-schema.feature`; `US-query.mcp.query-graph` → `specs/user-stories/US-query.mcp.query-graph.feature`; `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`; `ADR-DES.INTEGRATION.agent-model-access` → `specs/adr/ADR-DES.INTEGRATION.agent-model-access.md`.
  - Logging: DEBUG request scope/project/branch; INFO audit event id; WARN denied scope; ERROR upstream failure.
  - Acceptance: unit/integration tests cover allowed fragment, foreign project denial, whole-ontology denial, and audit record.

- [x] **Task 6: Implement saved SPARQL query library and query export API**
  - Define and migrate `saved_queries` (id, user_id, project_id, name, dialect, query_text, visibility, tags, created_at, updated_at) and `query_exports` per ADR; implement project/user-scoped saved-query CRUD.
  - Implement query-export jobs per `ADR-DES.DATA.query-export-strategy`: `POST /api/v1/user/queries/export`, `GET /api/v1/user/queries/export/{job_id}`, `GET .../download`; ZIP structure per `REQ-FR-data.model.query-export-format` and content rules in `REQ-FR-data.model.query-export-content`.
  - Enforce ownership by `user_id` from JWT; rate limit export jobs; implement retention/cleanup hooks described in ADR.
  - Specs: `US-browse.search.save-sparql-query` → `specs/user-stories/US-browse.search.save-sparql-query.feature`; `UC-browse.search.save-sparql-query` → `specs/use-cases/UC-browse.search.save-sparql-query.puml`; `REQ-FR-api.contract.query-export-api` → `specs/fun-req/REQ-FR-api.contract.query-export-api.yaml`; `REQ-FR-data.model.query-export-format` → `specs/fun-req/REQ-FR-data.model.query-export-format.yaml`; `REQ-FR-data.model.query-export-content` → `specs/fun-req/REQ-FR-data.model.query-export-content.yaml`; `ADR-DES.DATA.query-export-strategy` → `specs/adr/ADR-DES.DATA.query-export-strategy.md`.
  - Logging: INFO job created/completed with job_id/user_id; DEBUG save/load query; WARN rate limit; ERROR export failure.
  - Acceptance: saved queries survive reload; export ZIP contains manifest, `.sparql`/`.cypher`, and checksums; cross-user access denied; cleanup respects 7/30-day retention.

- [x] **Task 7: Complete visual SPARQL builder, unified results, and result export**
  - Add drag-n-drop visual builder for classes/properties/filters from introspection; keep raw SPARQL editor synchronized with generated query.
  - Replace hardcoded `ProductOntology`/`main` context in `SPARQLPage.vue` with route project/branch state; wire saved-query load/save actions.
  - Extend `SPARQLQueryEditor.vue`/`api/sparql.ts`: pass selected format to parent, implement table + graph view, JSON/Turtle export alongside CSV, error/empty/loading states; keep existing E2E CSV expectation (`sparql-results.csv`) working.
  - Reuse existing `POST /api/v1/sparql` DoS guard; no direct execution bypass.
  - Specs: `US-browse.search.construct-sparql-query` → `specs/user-stories/US-browse.search.construct-sparql-query.feature`; `US-browse.search.execute-sparql-query` → `specs/user-stories/US-browse.search.execute-sparql-query.feature`; `US-browse.search.export-sparql-results` → `specs/user-stories/US-browse.search.export-sparql-results.feature`; `US-query.results.unified-response` → `specs/user-stories/US-query.results.unified-response.feature`; `REQ-FR-ui.experience.sparql-gui-search` → `specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`; `ADR-DES.API.sparql-dos-protection` → `specs/adr/ADR-DES.API.sparql-dos-protection.md`.
  - Logging: DEBUG builder step add/remove; INFO query execution/export format; ERROR SPARQL/export failure; never log full user query at INFO.
  - Acceptance: builder emits valid SPARQL; mutation query rejected; table/graph toggle works; CSV/JSON/Turtle downloads match result set; existing `tests/e2e/specs/gui/flows/sparql-builder.spec.ts` remains green.

- [x] **Task 8: Implement MCP server with read-only query tools and shared auth**
  - Add `apps/services/mcp-server/` (Go) per ADR: JSON-RPC MCP transport, thin proxy using existing gRPC clients (`apps/shared/proto/*`) to ontology/versioning/auth/ai-orchestration services; no embedded LLM client.
  - Implement read tools: `list_groups`, `list_projects`, `get_project`, `list_classes`, `get_class`, `list_properties`, `get_property`, `search_ontology`, `find_class`, `find_property`, `get_neighborhood`, `get_fragment`, `list_individuals`, `get_individual`, `get_commit_history`, `get_semantic_diff`, `introspect_ontology`, `check_proposal`, `validate_rule`; reuse existing ontology-service class autocomplete/neighborhood and individual `q` endpoints where possible.
  - Implement `run_sparql_readonly` with mandatory `LIMIT`, timeout, read-only enforcement, and branch/commit binding; enforce capability scopes; reject mutating/unknown tools.
  - Specs: `US-query.mcp.query-graph` → `specs/user-stories/US-query.mcp.query-graph.feature`; `US-agent.read-model.retrieve-model` → `specs/user-stories/US-agent.read-model.retrieve-model.feature`; `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`; `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`.
  - Logging: DEBUG tool call/tool result metadata; INFO audit event; WARN scope denial; ERROR upstream/transport failure; mask sensitive data.
  - Acceptance: MCP tool list works over transport; read-only SPARQL rejects mutations; audit event created; no LLM calls inside MCP; capability-denied calls return structured errors.

- [x] **Task 9: Implement MCP audit persistence, middleware, and audit API**
  - Add `mcp_audit_logs` and `mcp_audit_access_log` migrations in Support DB with indexes/retention per ADR; implement MCP audit middleware in API Gateway (or shared package used by both gateway and MCP transport) capturing tool_name, user_id, parameters, request preview, truncated response, S3 link, trace_id, status.
  - Implement tenant-admin audit endpoints from `REQ-FR-integration.boundary.audit-api`: `GET /api/v1/audit/mcp`, `GET /api/v1/audit/mcp/{id}`, `POST /api/v1/audit/mcp/export`; add trace/metrics (`mcp_audit_calls_total`, `mcp_audit_errors_total`).
  - Specs: `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `REQ-FR-integration.boundary.audit-api` → `specs/fun-req/REQ-FR-integration.boundary.audit-api.yaml`; `REQ-FR-integration.boundary.audit-log-content` → `specs/fun-req/REQ-FR-integration.boundary.audit-log-content.yaml`; `REQ-FR-agent.model.retrieve` → `specs/fun-req/REQ-FR-agent.model.retrieve.yaml`.
  - Logging: INFO audit write success; WARN missing tenant/admin; ERROR audit storage failure; never log secrets or full sensitive payloads.
  - Acceptance: every MCP call creates an audit row with required fields; audit API filters by date/user/tool/status; access to audit logs is audited; admin-only BFLA covered.

### Phase 3: ABox write path and operations

- [x] **Task 10: Implement branch-scoped ABox mutation path (write-path invariant prerequisite)**
  - Refactor `apps/services/ontology-service/src/individuals.rs` (and other ontology write handlers needed by bulk operations) to work against branch snapshots with `?ref=` and create commits through `versioning-service`; ensure commit merge/apply updates Neo4j rather than only writing PostgreSQL deltas.
  - Define explicit branch/commit contract for ABox create/update/delete/bulk and return commit IDs in responses; migrate existing direct-write tests with an explicit note only if migration is staged.
  - Specs: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.PROCESS.merge-request-strategy` → `specs/adr/ADR-DES.PROCESS.merge-request-strategy.md`; `US-abox.individuals.bulk-edit` → `specs/user-stories/US-abox.individuals.bulk-edit.feature`; `US-abox.individuals.bulk-delete` → `specs/user-stories/US-abox.individuals.bulk-delete.feature`.
  - Logging: DEBUG branch/ref/commit path; INFO commit created with project/branch/user; WARN direct-write fallback if any; ERROR versioning apply failure.
  - Acceptance: ABox mutations produce commits; merge/apply materializes Neo4j state; no direct live-ontology mutation path; existing individual CRUD tests updated and green.

- [x] **Task 11: Wire individual search with autocomplete to existing backend**
  - Reuse existing `ListIndividualsParams.q`/`class_id` (`apps/services/ontology-service/src/individuals.rs:198`) and GraphQL `individuals(q:)`; pass `q`/`classId` from `OntologyWorkspace.vue` `LIST_INDIVIDUALS_QUERY`, replace static `.panel-input` with a real search input and autocomplete list, add empty/loading/error states.
  - Only add backend/gRPC fields if verification shows a missing route; do not duplicate existing search logic.
  - Specs: `US-abox.individuals.search` → `specs/user-stories/US-abox.individuals.search.feature`; `UC-abox.individuals.search-individuals` → `specs/use-cases/UC-abox.individuals.search-individuals.puml`.
  - Logging: DEBUG search term/class; INFO result count; ERROR search request failure; do not log individual property values.
  - Acceptance: search returns only selected-class matches; id and label both match; clearing restores list; API search and UI autocomplete tests pass.

- [x] **Task 12: Add bulk edit and bulk delete for individuals**
  - Depends on Task 10. Add bulk endpoints with idempotency and dependency checks; return structured conflict list when references exist; support cancel/no-op; reuse existing delete cascade semantics (`apps/services/ontology-service/src/individuals.rs:680`).
  - Add row checkboxes, selection toolbar, bulk edit dialog, bulk delete confirmation with dependency warning and cascade option; enforce branch/commit path from Task 10.
  - Specs: `US-abox.individuals.bulk-edit` → `specs/user-stories/US-abox.individuals.bulk-edit.feature`; `US-abox.individuals.bulk-delete` → `specs/user-stories/US-abox.individuals.bulk-delete.feature`; `UC-abox.individuals.manage-individuals-in-bulk` → `specs/use-cases/UC-abox.individuals.manage-individuals-in-bulk.puml`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`.
  - Logging: DEBUG selection/action; INFO bulk result count; WARN dependency conflict; ERROR request failure.
  - Acceptance: bulk edit changes only selected individuals; bulk delete blocks/warns on references; cancel leaves data unchanged; every mutation returns commit id.

- [x] **Task 13: Add XLSX export for selected individuals**
  - Implement export endpoint or frontend workbook generation for selected individuals with selectable columns (`label`, property values); include only selected individuals and columns per US; define XLSX content type and filename.
  - Add export dialog/button in ABox UI with column selection and disabled state when nothing selected.
  - Specs: `US-abox.individuals.export-xlsx` → `specs/user-stories/US-abox.individuals.export-xlsx.feature`; `UC-abox.individuals.export-individuals-to-xlsx` → `specs/use-cases/UC-abox.individuals.export-individuals-to-xlsx.puml`.
  - Logging: DEBUG selected ids/columns count; INFO export generated with row count; ERROR generation failure; do not log property values.
  - Acceptance: generated XLSX opens correctly; contains exactly selected individuals and selected columns; empty selection is rejected.

- [x] **Task 14: Add navigation to linked individuals**
  - Make reference property values in `OntologyWorkspace.vue` clickable using existing `referenceValues[].targetId` from `LIST_INDIVIDUALS_QUERY`/`GetIndividual`; clicking opens/loads the linked individual card and its properties/links; add keyboard-accessible link semantics.
  - Specs: `US-abox.individuals.navigate-link` → `specs/user-stories/US-abox.individuals.navigate-link.feature`; `UC-abox.individuals.navigate-linked-individuals` → `specs/use-cases/UC-abox.individuals.navigate-linked-individuals.puml`.
  - Logging: DEBUG targetId/propertyId navigation; INFO linked individual opened; ERROR load failure; do not log property values.
  - Acceptance: clicking a reference opens the linked individual; target card shows properties and links; missing target shows an explicit error.

### Phase 4: Publishing, landing, and Social Hub (M11/M15)

- [x] **Task 15: Implement project-scoped releases API**
  - Implement `publisher-service` project-scoped release routes and gateway proxy: `GET/POST /api/v1/projects/{pid}/releases`, `GET /projects/{pid}/releases/{release_id}`, `GET /projects/{pid}/releases/{release_id}/diff`; support visibility `public|private`, maintainer publish gate (weight 2), immutable release/commit reference, DOI metadata field, and unavailable/error states.
  - Remove `GET /projects/:id/releases` planned stub from `apps/services/api-gateway/routes.go`; update `apps/services/api-gateway/planned_stubs_test.go` accordingly; wire `apps/services/frontend/src/api/releases.ts` and `ReleasesPage.vue` to real endpoints.
  - Specs: `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`; `ADR-DES.INFRA.publishing-extension` → `specs/adr/ADR-DES.INFRA.publishing-extension.md`; `US-io.publish.snapshot` → `specs/user-stories/US-io.publish.snapshot.feature`; `US-social.doi.register-doi` → `specs/user-stories/US-social.doi.register-doi.feature`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`.
  - Logging: DEBUG release list/create; INFO release published with project/commit/tag/visibility; WARN denied publish; ERROR publisher/gateway failure; never log private payloads.
  - Acceptance: releases list/create/get/diff work through gateway; Maintainer+ gate; public/restricted visibility enforced; planned stub 501 test removed; `ReleasesPage` no longer shows unavailable for a working backend.

- [x] **Task 16: Wire and verify the public landing first-visit flow**
  - Use existing `apps/services/publish-browse-ui/src/pages/LandingPage.vue`, `DemoOntologyView.vue`, `src/data/demos.ts`, and `apps/services/publish-browse-ui/src/__tests__/LandingPage.spec.ts`; expose publish-browse-ui in the E2E compose profile and ensure its API points to the public demo data/release endpoints.
  - Add/verify full first-visit flow: above-the-fold primary/secondary CTA, Keycloak login/registration redirect, demo showcase of five public projects, public demo ontology viewer without auth, unavailable fallback message/CTA, role sections (business analyst first, scientist catalog, developer OpenAPI).
  - Specs: `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`; `UC-platform.landing.first-visit-and-signup` → `specs/use-cases/UC-platform.landing.first-visit-and-signup.puml`; `ADR-DES.UI.public-landing-architecture` → `specs/adr/ADR-DES.UI.public-landing-architecture.md`.
  - Logging: DEBUG landing render/navigation; INFO demo open/unavailable CTA; WARN missing demo data; ERROR public browse fetch failure; never log credentials.
  - Acceptance: landing page renders without auth; CTA routes to Keycloak; demo cards open public viewer without auth; unavailable state shows exact message and CTA; role sections and API docs link work.

- [x] **Task 17: Add social service data model and core APIs**
  - Do not duplicate release/DOI storage: DOI is attached to a publisher release (`PublishedSnapshot.doi`); social service owns stars (idempotent toggle), issues + templates, public author profiles, sponsorships, commissions/payouts. Add `apps/services/social-service/` (Go) with PostgreSQL migrations and gateway handlers.
  - Add gateway `RequiredRoleLevel` overrides so Viewer-authenticated users can star and create issues, while DOI/publication/commission payouts require owner/maintainer constraints; add audit/owner checks for all writes. Public profiles must be reachable without auth (place under exempt `/api/v1/public/` or add explicit exemption).
  - Specs: `US-social.stars.mark-ontology` → `specs/user-stories/US-social.stars.mark-ontology.feature`; `US-social.issues.create-issue` → `specs/user-stories/US-social.issues.create-issue.feature`; `US-social.profiles.view-author-profile` → `specs/user-stories/US-social.profiles.view-author-profile.feature`; `US-social.doi.register-doi` → `specs/user-stories/US-social.doi.register-doi.feature`; `US-social.sponsorship.sponsor-author` → `specs/user-stories/US-social.sponsorship.sponsor-author.feature`; `US-social.commissions.earn-commission` → `specs/user-stories/US-social.commissions.earn-commission.feature`; `ADR-DES.INFRA.publishing-extension` → `specs/adr/ADR-DES.INFRA.publishing-extension.md`.
  - Logging: DEBUG request/owner check; INFO star/issue/DOI/sponsorship/commission events; WARN duplicate/idempotent toggle; ERROR payment/DOI provider failure; mask payment data.
  - Acceptance: star toggle idempotent; issues validate title; profiles hide private fields; DOI only for published releases via publisher; commissions/payouts scoped to owner; Viewer can star/create issue; public profile accessible without auth.

- [x] **Task 18: Wire Social Hub and release citation UI**
  - Add `StarButton`, issue list/create pages with templates, public author profile page, DOI/release citation card (reads release DOI, copy citation), sponsorship dialog, commissions/payout page; add router entries and en/ru i18n keys; follow `design/gui-tree.yaml` contract from Task 1.
  - Add loading/error/empty states on every page; public profile route must not require auth; payment/DOI provider unavailability must show explicit state.
  - Specs: same US paths as Task 17; `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `ADR-DES.SECURITY.public-ontology-access` → `specs/adr/ADR-DES.SECURITY.public-ontology-access.md`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`.
  - Logging: DEBUG UI action; INFO success; ERROR API failure shown with retry; no payment secrets in logs.
  - Acceptance: star button updates count; issue appears in list; public profile works without auth; DOI copy shows confirmation; sponsorship/commission states render.

- [x] **Task 19: Implement automatic deploy-on-push and deployment status UX**
  - Depends on Task 15. Add deploy trigger on push to configured target branch in versioning/publisher flow; record deployment status, commit/tag, failure reason, and previous-version availability; implement real deployments endpoint(s) and gateway routes replacing the mock in `apps/services/frontend/src/api/deployments.ts`.
  - Wire `DeploymentsPage.vue` to real API; replace mock data; preserve loading/error/retry and show stopped filter; ensure deployment records reference project/release correctly.
  - Specs: `US-social.cicd.deploy-on-push` → `specs/user-stories/US-social.cicd.deploy-on-push.feature`; `UC-social.cicd.deploy-on-push` → `specs/use-cases/UC-social.cicd.deploy-on-push.puml`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`.
  - Logging: INFO deploy start/finish with project/branch/commit; WARN deploy failure; ERROR publisher failure; include trace_id.
  - Acceptance: push to target branch creates deployment; failure shows status/reason; previous published version remains reachable; DeploymentsPage shows real records and no mock data.

### Phase 5: Agent capabilities (M16)

- [x] **Task 20: Add capability scopes and boundary enforcement**
  - Depends on Task 3. Extend auth-service token/membership/service-account model with machine capability scopes (`read`, `propose:abox`, `propose:tbox`, `mr:create`; deny `write:direct`, `merge:self`, `publish:public`); implement scope grant/deny persistence and gRPC/REST checks.
  - Extend gateway `AuthClaims`/middleware to enforce capability scopes in addition to human role levels; add explicit route overrides in `apps/services/api-gateway/main.go` for agent proposal/sandbox endpoints; add audit events for denied operations.
  - Specs: `US-agent.autonomy.define-boundaries` → `specs/user-stories/US-agent.autonomy.define-boundaries.feature`; `REQ-FR-agent.assist.propose-changes` → `specs/fun-req/REQ-FR-agent.assist.propose-changes.yaml`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `REQ-NFR-security.security.llm-write-human-approval` → `specs/nonfun-req/REQ-NFR-security.security.llm-write-human-approval.yaml`.
  - Logging: DEBUG scope check; INFO capability grant/deny; WARN forbidden scope; ERROR auth store failure; never log raw tokens.
  - Acceptance: token with only allowed scopes cannot merge/publish/direct-write; denied requests return 403 and audit; Viewer-role human behavior is not regressed.

- [x] **Task 21: Implement sandbox, proposal flow, deterministic gate, and agent endpoints**
  - Depends on Tasks 10 and 20. Add sandbox project creation owned by agent/client, branch namespace `branches/{client}/*`, create-only mutation contract (classes, properties, individuals, annotations, parent/domain/range); expose list/detail/policy/audit endpoints required by Task 22.
  - Create branch → commit → Merge Request record; outside sandbox merge requires human; inside sandbox `deterministic-gate` system actor performs structural validation and merge with identity/policy version/base commit in audit; reject delete/move/rename/constraints/semantic reasoning outside scope.
  - Specs: `US-agent.authoring.propose-changes` → `specs/user-stories/US-agent.authoring.propose-changes.feature`; `US-agent.sandbox.create-draft` → `specs/user-stories/US-agent.sandbox.create-draft.feature`; `US-agent.gate.run-deterministic-gate` → `specs/user-stories/US-agent.gate.run-deterministic-gate.feature`; `REQ-FR-agent.sandbox.create-draft` → `specs/fun-req/REQ-FR-agent.sandbox.create-draft.yaml`; `ADR-DES.DATA.formal-rules-versioning` → `specs/adr/ADR-DES.DATA.formal-rules-versioning.md`; `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`.
  - Logging: DEBUG branch/commit creation; INFO gate decision with policy version/base commit; WARN rejected scope/merge; ERROR gate/versioning failure.
  - Acceptance: agent creates draft in sandbox without human; deterministic gate merges only valid structure; agent merge outside sandbox and publish rejected; audit contains gate identity/policy/base commit; sandbox list/detail/policy/audit APIs exist and tested.

- [x] **Task 22: Add agent policy and sandbox acceptance UI**
  - Depends on Task 21. Add sandbox list/detail, draft acceptance with semantic diff, autonomy boundary explanation, policy/status views, and audit/status views; human acceptance and publication gates visible; use endpoints from Task 21.
  - Specs: `US-agent.autonomy.define-boundaries` → `specs/user-stories/US-agent.autonomy.define-boundaries.feature`; `US-agent.sandbox.create-draft` → `specs/user-stories/US-agent.sandbox.create-draft.feature`; `UC-agent.autonomy.define-boundaries` → `specs/use-cases/UC-agent.autonomy.define-boundaries.puml`; `UC-agent.sandbox.create-draft` → `specs/use-cases/UC-agent.sandbox.create-draft.puml`.
  - Logging: DEBUG UI actions; INFO acceptance/publication attempt; WARN forbidden action; ERROR API failure.
  - Acceptance: human sees diff and explicitly accepts; acceptance records responsible user; agent cannot trigger merge outside sandbox from UI/API; policy and audit info visible.

### Phase 6: Tests and traceability

- [x] **Task 23: Add API/integration tests for all new endpoints**
  - Read each handler source first and derive status codes, response shapes, route patterns before writing assertions; replicate all handler-created relationships in direct DB seeding where used.
  - Cover query/introspection/saved-query/export/MCP/audit, ABox search/bulk/XLSX/navigate, releases/landing public data, social endpoints, deployment status, agent scope/sandbox/gate/audit.
  - Files: `tests/e2e/specs/api/rest/*.spec.ts`, `tests/e2e/specs/api/graphql/*.spec.ts`, Go tests beside handlers, `tests/integration/*`; MCP protocol/auth tests belong here, not in GUI E2E.
  - Specs: all US/REQ cited in tasks 5-22; `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` → `specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`.
  - BDD naming: `should <expected> when <condition>` for TypeScript; `[Condition]_[Action]_[ExpectedResult]` for Go.
  - Logging: test setup logs scenario/ID; assertions include request/response on failure; no secrets.
  - Acceptance: every new route has success + validation + auth/ownership negative coverage; MCP tools tested over transport; audit rows verified.

- [x] **Task 24: Add GUI E2E tests for remaining US (UI only)**
  - Add Playwright specs for: saved SPARQL query/visual builder/unified results/export; ABox search/bulk edit/bulk delete/XLSX export/navigate-link; public landing first-visit and demo viewer; social star/issues/profile/DOI citation/sponsorship/commissions/deployments; agent sandbox/policy/draft acceptance.
  - Use existing route-mocked `fixtures`/page-object patterns; no real external payment/DOI/Keycloak or MCP services in GUI tests; update page objects (`tests/e2e/pages/*.page.ts`) where needed.
  - Files: `tests/e2e/specs/gui/flows/*.spec.ts`, `tests/e2e/specs/gui/smoke/*.spec.ts`, `tests/e2e/pages/*`.
  - Specs: all remaining US paths listed in tasks 5-22; `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`; `US-abox.individuals.export-xlsx` → `specs/user-stories/US-abox.individuals.export-xlsx.feature`; `US-abox.individuals.navigate-link` → `specs/user-stories/US-abox.individuals.navigate-link.feature`; `US-browse.search.construct-sparql-query` etc. must remain green.
  - BDD naming and anti-pattern check: see `.ai-factory/rules/test-quality.md`.
  - Logging: DEBUG test step context on failure; no credentials in artifacts.
  - Acceptance: all new GUI E2E specs pass under `pnpm exec playwright test --config=config/playwright.gui.config.ts`; no `test.skip`/TODO stubs; existing query/fork tests stay green.

- [x] **Task 25: Add security negative tests for agent/social/MCP boundaries**
  - Real HTTP tests in `tests/security/authorization/` for: agent direct write/merge/publish denied; cross-tenant sandbox access denied; MCP scope violation denied; social owner/visibility BOLA/BFLA; DOI on unpublished release denied; commission payout IDOR denied; viewer social write allowed only where specified; audit API admin-only.
  - Specs: `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` → `specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `US-agent.gate.run-deterministic-gate` → `specs/user-stories/US-agent.gate.run-deterministic-gate.feature`.
  - Logging: test request/correlation id; assert audit event created on denial; never log tokens.
  - Acceptance: all negative cases return 403/404 per policy and leave no mutation; audit API access denied to non-admin.

- [x] **Task 26: Update traceability, manifest, and index**
  - Add `vdo:TestSuite`/`vdo:validates` entries for new test files and `// Validates:` annotations; remove stale entries for deleted/renamed tests and retired planned stubs.
  - Run `python tools/sdd-migration/build_traceability.py`, `python scripts/ci/build_manifest.py`, `python scripts/ci/build_index.py`, `python tools/sdd-migration/check_ids.py --check`, `SPECS_PYTHON=python bash tools/scripts/specs-validate.sh --fast`.
  - Specs: every US/REQ modified in tasks 5-24.
  - Logging: command output stored in CI logs; failure at ERROR with file/relation.
  - Acceptance: validators pass; all new test files have traceability entries; no orphan US references.

### Phase 7: Documentation and rollout

- [x] **Task 27: Update OpenAPI and Antora documentation**
  - Update `apps/services/api-gateway/docs/openapi.json` for all new in-scope endpoints; update Antora integrator/user/admin guides for query UX, ABox bulk/export/navigation, releases/landing, Social Hub, agent sandbox/autonomy, MCP setup and MCP audit.
  - Specs: `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `ADR-DES.INTEGRATION.mcp-server-query-adoption` → `specs/adr/ADR-DES.INTEGRATION.mcp-server-query-adoption.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `US-query.mcp.query-graph` → `specs/user-stories/US-query.mcp.query-graph.feature`.
  - Logging: docs build warnings; no runtime changes.
  - Acceptance: OpenAPI renders and matches new routes; Antora build passes; docs describe MCP auth/audit and release/DOI ownership.

- [x] **Task 28: Enable rollout flags, monitoring, and E2E gate**
  - Add feature flags for social/agent/MCP/landing rollout; emit metrics for query export, MCP audit, deterministic gate decisions, release publishing, deployment failures; include new services in health/monitoring and compose test profile.
  - Update `deploy/ci/gitlab-ci.yml` to run API/GUI E2E gate after services are available; ensure publish-browse-ui port/route is reachable by E2E and `run-ci.sh` covers the new specs.
  - Specs: `REQ-NFR-ops.maintainability.llm-agent-observability` → `specs/nonfun-req/REQ-NFR-ops.maintainability.llm-agent-observability.yaml`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`.
  - Logging: INFO feature flag evaluation; WARN disabled feature access; ERROR CI/E2E gate failure.
  - Acceptance: flags default off for external production; test env enables them; E2E job runs in CI and passes; new service healthchecks are green.

### Phase 8: Acceptance closure

- [ ] **Task 29: Enforce commit-only ABox write path**
  - Depends on Task 10. Remove direct Neo4j mutations and the `direct-write fallback` from `apps/services/ontology-service/src/individuals.rs`; create/update/delete and bulk edit/bulk delete must write a single commit delta through `versioning-service` and return `commit_id`/`x-commit-id`, failing the request when versioning is unavailable instead of mutating Neo4j.
  - Apply committed state to Neo4j only through versioning merge/checkout (`apps/services/versioning-service/src/services/state_service.rs`, `sync_client.rs`); add contract/unit tests asserting no Neo4j mutation before merge, one commit per bulk operation, and explicit errors on versioning failure.
  - Specs: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `ADR-DES.PROCESS.merge-request-strategy` → `specs/adr/ADR-DES.PROCESS.merge-request-strategy.md`; `US-abox.individuals.bulk-edit` → `specs/user-stories/US-abox.individuals.bulk-edit.feature`; `US-abox.individuals.bulk-delete` → `specs/user-stories/US-abox.individuals.bulk-delete.feature`.
  - Logging: DEBUG branch/commit resolution; INFO commit created with ontology/branch/actor; WARN rejected direct-write attempt; ERROR versioning failure; never log full payloads.
  - Acceptance: ABox create/update/delete/bulk produce commits and return commit IDs; no direct-write fallback or live Neo4j mutation path remains; existing ABox tests updated and green.

- [ ] **Task 30: Remove remaining direct ontology writes**
  - Depends on Task 29. Route mutation handlers in `apps/services/ontology-service/src/classes.rs`, `properties.rs`, and `handlers/import_handler.rs` through the same branch/commit service; keep read/query paths direct; materialize Neo4j only on merge/checkout.
  - Add a guard test or static check that HTTP mutation handlers do not call Neo4j write methods directly; update existing class/property/import tests to assert commit creation and materialization after merge.
  - Specs: `ADR-DES.API.write-path-invariant` → `specs/adr/ADR-DES.API.write-path-invariant.md`; `US-editor.classes.create-parents` → `specs/user-stories/US-editor.classes.create-parents.feature`; `US-editor.classes.edit` → `specs/user-stories/US-editor.classes.edit.feature`; `US-editor.properties.edit-delete` → `specs/user-stories/US-editor.properties.edit-delete.feature`; `US-io.import.turtle` → `specs/user-stories/US-io.import.turtle.feature`.
  - Logging: DEBUG mutation route and branch; INFO commit/materialization events; WARN rejected direct-write; ERROR versioning/materialization failure; never log raw ontology payloads.
  - Acceptance: no HTTP mutation handler writes Neo4j directly; class/property/import mutations create commits; merge/apply materializes state; tests green.

- [ ] **Task 31: Trigger deployment on push to target branch**
  - Depends on Task 30. Add a configurable target-branch deploy trigger in the versioning/publisher flow: a commit or merge pushed to the configured target branch (default `main`) calls `POST /api/v1/projects/{id}/deployments` with branch, commit, and release tag when available; keep failure status/reason and previous-version availability; deduplicate so release publication and push do not create duplicate deployments for the same commit.
  - Cover push-to-main success, non-target branch no-op, failure with previous version, stopped filter, and DeploymentsPage/API wiring in publisher/versioning tests.
  - Specs: `US-social.cicd.deploy-on-push` → `specs/user-stories/US-social.cicd.deploy-on-push.feature`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`; `ADR-DES.INFRA.ontology-publishing` → `specs/adr/ADR-DES.INFRA.ontology-publishing.md`.
  - Logging: INFO deploy start/finish with project/branch/commit/trace_id; WARN deploy failure; ERROR publisher/deploy failure.
  - Acceptance: push/merge to target branch creates exactly one deployment; failure displays reason and previous published version remains reachable.

- [ ] **Task 32: Add missing E2E coverage and make Playwright test stack deterministic**
  - Depends on Task 28. Add Playwright specs for `US-platform.landing.first-visit` (no-auth landing, Keycloak CTA, demo cards, demo viewer, unavailable fallback, role cards using `landing-login`, `landing-register`, `demo-unavailable`, `demo-signup`, `role-*`), `US-abox.individuals.export-xlsx` (`abox-bulk-export`, `individual-export-dialog`, `individual-export-submit`, disabled empty selection), and `US-abox.individuals.navigate-link` (`individual-ref-*`, linked detail, `abox-linked-error` for missing target).
  - Fix test harness: align `config/.env.test` ports (`13000`/`18080`/`13002`) with `tests/e2e/config/playwright.gui.config.ts`, `playwright.api.config.ts`, `tests/gates/test_security_integration.sh`, and `Makefile` test-stack targets; rebuild the frontend in test compose (`up -d --build --wait`), and prevent `reuseExistingServer` from silently reusing a stale dev stack (fail fast or use an explicit test-stack flag). Re-run `remaining-us-gui.spec.ts` and fix the `/project/p1/agent` 404.
  - Specs: `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`; `US-abox.individuals.export-xlsx` → `specs/user-stories/US-abox.individuals.export-xlsx.feature`; `US-abox.individuals.navigate-link` → `specs/user-stories/US-abox.individuals.navigate-link.feature`; `US-browse.search.construct-sparql-query` → `specs/user-stories/US-browse.search.construct-sparql-query.feature`.
  - Logging: DEBUG test step/scenario id; no credentials in artifacts.
  - Acceptance: landing/export-xlsx/navigate-link specs exist and pass against a fresh test compose; all new GUI specs pass; existing query/fork specs stay green.

- [ ] **Task 33: Make security negative tests strict and prove denials/audit**
  - Depends on Task 32. Replace permissive `assertStatus`/`assertBodyContains` calls in `tests/security/authorization/remaining_us_boundaries_test.go` with strict helpers that call `t.Fatalf`; ensure wrong status/body fails, verify no mutation after denial, and assert audit event creation (recording `AuditWriter` unit test or audit query). Run via `tests/gates/test_security_integration.sh` against the seeded test compose.
  - Specs: `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` → `specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`; `ADR-DES.SECURITY.agent-autonomy-boundary` → `specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`; `ADR-DES.DATA.mcp-audit-strategy` → `specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`.
  - Logging: log request/correlation id; assert audit event created on denial; never log tokens.
  - Acceptance: all negative cases return 403/404 per policy and leave no mutation; audit API access denied to non-admin; any violation fails the suite.

- [ ] **Task 34: Add acceptance verification gate and align test environment**
  - Depends on Tasks 29-33. Add `make verify-remaining-us` (or `tools/scripts/verify-acceptance.sh`) and a CI job that run Go tests for touched services, Rust tests via `make test-integration-rust-fast`/`make test-versioning-fast` (with required env), frontend and publish-browse-ui vitest, security integration, API/GUI Playwright on a fresh test compose, `design:validate`, `specs-validate --fast`, OpenAPI drift, proto lint, and Keycloak validation.
  - Normalize env/ports across Makefile, CI, Playwright, and security scripts; include release-triggered and push-triggered deployment tests and `should_create_deployment_when_release_is_published`; regenerate traceability/manifest/index after new tests.
  - Specs: `ADR-DES.API.rest-gitlab-alignment` → `specs/adr/ADR-DES.API.rest-gitlab-alignment.md`; `REQ-FR-ui.experience.release-publishing` → `specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`; `US-social.cicd.deploy-on-push` → `specs/user-stories/US-social.cicd.deploy-on-push.feature`; `US-platform.landing.first-visit` → `specs/user-stories/US-platform.landing.first-visit.feature`; `US-abox.individuals.export-xlsx` → `specs/user-stories/US-abox.individuals.export-xlsx.feature`; `US-abox.individuals.navigate-link` → `specs/user-stories/US-abox.individuals.navigate-link.feature`.
  - Logging: INFO gate phase/result; ERROR failing command with context; no secrets.
  - Acceptance: one command exits 0 from a clean test stack; CI runs the same gate; all Acceptance Criteria are verified.

- **Phase 8 DoD**: verifies acceptance criteria of `US-platform.landing.first-visit` (`specs/user-stories/US-platform.landing.first-visit.feature`), `US-abox.individuals.export-xlsx` (`specs/user-stories/US-abox.individuals.export-xlsx.feature`), `US-abox.individuals.navigate-link` (`specs/user-stories/US-abox.individuals.navigate-link.feature`), `US-abox.individuals.bulk-edit` (`specs/user-stories/US-abox.individuals.bulk-edit.feature`), `US-abox.individuals.bulk-delete` (`specs/user-stories/US-abox.individuals.bulk-delete.feature`), `US-social.cicd.deploy-on-push` (`specs/user-stories/US-social.cicd.deploy-on-push.feature`), `US-editor.classes.create-parents` (`specs/user-stories/US-editor.classes.create-parents.feature`), `US-editor.classes.edit` (`specs/user-stories/US-editor.classes.edit.feature`), `US-editor.properties.edit-delete` (`specs/user-stories/US-editor.properties.edit-delete.feature`), `US-io.import.turtle` (`specs/user-stories/US-io.import.turtle.feature`), and requirements/ADRs `ADR-DES.API.write-path-invariant` (`specs/adr/ADR-DES.API.write-path-invariant.md`), `ADR-DES.INFRA.ontology-publishing` (`specs/adr/ADR-DES.INFRA.ontology-publishing.md`), `ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate` (`specs/adr/ADR-IMPL.SECURITY.bola-bfla-negative-tests-mandate.md`), `ADR-DES.SECURITY.agent-autonomy-boundary` (`specs/adr/ADR-DES.SECURITY.agent-autonomy-boundary.md`), `ADR-DES.DATA.mcp-audit-strategy` (`specs/adr/ADR-DES.DATA.mcp-audit-strategy.md`), `REQ-FR-ui.experience.release-publishing` (`specs/fun-req/REQ-FR-ui.experience.release-publishing.yaml`).

## Acceptance Criteria

- [ ] All requested US have implemented UI/API surfaces and passing E2E or API tests, including `US-platform.landing.first-visit`, `US-abox.individuals.export-xlsx`, and `US-abox.individuals.navigate-link`.
- [x] `US-browse.search.construct-sparql-query`, `execute`, `export`, and `US-query.results.unified-response` remain green after the visual-builder/unified-result changes.
- [ ] Project-scoped releases API works through gateway and is used by ReleasesPage, DOI registration, and deploy-on-push; planned release stub/test retired.
- [ ] ABox mutations follow branch/commit write path; bulk edit/delete return commit ids and no direct live-ontology writes remain.
- [x] MCP read/query tools enforce capability scopes and every call produces audit rows; audit API is admin-only.
- [x] Capability scopes exist in proto, Keycloak/service-account config, auth-service, and gateway claims; viewer social actions and agent scope denials are covered by tests.
- [ ] All tests pass: `go test ./...` (touched Go services), `cargo test` (touched Rust services), `pnpm exec vitest run` (frontend), `pnpm exec playwright test --config=config/playwright.gui.config.ts`, `pnpm exec playwright test --config=config/playwright.api.config.ts`.
- [x] Test Quality Score (TQS) ≥ bronze (6.0) for new test files.
- [x] No B1–B7 anti-patterns (see `.ai-factory/rules/test-quality.md`).
- [x] Traceability annotations present (`// Validates: US-...` / `// Validates: REQ-...`) and `specs/traceability.yaml`, `specs/manifest.json`, `specs/index/` regenerated.
- [x] `SPECS_PYTHON=python bash tools/scripts/specs-validate.sh --fast` and `python tools/sdd-migration/check_ids.py --check` pass.
- [x] `pnpm --dir apps/services/frontend design:validate` passes after UI contract changes.
- [ ] Security negative tests prove agent/social/MCP authorization boundaries.
- [x] OpenAPI/docs cover new in-scope routes; proto lint/generate passes; Keycloak config validates.

## Risks and Rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| New social/MCP services expand deployment surface | Feature flags default off; compose profiles; health checks; service dependencies explicit | Disable flags and remove service profiles from compose |
| Migration drift across services | One migration per owning service, ordered; test on clean DB; MCP audit tables in Support DB | Revert migration commit; restore previous compose config |
| Agent scope bypass or accidental merge | Central middleware + MCP scope checks; negative tests; audit; no direct write capability | Disable agent flag; revoke machine tokens |
| Branch-scoped ABox refactor breaks existing CRUD | Adapt tests and run existing individual CRUD suite; staged migration note if needed | Revert ontology-service write-path changes; keep direct path behind temporary flag |
| Releases/DOI ownership split causes drift | Single source of truth in publisher `PublishedSnapshot`; social stores display metadata only | Revert social DOI integration; disable DOI card |
| Saved queries/export store leaks cross-user data | Owner from JWT, per-user tests, rate limits, 7/30-day retention | Disable export endpoints via flag; purge jobs |
| Landing E2E flaky due to Keycloak redirect | Route-mock Keycloak/API in E2E; keep real smoke only where infra stable | Skip only infra-dependent test, keep demo/CTA tests |
| UI contract drift | Update `design/` artifacts before component work; `pnpm --dir apps/services/frontend design:validate` | Revert design commit and regenerate manifest |

## Context Cleanup

After implementation starts, use `/clear` for a full reset or `/compact` to compress history if the session grows long.
