# Implementation Plan: M8 — Query Experience 1.0

Branch: feature/m8-query-experience-1-0
Created: 2026-12-30

## Settings
- Testing: yes
- Logging: verbose
- Docs: yes

## Roadmap Linkage
Milestone: "M8: Query Experience 1.0"
Rationale: Closes the open M8 known issues (KI-076, KI-078, KI-079, KI-106) and completes the remaining M8 query modes: explicit opt-in NL-query generation and a visual CYPHER builder.

## Research Context
Source: `.ai-factory/RESEARCH.md` (Active Summary)

Goal:
- Query experience across SPARQL and CYPHER: visual builders, text editor, explicit opt-in NL mode, saved query library, introspection, unified results and export.
- Close the M8 defects: SPARQL prologue rejection and builder-generated queries rejected (`KI-076`), successful SELECT results hidden by the UI (`KI-106`), command palette ignores the query and exposes project commands outside project context (`KI-078`, `KI-079`).

Constraints:
- Read-only query endpoints only; gateway DoS protection, LIMIT injection, rate limiting, audit logging (ADR-DES.API.sparql-dos-protection, ADR-DES.API.rest-graphql-mutation-boundary).
- NL mode in GUI must have explicit per-session opt-in with warning and audit; MCP does not (ADR-DES.SECURITY.nl-query-opt-in-mandate, REQ-NFR-security.functional-suitability.nl-query-length-limit: max 2000 chars).
- Query endpoints return read-only results: existing REST contract `{results, triple_count}` (REQ-FR-api.contract.cypher-query-language F4); unified UI table/graph/export must consume both SPARQL and CYPHER results.
- Design artifacts are contract-first (`design/gui-tree.yaml`, `design/manifest.json`, `design/tokens.json`), verified with `pnpm design:validate`.
- No direct mutations via query UI or NL generation.

Decisions:
- Keep gateway `/api/v1/sparql` and `/api/v1/cypher` contracts backward-compatible; normalize legacy `{results, triple_count}` and `{columns, rows, total, executionTimeMs}` shapes in one frontend shared module.
- Extend the in-repo SPARQL→Cypher translator rather than forcing the builder to emit only the trivial `?s ?p ?o` pattern.
- NL-query generation lives in ai-orchestration-service (gRPC) and is exposed through an explicit gateway endpoint with consent, length limit, provider metadata, and audit.
- Global search remains gateway aggregation over accessible scopes; auth-service must honor its `Search` field instead of returning all scopes.

Open questions (resolve during implementation, record in plan notes if changed):
- Canonical IRI format exposed by ontology-service introspection for builder-generated SPARQL (`iri` field per class/property).
- Whether NL provider metadata endpoint must enforce tenant allowlist/blocklist in this milestone; include `external_provider` flag from provider config.

## Commit Plan
- **Commit 1** (after Phase 0): `feat(query): add M8 shared design and i18n contract`
- **Commit 2** (after Phase 1): `fix(query): accept SPARQL prologues and multi-pattern queries (KI-076, KI-106)`
- **Commit 3** (after Phase 2): `feat(ai): add opt-in NL query generation endpoint with audit`
- **Commit 4** (after Phase 3): `feat(search): filter global search and add entity/mr/commit scopes (KI-078)`
- **Commit 5** (after Phase 4): `feat(query-ui): add SPARQL/CYPHER switch, NL opt-in, unified results (KI-076, KI-106)`
- **Commit 6** (after Phase 5): `fix(search-ui): gate palette commands and wire scoped search (KI-078, KI-079)`
- **Commit 7** (after Phase 6): `docs(specs): close M8 known issues and update traceability`

## Tasks

### Phase 0: Shared contracts and design baseline

**Spec clarification:** phase implements the UI contract requirements from `ADR-DES.UI.design-system-contract` (`specs/adr/ADR-DES.UI.design-system-contract.md`), `REQ-FR-ui.experience.sparql-gui-search` (`specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`), `REQ-FR-ui.experience.command-palette` (`specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`), and `REQ-FR-api.contract.cypher-query-language` (`specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`). It also fixes the shared normalized query-result shape needed by both SPARQL and CYPHER UI phases (US-query.results.unified-response, `specs/user-stories/US-query.results.unified-response.feature`).

- [x] Task 0.1: Update design contract for Query Experience 1.0
  - Files: `design/gui-tree.yaml`, `design/UI-ACCEPTANCE.md` only if acceptance notes need the new states. Do NOT edit `design/manifest.json` in this phase: `component-manifest.mjs` derives it from Vue SFCs and `design:validate` runs `manifest:check`; new components do not exist until Phase 4.
  - Deliverable: SPARQLPage contract declares a query language switch (SPARQL/CYPHER), dialect-aware visual builder node, microphone NL button plus opt-in dialog, saved-query dialect, unified `QueryResultView` table/graph/export, and command-palette scope/gating expectations. Keep new component names in page children/comments only; do not add them to top-level `organisms`/`ui_kit` sections until the SFCs exist and `design/manifest.json` is regenerated in Task 4.3. Do not touch `.pen` files or `design/archive/pen/`.
  - Logging: static contract artifact; record `pnpm --dir apps/services/frontend gui-tree:validate` output in phase notes.
  - Specs: `ADR-DES.UI.design-system-contract` → `specs/adr/ADR-DES.UI.design-system-contract.md`; `REQ-FR-ui.experience.sparql-gui-search` → `specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`; `REQ-FR-ui.experience.command-palette` → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `REQ-FR-api.contract.cypher-query-language` → `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`.
  - DoD: `pnpm --dir apps/services/frontend gui-tree:validate` passes; `design/manifest.json` is unchanged and `manifest:check` passes; diff contains only design-contract artifacts.

- [x] Task 0.2: Create shared normalized query-result contract and tests
  - Files: `apps/services/frontend/src/api/query-result.ts` (new), `apps/services/frontend/src/__tests__/query-result.spec.ts` (new).
  - Deliverable: export `QueryDialect`, `QueryResult` (`columns`, `rows`, `total`, `executionTimeMs`, `dialect`) and `normalizeQueryResponse(raw, dialect)` that handles: (1) `{columns, rows, total, executionTimeMs}`, (2) gateway `{results: Array<Record<string, unknown>>, triple_count, execution_time_ms}` (including empty/`null`/`{value}` cell shapes; missing `execution_time_ms` defaults to `0`), (3) SPARQL JSON `{head:{vars}, results:{bindings}}`. Column order is deterministic (first row key order then sorted extras), `total` falls back to row length or `triple_count`, unknown shapes throw a typed error.
  - Logging: pure utility emits no logs; callers log `sparql.query.normalized` / `cypher.query.normalized` at debug with dialect and row count only.
  - Specs: `US-query.results.unified-response` → `specs/user-stories/US-query.results.unified-response.feature`; `REQ-FR-api.contract.cypher-query-language` F4 → `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`; `KI-106` → `specs/known-issues.md` §KI-106.
  - DoD: new tests pass (RED before implementation), `pnpm --dir apps/services/frontend test -- query-result` green, `pnpm --dir apps/services/frontend typecheck` green.

- [x] Task 0.3: Add all new M8 i18n keys for query experience UI
  - Files: `apps/services/frontend/src/locales/en.json`, `apps/services/frontend/src/locales/ru.json`.
  - Deliverable: keys for language switch, CYPHER builder labels, NL button/dialog warning (ontology name, visibility, provider name, confirmation checkbox, allow/cancel), session consent wording, max-length error, actionable gateway SPARQL/CYPHER errors, saved-query dialect, command-palette scopes (classes/properties/individuals/comments), and project-command unavailable explanation.
  - Logging: static locale artifacts; no runtime logs.
  - Specs: `REQ-FR-ui.experience.external-llm-consent` AC-2/AC-5 → `specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`; `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`; `REQ-FR-ui.experience.command-palette` F3/F4 → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`.
  - DoD: locale key parity test passes (`pnpm --dir apps/services/frontend test -- LocalizationAndErrors`); no hardcoded English strings introduced in later phases.

**Phase 0 DoD:** `gui-tree:validate` passes with unchanged `design/manifest.json`; shared query-result tests pass; locale parity passes; no product code changed outside the listed files. Commit the phase changes after these criteria pass using the message `feat(query): add M8 shared design and i18n contract`.

### Phase 1: SPARQL/CYPHER execution correctness (backend)

**Spec clarification:** implements `KI-076` and `KI-106` behavior from `specs/known-issues.md`; accepts PREFIX/BASE prologue and multi-pattern BGP queries per `US-browse.search.execute-sparql-query` (`specs/user-stories/US-browse.search.execute-sparql-query.feature`), `US-api.sparql.execute` (`specs/user-stories/US-api.sparql.execute.feature`), `US-api.cypher.execute` (`specs/user-stories/US-api.cypher.execute.feature`), `REQ-FR-api.contract.cypher-query-language` F1–F4 (`specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`), and keeps DoS/read-only guarantees per `ADR-DES.API.sparql-dos-protection` (`specs/adr/ADR-DES.API.sparql-dos-protection.md`) and `ADR-DES.API.rest-graphql-mutation-boundary` (`specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`).

- [x] Task 1.1: Write failing gateway and ontology-service tests for prologue validation and BGP translation
  - Files: `apps/services/api-gateway/services/query_service_test.go`, `apps/services/ontology-service/src/handlers/query_handler.rs` (test module), `apps/services/api-gateway/handlers/query_handler_test.go`, `apps/services/api-gateway/handlers/introspection_handler_test.go`.
  - Read handler source first (`apps/services/api-gateway/services/query_service.go`, `apps/services/api-gateway/handlers/query_handler.go`, `apps/services/ontology-service/src/handlers/query_handler.rs`) and derive expected status codes, error codes and response shape from the source before writing assertions.
  - Cases (Go): `PREFIX_SELECT_Allowed`, `PrefixInsert_Rejected`, `CommentBeforeSelect_Allowed`, `MutationKeywordInStringLiteral_Allowed`, `BoundaryAtOneMiB_Returns400` where handler test is appropriate, `GRPCResponse_IncludesExecutionTimeMs`, introspection exposes canonical `iri` and actual relationship identifiers (`worksFor`, not `object`). (Rust): prefix-prologue SELECT with `a` + two triple patterns translates and scopes every node/edge to `$vedo_ontology_id`; `FILTER(?var = "literal")` translates; `OPTIONAL`/`UNION`/`DISTINCT` return an explicit 501 reason naming the unsupported construct; result rows stay in the gateway `{results, execution_time_ms, triple_count}` contract.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]`; anti-patterns see `.ai-factory/rules/test-quality.md`; annotate `// Validates: US-browse.search.execute-sparql-query` / `// Validates: REQ-FR-api.contract.cypher-query-language` / `// Validates: KI-076`.
  - Logging: tests assert structured error codes (`GATEWAY-QUERY-READONLY`, `ONT-SPARQL-UNSUPPORTED`, `GATEWAY-QUERY-EMPTY`) and `trace_id` propagation in handler responses; no sleeps or live network.
  - Specs: `KI-076`/`KI-106` → `specs/known-issues.md`; `US-api.sparql.execute` → `specs/user-stories/US-api.sparql.execute.feature`; `US-browse.search.execute-sparql-query` → `specs/user-stories/US-browse.search.execute-sparql-query.feature`.
  - DoD: new Go tests fail against current code (RED) and new Rust tests fail before production changes; failures are for the intended missing behavior.

- [x] Task 1.2: Implement PREFIX-aware validation, multi-pattern SPARQL translation, and introspection IRIs
  - Files: `apps/services/api-gateway/services/query_service.go`; `apps/services/ontology-service/src/handlers/query_handler.rs` (split helper module if it grows); `apps/services/api-gateway/handlers/introspection_handler.go` (and ontology-service class/property list response only if `iri` is missing upstream).
  - Deliverable:
    - Gateway validation strips UTF-8 BOM, comments, and leading `PREFIX`/`BASE` declarations before checking the query form; mutation keyword scan skips string literals, IRIs, and comments; actionable error messages are stable codes. Keep 1 MiB body limit and 30 s timeout contracts untouched.
    - Ontology-service translator resolves declared prefixes and standard `rdf`/`rdfs`/`owl`/`xsd` prefixes, translates multiple BGP triples with variables, IRIs, `a`/`rdf:type`, literal objects, and simple equality `FILTER`; derives the correct Cypher for the VEDO node/edge model from `state_handler.rs`/`classes.rs`/`properties.rs`/`individuals.rs`, scopes all matched nodes and edges with `$vedo_ontology_id`, and binds `$vedo_limit`; unknown constructs return 501 with the unsupported construct named.
    - Introspection payload includes canonical `iri` for each class and property using the repository convention `http://vedo.dev/ontology/{ontology_id}#{id}` (`apps/services/ontology-service/src/services/export_service.rs:19`, `import_service.rs:160`). If the upstream class/property models (`classes.rs:41`, `properties.rs`) lack `iri`, add it to the list responses and introspection payload so the visual builder never emits bare `<id>` tokens.
    - Fix `collectRelationshipTypes` (`introspection_handler.go:420-430`): it currently emits `property_type` values (`object`/`datatype`), which makes the CYPHER builder generate invalid `MATCH ...-[r:object]->...`. Expose actual relationship identifiers/labels for object properties (e.g. `worksFor`, `hasDepartment`) via `relationship_types` or a structured `relationships {id, label, domain, range}` field, and have the CYPHER builder consume it; cover with tests.
    - Gateway gRPC query response includes `execution_time_ms` measured in the handler (the proto `ExecuteSPARQLResponse`/`ExecuteCYPHERResponse` does not carry it), matching OpenAPI and fallback HTTP responses.
  - Path note: the node/edge schema reference is `apps/services/ontology-service/src/handlers/state_handler.rs` (not `src/state_handler.rs`).
  - Logging (verbose): gateway DEBUG prologue parsed + query form + sanitized hash; WARN rejections with code/trace_id/user_id; ontology-service DEBUG triple count/translated Cypher template/ontology scope (never log literal values), INFO execution rows/time, WARN rejected constructs; existing `audit.rs` audit entry preserved for every query.
  - Specs: `KI-076`, `KI-106` → `specs/known-issues.md`; `US-query.introspection.load-schema` → `specs/user-stories/US-query.introspection.load-schema.feature`; `ADR-DES.API.sparql-query-language-strategy` → `specs/adr/ADR-DES.API.sparql-query-language-strategy.md`.
  - DoD: Task 1.1 tests green; `go test ./services ./handlers/...` in `apps/services/api-gateway` passes; `cargo test --lib` in `apps/services/ontology-service` passes; `apps/services/api-gateway/openapi_contract_test.go` passes; cross-check the forbidden-list in `apps/services/api-gateway/docs/graphql-schema.md` against `ADR-DES.API.rest-graphql-mutation-boundary` (`specs/adr/ADR-DES.API.rest-graphql-mutation-boundary.md`) and run the gateway contract-first tests immediately after the response contract is aligned.

**Phase 1 DoD:** KI-076 and KI-106 backend acceptance cases pass; gateway and ontology-service targeted tests green; read-only/mutation rejection remains enforced. Commit the phase changes after these criteria pass using the message `fix(query): accept SPARQL prologues and multi-pattern queries (KI-076, KI-106)`.

### Phase 2: NL-query opt-in backend (proto, ai-orchestration, gateway)

**Spec clarification:** implements `ADR-DES.SECURITY.nl-query-opt-in-mandate` (`specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`), `REQ-FR-ui.experience.external-llm-consent` (`specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`), `REQ-FR-ui.experience.consent-withdrawal` (`specs/fun-req/REQ-FR-ui.experience.consent-withdrawal.yaml`), `REQ-NFR-security.functional-suitability.nl-query-length-limit` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.nl-query-length-limit.yaml`), `ADR-DES.API.llm-policy-router-strategy` (`specs/adr/ADR-DES.API.llm-policy-router-strategy.md`), `ADR-DES.SECURITY.prompt-injection-defense` (`specs/adr/ADR-DES.SECURITY.prompt-injection-defense.md`), `ADR-DES.API.cypher-query-language-adoption` (`specs/adr/ADR-DES.API.cypher-query-language-adoption.md`), and the `NaturalLanguageQueryExecuted` domain event (`specs/domain/domain-events.yaml`).

- [x] Task 2.1: Add `GenerateQuery` RPC contract to ai-orchestration proto
  - Files: `apps/shared/proto/ai-orchestration/v1/ai_orchestration.proto`, generated `apps/shared/proto/ai-orchestration/v1/ai_orchestration.pb.go`, `..._grpc.pb.go` via `make proto-generate`; add methods to `apps/services/api-gateway/proxy/grpc_ai_orch_client.go` (actual proxy filename; `ai_orchestration_client.go` does not exist).
  - Deliverable: request `{ontology_id, question, dialect, model, provider, trace_id}`; response `{query, dialect, provider_name, external_provider, tokens_used, error}`; both SPARQL and CYPHER dialects supported; `provider` is the optional selected provider ID from `GetQueryPolicy` and is validated against policy; backward-compatible with existing RPCs.
  - Logging: contract-only task; record `make proto-lint` output; no runtime logging changes.
  - Specs: `ADR-DES.API.cypher-query-language-adoption` → `specs/adr/ADR-DES.API.cypher-query-language-adoption.md`; `REQ-FR-api.contract.cypher-query-language` → `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`.
  - DoD: `make proto-generate` succeeds; `make proto-lint` passes; generated files committed; gateway builds; cross-check the GraphQL forbidden-list (`apps/services/api-gateway/docs/graphql-schema.md`) and run gateway contract tests immediately after the RPC contract is aligned.

- [x] Task 2.2: Add `GetQueryPolicy` RPC, provider policy source, and AI policy-router registration
  - Files: `apps/shared/proto/ai-orchestration/v1/ai_orchestration.proto`, generated `apps/shared/proto/ai-orchestration/v1/ai_orchestration.pb.go`, `..._grpc.pb.go`; new `apps/services/ai-orchestration-service/query_policy.go` and `query_policy_test.go`; `apps/services/ai-orchestration-service/internal/middleware/llm_policy_router.go`, `internal/middleware/middleware_test.go`.
  - Deliverable: `GetQueryPolicy(ontology_id)` returns `{available, external_provider, provider_name, providers[{id, label, external, is_default}], default_provider, ontology_visibility, external_allowed, max_length: 2000}` derived from provider configuration and deployment mode (`DEPLOYMENT_MODE` values `saas`, `on-premise`, `air-gapped` per `llm_policy_router.go:15-18`; `on-premise`/`air-gapped` or local provider → `external_provider=false`); include tests for `saas`, `on-premise`, `air-gapped` and `LLM_PROVIDER=ollama` → local; provider list/visibility fields support Task 4.4 selector and indicator; register `GenerateQuery` and `GetQueryPolicy` in `isAIRPCMethod` so the LLM policy router covers both new RPCs; tests-first for policy response and method allowlist. Provider metadata comes from the existing provider configuration/registry (`apps/shared/llm/registry.go` supports `LLM_PROVIDERS_<NAME>_*` overrides); add enumeration if the registry has no list API.
  - Logging (verbose): DEBUG `ai.query_policy` with ontology_id, provider_name, external flag; WARN provider unavailable; no ontology content logged.
  - Specs: `REQ-FR-ui.experience.external-llm-consent` AC-2/AC-6 → `specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`; `REQ-FR-ui.experience.llm-selector` AC-1–AC-6 → `specs/fun-req/REQ-FR-ui.experience.llm-selector.yaml`; `REQ-FR-ui.experience.visibility-indicator` AC-1–AC-6 → `specs/fun-req/REQ-FR-ui.experience.visibility-indicator.yaml`; `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`; `ADR-DES.API.llm-policy-router-strategy` → `specs/adr/ADR-DES.API.llm-policy-router-strategy.md`.
  - DoD: `make proto-generate` and `make proto-lint` pass; `go test ./...` in `apps/services/ai-orchestration-service` passes including policy tests; middleware test proves `GenerateQuery`/`GetQueryPolicy` are treated as AI RPC methods.

- [x] Task 2.3: Write failing tests for NL query generation and gateway consent/audit enforcement (depends on Task 2.2)
  - Files: `apps/services/ai-orchestration-service/query_generation_test.go` (new), `apps/services/api-gateway/handlers/nl_query_handler_test.go` (new), `apps/services/api-gateway/handlers/ai_orch_proxy_test.go` (extend or new). If the live-stack security suite is runnable, also add `tests/security/authorization/nl_query_consent_test.go` following `tests/security/authorization/fork_bola_test.go`; these tests must issue real HTTP requests.
  - Cases (real HTTP via `httptest`): missing/false consent rejected before any AI call (`403 GATEWAY-NL-CONSENT-REQUIRED`); question >2000 runes rejected (`400 GATEWAY-NL-QUERY-TOO-LONG`); unauthenticated rejected (`401`); foreign project rejected (`403`) through `RequireObjectAccess(orgClient)` (path-scoped `:id`; do not use `RequireQueryObjectAccess`, which expects `ontologyId` in the body); provider unavailable returns typed 503; success returns generated query + provider name; denial logs audit event with `user_id`, `ontology_id`, `provider_name`, `status=denied`, `trace_id` (success logs `status=ok`); policy endpoint reports `{available, external_provider, provider_name, providers, default_provider, ontology_visibility, external_allowed, max_length:2000}` and returns `external_provider=false` for on-premise/local provider. Service tests: dialect validation, length limit, ontology context included only in the explicit request, provider error mapping. Handler tests use a narrow `NLQueryService` interface fake (existing `AIOrchProxy` depends on concrete `*proxy.AIOrchestrationServiceClient`).

  - BDD naming and `// Validates:` annotations per `.ai-factory/rules/test-quality.md`; no sleeps.
  - Logging: tests assert structured audit/event fields and no `question` body in logs; capture `slog` output where handlers emit it.
  - Specs: `REQ-NFR-security.functional-suitability.nl-query-length-limit` → `specs/nonfun-req/REQ-NFR-security.functional-suitability.nl-query-length-limit.yaml`; `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`; `REQ-FR-ui.experience.external-llm-consent` → `specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`.
  - DoD: new Go tests fail (RED) for missing behavior; security test compiles.

- [x] Task 2.4: Implement NL query generation, consent enforcement, provider policy endpoint, and audit
  - Files: `apps/services/ai-orchestration-service/service.go` plus new `query_generation.go`/handler; prompt template under `apps/shared/llm/templates/`; `apps/services/api-gateway/handlers/nl_query_handler.go` (new), `apps/services/api-gateway/handlers/ai_orch_proxy.go`, `apps/services/api-gateway/proxy/grpc_ai_orch_client.go`, `apps/services/api-gateway/routes.go`, `apps/services/api-gateway/auth/auth.go` only if route permission config is needed.
  - Middleware/interface: route NL endpoints with `RequireObjectAccess(orgClient)` (same path-scoped pattern as `/projects/:id/comments`), and define a narrow `NLQueryService` interface in `nl_query_handler.go` implemented by the proxy client so handler tests can inject a fake. `RequireObjectAccess` stores only the resolved project ID (`ctxKeyResolvedProjectID`); after it passes, resolve the canonical `(projectID, ontologyID)` with `resolveQueryScope`/`orgClient.GetProject` (or `GetOntologyVisibility` for the visibility value) before calling `GetQueryPolicy`/`GenerateQuery` and recording audit events. Pass visibility to ai-orchestration via `x-ontology-visibility` gRPC metadata (the LLM policy middleware reads that header and otherwise falls back to `private`).
  - Deliverable:
    - ai-orchestration `GenerateQuery`: validates non-empty question ≤2000 runes and dialect `sparql|cypher`, builds a constrained prompt with system instructions and escaped ontology context, invokes configured LLM provider, extracts a read-only query, returns query/dialect/provider metadata; never returns mutation statements (reject or strip with explicit error if generated query violates read-only validator).
    - Gateway endpoints: `GET /api/v1/projects/:id/query/nl-policy` (reads `GetQueryPolicy` RPC) and `POST /api/v1/projects/:id/query/generate`; body requires `{query, dialect, provider, consent: true}`; reject without consent for external providers, skip the consent requirement when `external_provider=false` (on-premise/local), enforce length, validate selected `provider` against policy, apply `RequireObjectAccess(orgClient)` and rate limiting, forward to gRPC with canonical ontology ID and `x-ontology-visibility` metadata; emit audit event `nl_query.generated` / `nl_query.denied` with user/project/ontology/provider/dialect/status/trace_id; map errors to stable codes.
  - Logging (verbose): DEBUG `nl_query.request` (length only, no question text), `nl_query.provider` (provider name); INFO `nl_query.generated` with duration/tokens/user/project/provider; WARN `nl_query.denied` with reason/code; ERROR provider failures with full context; audit log is the durable record.
  - Specs: `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`; `REQ-FR-ui.experience.consent-withdrawal` → `specs/fun-req/REQ-FR-ui.experience.consent-withdrawal.yaml`; `ADR-DES.SECURITY.prompt-injection-defense` → `specs/adr/ADR-DES.SECURITY.prompt-injection-defense.md`.
  - DoD: Task 2.3 tests green (RED→GREEN); `go test ./...` in ai-orchestration-service and targeted gateway handlers passes; no question/ontology content leaks into logs beyond approved audit fields; tests cover paired project/ontology IDs, visibility metadata, and provider selection/rejection.

- [x] Task 2.5: Add consent-decision audit endpoint for client-side Allow/Cancel/Withdraw (depends on Task 2.2, Task 2.4)
  - Files: `apps/services/api-gateway/handlers/nl_query_handler.go`, `apps/services/api-gateway/routes.go`, tests in `apps/services/api-gateway/handlers/nl_query_handler_test.go`.
  - Deliverable: add `POST /api/v1/projects/:id/query/nl-consent` accepting `{decision: "granted"|"denied", provider_name}` with `RequireObjectAccess(orgClient)`; resolve canonical ontology ID and visibility as in Task 2.4; record audit event with `user_id`, `ontology_id`, `visibility`, `provider_name`, `decision`, `timestamp`, `trace_id` without invoking the LLM; backend tests cover Allow/Cancel/Withdraw decisions, deny/unauthenticated/foreign-project cases. Frontend calls on Allow/Cancel/Withdraw and `useNlQueryConsent.ts` wiring are owned by Task 4.3.
  - Logging (verbose): INFO `nl_query.consent.recorded` with decision/provider/user/project (no ontology content); WARN invalid decision; audit log is the durable record.
  - Specs: `REQ-FR-ui.experience.external-llm-consent` AC-5 → `specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`; `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`.
  - DoD: real-HTTP tests prove Allow/Cancel/Withdraw decisions are audited and no AI call is made on cancel/deny; `go test ./...` in api-gateway handlers passes.



**Phase 2 DoD:** Consent, 2000-char limit, authorization, audit, and provider-policy acceptance criteria pass; new endpoint requires human-visible opt-in on the client (enforced again by UI in Phase 4). Commit the phase changes after these criteria pass using the message `feat(ai): add opt-in NL query generation endpoint with audit`.

### Phase 3: Search backend — real filtering and scoped sources (KI-078)

**Spec clarification:** implements `KI-078` from `specs/known-issues.md`; global search satisfies `US-browse.search.fulltext` (`specs/user-stories/US-browse.search.fulltext.feature`), `US-browse.search.command-palette` (`specs/user-stories/US-browse.search.command-palette.feature`), `REQ-FR-ui.experience.command-palette` F1–F3 (`specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`), and `UC-browse.search.search-ontology-elements` (`specs/use-cases/UC-browse.search.search-ontology-elements.puml`). Search must only return caller-accessible scopes (existing authorization model; no cross-tenant leaks).

- [x] Task 3.1: Write failing search backend tests
  - Files: `apps/services/auth-service/internal/grpc/server_test.go`, `apps/services/api-gateway/handlers/dashboard_inbox_search_test.go` (extend or add `search_handler_test.go`), `apps/services/commenting-service/handlers_test.go`, plus fake source types in test helpers.
  - Read `apps/services/auth-service/internal/grpc/server.go`, `apps/services/api-gateway/handlers/search_handler.go`, and `apps/services/commenting-service/handlers.go` first; derive query parameters, envelope shape, limits, and status codes from source.
  - Cases: `ListProjects_SearchFilter_ReturnsMatchingOnly`, `ListGroups_SearchFilter_ReturnsMatchingOnly`, case-insensitive match on name/slug/description, empty search returns accessible scopes only; gateway `GET /api/v1/search?q=Per` returns class/property/individual matches and not unrelated items; `q=zzzz` returns `items: []`; `scope=entities` excludes projects/MRs; `scope=merge_requests` and `scope=commits` return matching objects with `projectId` and route; `scope=comments` with `q=event` returns only matching comments; `limit` caps all sources; inaccessible project items are excluded; `is_open`/`author`/`branch` qualifiers filter MR/commit results; project-scoped commit search never returns commits from another project.
  - BDD naming and `// Validates:` annotations; `httptest` real HTTP for gateway handler; no sleeps.
  - Logging: assert `search.start` includes `query_length` but not raw query; WARN upstream failures map to `SEARCH-UNAVAILABLE`.
  - Specs: `KI-078` → `specs/known-issues.md`; `US-browse.search.fulltext` → `specs/user-stories/US-browse.search.fulltext.feature`.
  - DoD: new tests fail (RED) on current implementation (auth-service ignores `Search`, gateway only returns projects/groups).

- [x] Task 3.2: Add search filters to versioning commit listing (tests first)
  - Files: `apps/services/versioning-service/src/models/commit.rs`, `apps/services/versioning-service/src/repositories/commit_repo.rs`, `apps/services/versioning-service/src/handlers/commit_handler.rs`, `apps/services/versioning-service/src/handlers/project_scoped_handler.rs`; tests in the existing Rust test modules.
  - Read the commit repo and handler source first; derive SQL placeholders, pagination fields, and error behavior before writing assertions.
  - Cases: `list_commits_with_search_filter_returns_matching_only` (case-insensitive match on message/author), `list_commits_with_author_filter_returns_matching_only`, `list_commits_without_filters_returns_all`, `list_project_commits_returns_only_current_project`, `list_project_commits_accepts_branch_filter`, project-scoped handler forwards filters. Extend `ListCommitsParams` with optional `search`, `author`, `branch`/`branch_id` fields and apply them in `CommitRepository::list` without breaking existing callers/tests. Scope `list_project_commits_handler` by resolving the path project to its ontology and filtering commits through `branches.ontology_id` (the handler currently ignores `_project_id`; do not return commits from other projects); resolve a branch-name qualifier via the existing `resolve_ref_branch` helper or accept `branch_id` explicitly.
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]`; anti-patterns see `.ai-factory/rules/test-quality.md`; annotate `// Validates: US-browse.search.fulltext` / `// Validates: REQ-FR-ui.experience.command-palette`.
  - Logging (verbose): DEBUG `commits.list` with filter presence, page/per_page, and returned count; INFO completion total/returned; no raw search text in logs.
  - Specs: `US-browse.search.fulltext` → `specs/user-stories/US-browse.search.fulltext.feature`; `REQ-FR-ui.experience.command-palette` F1–F3 → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `KI-078` → `specs/known-issues.md` §KI-078.
  - DoD: new Rust tests fail (RED) before implementation and pass after; `cargo test --lib` in `apps/services/versioning-service` passes.

- [x] Task 3.3: Implement search filtering and entity/MR/commit/comment aggregation (depends on Task 3.1, Task 3.2)
  - Files: `apps/services/auth-service/internal/grpc/server.go`; `apps/services/commenting-service/handlers.go`, `apps/services/commenting-service/store.go`; `apps/services/api-gateway/routes.go`, `apps/services/api-gateway/handlers/search_handler.go`, `apps/services/api-gateway/handlers/aggregation.go`, new `apps/services/api-gateway/handlers/search_sources.go` if needed; tests from 3.1 and 3.2.
  - Deliverable:
    - auth-service `ListProjects`/`ListGroups` apply case-insensitive substring filter to accessible scopes using `req.GetSearch()`.
    - commenting-service `ListCommentFeed` and its handler accept an optional case-insensitive `q` filter over comment body/author and return only matching comments; preserve `since`/`limit` behavior and cover the handler/store contract with tests from Task 3.1.
    - Wire `SearchHandler` with upstream clients/config in `routes.go` (`NewSearchHandler` currently accepts only `ScopeSource`); add per-source base URLs (`ONTOLOGY_SERVICE_URL`, `VERSIONING_SERVICE_URL`, `COMMENTING_SERVICE_URL`), project cap, concurrency limit and per-source timeout. Use `ProjectSummary.OntologyID` (with project-ID fallback) for ontology/comment requests.
    - gateway `SearchHandler` fans out only to accessible projects using concrete sources: ontology-service `GET /api/v1/ontologies/{ontologyId}/classes?q=`, `.../properties?q=`, `.../individuals?q=`; versioning MR `GET /api/v1/projects/{projectId}/merge_requests?search=` (parameter already exists in `ListMergeRequestsParams`, `merge_request.rs:49`); versioning commits via the Task 3.2 `search`/`author`/`branch` filters at `GET /api/v1/projects/{projectId}/repository/commits`; comments via `GET /api/v1/ontologies/{ontologyId}/comment-feed?q=` using `COMMENTING_SERVICE_URL`. Forward the caller's `Authorization`, `X-User-Id`, and `X-Trace-Id` to every internal service call (do not rely on internal-network trust; `IntrospectionHandler.fetchPage` currently sends no auth headers). Merge results into `SearchResultItem` with type, label, subtitle/IRI, `projectId`, and route; parse and honor `scope`, `project_id`, `limit`, qualifiers `is_open`/`author`/`branch` (existing `search_handler.go:36` reads none of the qualifiers); return empty list when query empty; cap per-source work.
    - No cross-project or unauthorized data; upstream failures degrade with existing `SEARCH-UNAVAILABLE` behavior. Accept scope values `all|projects|entities|classes|properties|individuals|merge_requests|commits|comments|commands`; `classes`/`properties`/`individuals` filter entity results by type, `comments` queries the commenting feed with `q`, and `commands` returns no remote items (client filters local commands).
  - Logging (verbose): DEBUG `search.request` (scope, query length, project_id), per-source count/duration; WARN upstream failures; INFO `search.completed` total/duration; never log raw query text.
  - Specs: `REQ-FR-ui.experience.command-palette` F1–F3 → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `US-browse.search.command-palette` → `specs/user-stories/US-browse.search.command-palette.feature`.
  - DoD: Task 3.1 and Task 3.2 tests green; `go test ./...` in auth-service, commenting-service and targeted gateway handlers passes; existing dashboard/inbox tests pass; tests prove auth/trace headers are forwarded, comments are filtered by `q`, project commit search is project-isolated, and inaccessible project results never leak.

**Phase 3 DoD:** Search filters by query, returns only matching accessible results across scopes (including project-isolated commits and q-filtered comments), and keeps envelope/pagination contracts; versioning commit search tests, commenting-service tests, and gateway search tests pass; no authorization regression. Commit the phase changes after these criteria pass using the message `feat(search): filter global search and add entity/mr/commit scopes (KI-078)`.

### Phase 4: Query UI — SPARQL/CYPHER switch, unified results, NL opt-in UI

**Spec clarification:** implements `KI-076`/`KI-106` UI behavior and M8 modes from `US-browse.search.construct-sparql-query`, `US-browse.search.execute-sparql-query`, `US-query.results.unified-response`, `US-browse.search.export-sparql-results`, `US-browse.search.save-sparql-query` (`specs/user-stories/*.feature`), `REQ-FR-ui.experience.sparql-gui-search` (`specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`), `REQ-FR-api.contract.cypher-query-language` (`specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`), `ADR-DES.API.cypher-query-language-adoption` (`specs/adr/ADR-DES.API.cypher-query-language-adoption.md`), `ADR-DES.SECURITY.nl-query-opt-in-mandate` (`specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`), `REQ-FR-ui.experience.external-llm-consent` (`specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`), `REQ-FR-ui.experience.consent-withdrawal` (`specs/fun-req/REQ-FR-ui.experience.consent-withdrawal.yaml`), `REQ-NFR-security.functional-suitability.nl-query-length-limit` (`specs/nonfun-req/REQ-NFR-security.functional-suitability.nl-query-length-limit.yaml`), `REQ-FR-ui.experience.llm-selector` (`specs/fun-req/REQ-FR-ui.experience.llm-selector.yaml`), and `REQ-FR-ui.experience.visibility-indicator` (`specs/fun-req/REQ-FR-ui.experience.visibility-indicator.yaml`).

- [x] Task 4.1: Write failing frontend unit and E2E tests for query UI
  - Files: `apps/services/frontend/src/__tests__/SPARQLPage.spec.ts`, `.../sparql-builder-results.spec.ts`, new `.../CypherBuilder.spec.ts`, new `.../NlQueryOptInDialog.spec.ts`, new `.../query-api.spec.ts`; `tests/e2e/pages/sparql.page.ts`, `tests/e2e/specs/gui/flows/sparql-builder.spec.ts`, new `tests/e2e/specs/gui/flows/query-cypher-nl.spec.ts`, `tests/e2e/specs/api/rest/query-execution.spec.ts`.
  - Read current components/API clients first (`SPARQLPage.vue`, `SparqlBuilder.vue`, `SPARQLQueryEditor.vue`, `api/sparql.ts`, `api/query-library.ts`) and update Playwright mocks to the real `{results, triple_count, execution_time_ms}` shape from Phase 1.
  - Cases: legacy `{results}` response renders rows in `QueryResultView` and exposes export; PREFIX SELECT success; 400/501 error shows the server reason once (no duplicate generic alert); builder uses canonical IRIs from introspection `iri` and actual relationship identifiers (`worksFor`, not `object`); language switch executes CYPHER against `/api/v1/cypher` and reuses the same table/graph/export; graph mode renders real nodes/edges and returns to the table without re-running the query; saved query stores/loads `dialect` and loading a saved query switches the active language before execution; saved query visibility selector sends `private`/`project` and shared queries are visible; seeded saved queries (`deploy/seeds/dev/seed-data.mjs`: `Class hierarchy` PREFIX SPARQL; `Organizations with departments` dialect `cypher`; `Classes with comments` OPTIONAL) each route to the correct endpoint or show an actionable 501; project metadata (`getProject(id)` or `GET /projects/:id/visibility`) supplies ontology name and visibility to the NL dialog; microphone opens opt-in dialog before any NL request; cancel keeps NL disabled and sends the denied consent audit; allow stays disabled until the required confirmation checkbox is checked; allow persists per ontology for the browser session (`sessionStorage`) and sends the granted consent audit; external provider policy shows dialog, while on-premise/local policy (`external_provider=false`) skips it; multiple external providers show the selector with default provider; LLM policy indicator shows icon/color/tooltip; 2000-char limit blocks with clear message; provider unavailable disables NL button with explanation; NL result loads into editor.
  - BDD naming: `'should <expected> when <condition>'`; `// Validates:` annotations; no sleeps.
  - Logging: UI tests assert `logUiEvent` calls (`sparql.query.executed`, `cypher.query.executed`, `nl_query.opt_in`, `nl_query.generated`) and that query/NL text is not logged (length only).
  - Specs: `US-query.results.unified-response` → `specs/user-stories/US-query.results.unified-response.feature`; `REQ-FR-ui.experience.external-llm-consent` → `specs/fun-req/REQ-FR-ui.experience.external-llm-consent.yaml`.
  - DoD: new unit tests fail (RED); updated/new E2E specs fail against current UI or compile with mocks ready.

- [x] Task 4.2: Implement query API clients and normalized result usage
  - Files: `apps/services/frontend/src/api/sparql.ts`, `apps/services/frontend/src/api/query-library.ts`.
  - Deliverable: `executeSparql` and new `executeCypher` both return `QueryResult` via `normalizeQueryResponse`; add `generateNlQuery(projectId, {query, dialect, provider, consent})`, `recordNlConsent(projectId, {decision, provider_name})`, and `fetchNlQueryPolicy(projectId)` calling Phase 2 endpoints; error mapping preserves server codes/messages for `GATEWAY-QUERY-READONLY`, `ONT-SPARQL-UNSUPPORTED`, `GATEWAY-NL-CONSENT-REQUIRED`, `GATEWAY-NL-QUERY-TOO-LONG`; introspection types include `iri`; saved-query payload/response includes `dialect` (`sparql`|`cypher`).
  - Logging: DEBUG `sparql.query.request` / `cypher.query.request` with query length only; WARN failed requests with mapped code; never log query text.
  - Specs: `REQ-FR-api.contract.cypher-query-language` → `specs/fun-req/REQ-FR-api.contract.cypher-query-language.yaml`; `US-browse.search.execute-sparql-query` → `specs/user-stories/US-browse.search.execute-sparql-query.feature`.
  - DoD: Task 4.1 `query-api` tests green; `pnpm --dir apps/services/frontend typecheck` passes.

- [x] Task 4.3: Implement language-aware builder/editor/results and NL opt-in dialog (depends on Task 2.5)
  - Files: `apps/services/frontend/src/pages/SPARQLPage.vue`, `apps/services/frontend/src/components/organisms/SparqlBuilder.vue`, new `.../CypherBuilder.vue`, new `.../NlQueryOptInDialog.vue`, new `apps/services/frontend/src/composables/useNlQueryConsent.ts`, `apps/services/frontend/src/components/organisms/SPARQLQueryEditor.vue`, `apps/services/frontend/src/components/organisms/SavedQueryLibrary.vue`, `apps/services/frontend/src/components/organisms/QueryResultView.vue` (only if normalization/view changes are needed).
  - Deliverable: query language selector (SPARQL/CYPHER) updates title/builder/editor/run/save/format; SPARQL builder emits full IRIs + `a`/property patterns and optional FILTER; CYPHER builder generates safe `MATCH (n:Label)-[r:REL]->(m:Label) RETURN ... LIMIT 100` from introspection labels/relationship identifiers with filters; race/loading/empty/error states use `useErrorPresentation`/`ErrorState` once; `SavedQueryLibrary.vue` emits `dialect` in its `load` event and `SPARQLPage.onLoadSavedQuery` switches the active language to the saved dialect before inserting the query; saved-query form exposes a `visibility` selector (`private`/`project`), `SPARQLPage.onSaveQuery` passes the chosen value instead of hardcoded `'private'`, and shared queries are marked; SPARQLPage loads project metadata via existing `getProject(projectId)` (`api/org.ts:338`) or `GET /projects/:id/visibility` to pass ontology name and visibility to the dialog with loading/error handling; microphone button opens `NlQueryOptInDialog` with ontology name, visibility, provider name, required confirmation checkbox (AC-3) and allow/cancel; allow stays disabled until the checkbox is checked; dialog skips when policy reports `external_provider=false`; session consent keyed by project+ontology and withdrawable; `useNlQueryConsent` calls `recordNlConsent` on Allow/Cancel/Withdraw; generated query inserted into editor without auto-run; max length 2000 enforced client-side; saved queries retain dialect.
  - Design contract: implement according to Phase 0 `design/gui-tree.yaml`; after creating new SFCs (`CypherBuilder.vue`, `NlQueryOptInDialog.vue`), run `pnpm --dir apps/services/frontend manifest:generate` to refresh `design/manifest.json`, add new organisms to `design/gui-tree.yaml`, then run `pnpm --dir apps/services/frontend design:validate` and commit the generated manifest with the contract.
  - Logging (verbose): UI events via `logUiEvent` (`query.language.changed`, `sparql.query.executed`, `cypher.query.executed`, `nl_query.opt_in`, `nl_query.withdrawn`, `nl_query.generated` with lengths/dialect only); errors via structured logger; no `console.log` leftovers.
  - Specs: `ADR-DES.SECURITY.nl-query-opt-in-mandate` → `specs/adr/ADR-DES.SECURITY.nl-query-opt-in-mandate.md`; `REQ-FR-ui.experience.sparql-gui-search` → `specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`; `US-browse.search.construct-sparql-query` → `specs/user-stories/US-browse.search.construct-sparql-query.feature`.
  - DoD: Task 4.1 unit tests green; `pnpm --dir apps/services/frontend test` targeted specs green; `pnpm --dir apps/services/frontend typecheck` and `design:validate` pass.

- [x] Task 4.4: Add provider selector and LLM-policy indicator (depends on Task 2.2, Task 4.3)
  - Files: new `apps/services/frontend/src/components/organisms/LlmPolicyIndicator.vue` (or existing query editor slot), `apps/services/frontend/src/components/organisms/NlQueryOptInDialog.vue`, `apps/services/frontend/src/pages/SPARQLPage.vue`, `apps/services/frontend/src/api/sparql.ts` (extend policy types and selected provider argument).
  - Deliverable: extend `GetQueryPolicy` client shape with providers list/default, ontology visibility, and external-LLM allowance; render a provider selector only when >1 external provider is allowed (hidden on-premise and for blocked ontologies), defaulting to tenant default and passing the selected provider to `/query/generate`; render the LLM-policy indicator (icon/color/tooltip matching visibility and provider) in the query AI area; cover AC-1–AC-6 for the Query UI with unit tests including on-premise hiding and accessibility contrast. M8 scope is the Query UI; applying the selector/indicator to NL→OWL and AI suggestions is explicitly deferred as a follow-up, so do not claim global AC-1 coverage for those surfaces in this milestone.
  - Logging (verbose): `logUiEvent('nl_query.provider.changed', {provider, external})`, indicator render state at debug; never log ontology content.
  - Specs: `REQ-FR-ui.experience.llm-selector` AC-1–AC-6 → `specs/fun-req/REQ-FR-ui.experience.llm-selector.yaml`; `REQ-FR-ui.experience.visibility-indicator` AC-1–AC-6 → `specs/fun-req/REQ-FR-ui.experience.visibility-indicator.yaml`.
  - DoD: unit tests for selector/indicator pass; `pnpm --dir apps/services/frontend typecheck` passes; design contract updated via `manifest:generate`/`design:validate` if new component added.

- [x] Task 4.5: Implement real graph rendering in QueryResultView
  - Files: `apps/services/frontend/src/components/organisms/QueryResultView.vue` and/or new `apps/services/frontend/src/components/organisms/QueryResultGraph.vue`, `apps/services/frontend/src/__tests__/sparql-builder-results.spec.ts`.
  - Deliverable: replace the current `<ul>` edge list with a real graph view for SPARQL/CYPHER results derived from columns/rows; reuse existing `GraphVisualization`/Vue Flow and design tokens. Define an adapter contract: map SPARQL `s/p/o` (and `subject/predicate/object`) and CYPHER relationship columns to `GraphNode`/`GraphEdge` (`apps/services/frontend/src/types/graph.ts`), show a table fallback for non-graph result sets, and support selection/highlight; table↔graph toggle must not re-run the query and must preserve export; keyboard/a11y labels.
  - Logging (verbose): `logUiEvent('query.results.view.changed', {view, rowCount})`; no result values in logs.
  - Specs: `US-query.results.unified-response` → `specs/user-stories/US-query.results.unified-response.feature`; `REQ-FR-ui.experience.sparql-gui-search` → `specs/fun-req/REQ-FR-ui.experience.sparql-gui-search.yaml`.
  - DoD: graph view tests pass (nodes/edges, toggle without re-execution, empty state); `pnpm --dir apps/services/frontend test` targeted specs pass; `design:validate` passes.

- [x] Task 4.6: Update Playwright query page object, mocks, and E2E specs
  - Files: `tests/e2e/pages/sparql.page.ts`, `tests/e2e/specs/gui/flows/sparql-builder.spec.ts`, `tests/e2e/specs/gui/flows/query-cypher-nl.spec.ts`, `tests/e2e/specs/api/rest/query-execution.spec.ts`.
  - Deliverable: page object supports language switch, builder fields, NL dialog, provider selector/policy indicator, table/graph; mocks use real gateway response contract (legacy array or normalized) and assert PREFIX SELECT, builder multi-pattern query, CYPHER execute, NL consent gate, consent-decision audit call, seeded saved-query dialect routing (`Class hierarchy` → SPARQL, `Organizations with departments` → `/api/v1/cypher`); existing read-only/mutation/export specs remain green.
  - Logging: E2E console assertions fail on unexpected error logs; no debug artifacts committed.
  - Specs: `US-browse.search.execute-sparql-query` → `specs/user-stories/US-browse.search.execute-sparql-query.feature`; `US-api.cypher.execute` → `specs/user-stories/US-api.cypher.execute.feature`.
  - DoD: updated Playwright specs pass against test stack or mocked fixtures as configured; no skipped M8 tests added.

**Phase 4 DoD:** Query UI passes unit, typecheck, design validation, and E2E specs; SPARQL/CYPHER/NL flows, real graph results, provider selector and LLM-policy indicator satisfy the spec acceptance criteria; no raw query text in logs. Commit the phase changes after these criteria pass using the message `feat(query-ui): add SPARQL/CYPHER switch, NL opt-in, unified results (KI-076, KI-106)`.

### Phase 5: Command palette and search UI (KI-078, KI-079)

**Spec clarification:** implements `KI-078` and `KI-079` from `specs/known-issues.md`; satisfies `US-browse.search.fulltext` (`specs/user-stories/US-browse.search.fulltext.feature`), `US-browse.search.command-palette` (`specs/user-stories/US-browse.search.command-palette.feature`), `US-a11y.search.fulltext-keyboard` (`specs/user-stories/US-a11y.search.fulltext-keyboard.feature`), and `REQ-FR-ui.experience.command-palette` AC-1–AC-5 (`specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`).

- [x] Task 5.1: Write failing palette and search UI tests
  - Files: `apps/services/frontend/src/__tests__/CommandPalette.spec.ts`, `.../SearchFlow.spec.ts` (extend), new `apps/services/frontend/src/__tests__/SearchPage.spec.ts` if absent, new `tests/e2e/specs/gui/flows/search-command-palette.spec.ts`, `tests/e2e/pages/search.page.ts` if needed.
  - Read `useCommandPalette.ts`, `CommandPalette.vue`, `SearchPage.vue`, `api/search.ts` first.
  - Cases: on `/dashboard/home` project commands are absent/disabled with explanation; on `/project/:id/*` commands execute their real action/route; entering `zzzz` yields empty state and no stale 9-item list; `event` returns only matching items; scope tabs map `classes`/`properties`/`individuals`/`comments` to the correct API scope/parameters; `/search?q=event` renders inline results with accessible name/result count and does not open the global palette (`palette.isOpen` remains `false`); inline results are clickable and keyboard-activatable (Enter) to their target route; keyboard Arrow/Enter/Escape/focus restoration still pass; screen reader count announced.
  - BDD naming and `// Validates:` annotations; no sleeps.
  - Logging: assert `logUiEvent('ui.command-palette', ...)` actions and no raw query logging.
  - Specs: `KI-078`/`KI-079` → `specs/known-issues.md`; `US-a11y.search.fulltext-keyboard` → `specs/user-stories/US-a11y.search.fulltext-keyboard.feature`.
  - DoD: new tests fail (RED) against current palette/search behavior.

- [x] Task 5.2: Implement palette gating, scoped search, and inline search page
  - Files: `apps/services/frontend/src/composables/useCommandPalette.ts`, `apps/services/frontend/src/components/organisms/CommandPalette.vue`, `apps/services/frontend/src/pages/SearchPage.vue`, `apps/services/frontend/src/api/search.ts`.
  - Deliverable: derive `isProjectContext` from route params/path (`/project/:id/*`); project commands are hidden or disabled with an explanation outside project context; `COMMAND_SCOPES` covers REQ F3 scopes including comments and maps `classes`/`properties`/`individuals`/`comments` to backend `scope`/query parameters; `searchGlobal` sends `scope`, `project_id`, qualifiers `is_open`/`author`/`branch`; client defensively rejects stale/unfiltered responses; change `SearchPage.vue` `applyInitialQuery`/watch to always render the inline search form and results and remove the current `palette.openPalette(initial)` auto-open when the palette is mounted; make inline result rows clickable/Enter-activatable to their `route` (entity/MR/commit/comment) with accessible button semantics; `/search?q=` shows loading/empty/error/data with result count announced via `aria-live`; palette keyboard/focus behavior preserved.
  - Logging (verbose): `logUiEvent('ui.command-palette', {action, scope, resultCount})`, search error logs with mapped code; no query text in logs.
  - Specs: `REQ-FR-ui.experience.command-palette` AC-1–AC-5 → `specs/fun-req/REQ-FR-ui.experience.command-palette.yaml`; `US-browse.search.command-palette` → `specs/user-stories/US-browse.search.command-palette.feature`.
  - DoD: Task 5.1 tests green; updated existing `CommandPalette.spec.ts` passes; `pnpm --dir apps/services/frontend typecheck` passes.

- [x] Task 5.3: Update Playwright search/palette E2E specs and mocks
  - Files: `tests/e2e/specs/gui/flows/search-command-palette.spec.ts` (new), `tests/e2e/pages/search.page.ts` (new if needed), existing search specs if present.
  - Deliverable: E2E covers Ctrl+K on dashboard vs project route, filtered results and empty state, scope switching, `/search?q=` inline flow, keyboard navigation and focus return.
  - Logging: assert no unexpected console errors; no sleeps.
  - Specs: `US-browse.search.command-palette` → `specs/user-stories/US-browse.search.command-palette.feature`; `US-a11y.search.fulltext-keyboard` → `specs/user-stories/US-a11y.search.fulltext-keyboard.feature`.
  - DoD: new E2E specs pass (mocked or live test stack); no skipped M8 tests added.

**Phase 5 DoD:** Palette filters results, hides/explains unavailable project commands, and `/search` works inline with accessible keyboard flow. Commit the phase changes after these criteria pass using the message `fix(search-ui): gate palette commands and wire scoped search (KI-078, KI-079)`.

### Phase 6: Integration closure — OpenAPI, docs, specs registry, traceability, verification

**Spec clarification:** verifies all M8 acceptance criteria against `specs/user-stories/US-browse.search.construct-sparql-query.feature`, `US-browse.search.execute-sparql-query.feature`, `US-browse.search.export-sparql-results.feature`, `US-browse.search.save-sparql-query.feature`, `US-query.results.unified-response.feature`, `US-query.introspection.load-schema.feature`, `US-api.sparql.execute.feature`, `US-api.cypher.execute.feature`, `REQ-FR-ui.experience.command-palette.yaml`, `REQ-FR-ui.experience.sparql-gui-search.yaml`, `REQ-FR-api.contract.cypher-query-language.yaml`, `REQ-FR-docs.content.user-guide-sparql-gui.yaml` (`specs/fun-req/REQ-FR-docs.content.user-guide-sparql-gui.yaml`), and `REQ-FR-api.contract.query-export-api.yaml`.

- [ ] Task 6.1: Update OpenAPI contract and user/integrator documentation
  - Files: `apps/services/api-gateway/docs/openapi.json`, `apps/services/api-gateway/openapi_contract_test.go`, `docs/antora/user-guide/modules/ROOT/pages/query-abox-and-collaboration.adoc`, `docs/antora/integrator-guide/modules/ROOT/pages/api-reference.adoc`, and `docs/antora/user-guide/modules/ROOT/pages/ontology-editing.adoc` only if query entry points are described there.
  - Deliverable: document `/api/v1/projects/{id}/query/nl-policy`, `POST /api/v1/projects/{id}/query/generate`, `POST /api/v1/projects/{id}/query/nl-consent`, PREFIX/BGP support and response contract for `/sparql` and `/cypher` (including `execution_time_ms`), and `/search` scopes/qualifiers; update contract test path list/schema assertions; document SPARQL/CYPHER modes, NL opt-in and privacy warning, provider selector/LLM-policy indicator, saved queries/visibility sharing, export formats, graph results, and palette/global search behavior.
  - Logging: static docs/OpenAPI; record `go test ./... -run TestOpenAPI` output.
  - Specs: `REQ-FR-api.contract.query-export-api` → `specs/fun-req/REQ-FR-api.contract.query-export-api.yaml`; `REQ-FR-docs.content.user-guide-sparql-gui` → `specs/fun-req/REQ-FR-docs.content.user-guide-sparql-gui.yaml`.
  - DoD: OpenAPI contract tests pass; documentation builds or link checks pass; all documented paths match `routes.go`.

- [ ] Task 6.2: Update `specs/known-issues.md` and `specs/traceability.yaml`, regenerate indexes
  - Files: `specs/known-issues.md`, `specs/traceability.yaml`, generated `specs/manifest.json`, `specs/index/*`.
  - Deliverable:
    - Mark `KI-076`, `KI-078`, `KI-079`, `KI-106` as `fixed` with date, evidence files/tests, and updated "Актуализация" notes; keep all other KIs unchanged.
    - Update traceability.yaml: add `vdo:TestSuite` entry for each new test file and `vdo:validates` triples for every `// Validates:` annotation; remove stale triples for renamed/deleted tests.
    - Run the required spec validators/indexers: `python3 scripts/ci/build_manifest.py`, `python3 scripts/ci/build_index.py`, `python3 scripts/ci/validate_yaml.py`, `python3 scripts/ci/validate_markdown.py`.
  - Logging: static artifacts; capture validator output in final report; no `.tmp` left in worktree.
  - Specs: `KI-076`/`KI-078`/`KI-079`/`KI-106` → `specs/known-issues.md`; `US-query.results.unified-response` → `specs/user-stories/US-query.results.unified-response.feature`.
  - DoD: all four spec validators/indexers pass; `specs/manifest.json` and `specs/index/` are regenerated and committed with the submodule update; no unrelated KI status changed.

- [ ] Task 6.3: Run full M8 verification and test-quality gate
  - Files: no production changes expected; update plan/verification notes only if a regression is fixed.
  - Deliverable:
    - Go: `go test ./...` in `apps/services/api-gateway`, `apps/services/auth-service`, `apps/services/ai-orchestration-service`.
    - Rust: `cargo test --lib` in `apps/services/ontology-service` and `apps/services/versioning-service`.
    - Frontend: `pnpm --dir apps/services/frontend test`, `pnpm --dir apps/services/frontend typecheck`, `pnpm --dir apps/services/frontend lint:ci`, `pnpm --dir apps/services/frontend design:validate`.
    - E2E: updated Playwright specs for query and search (`tests/e2e/specs/gui/flows/sparql-builder.spec.ts`, `query-cypher-nl.spec.ts`, `search-command-palette.spec.ts`, `tests/e2e/specs/api/rest/query-execution.spec.ts`) against the configured test stack or mocked fixtures.
    - TQS gate: all new/modified test files meet TQS ≥ bronze (6.0), no B1–B7 anti-patterns; every requirement test has `// Validates:` annotations; P0/P1 requirement coverage has no orphan gaps for M8 scope.
    - Specs: rerun `tools/scripts/specs-validate.sh --fast` if available; confirm no drift.
  - Logging: collect command outputs and exit codes; no silent skips; report failures with file/line.
  - Specs: all M8 artifacts listed in Phase 6 clarification.
  - DoD: every command passes; only pre-existing unrelated failures may remain and must be named explicitly; verification evidence is recorded in the final response.

**Phase 6 DoD:** OpenAPI and docs are updated; `specs/known-issues.md` moves the four M8 KIs to `fixed`; `specs/traceability.yaml` and indexes are regenerated; full targeted verification and TQS gate pass. Commit the phase changes after these criteria pass using the message `docs(specs): close M8 known issues and update traceability`.

## Acceptance Criteria
- [ ] All targeted tests pass: `go test ./...` in `api-gateway`, `auth-service`, `ai-orchestration-service`; `cargo test --lib` in `ontology-service` and `versioning-service`; `pnpm --dir apps/services/frontend test`; updated Playwright query/search specs; `make proto-lint`.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0) for all new/modified test files; no B1–B7 anti-patterns (`.ai-factory/rules/test-quality.md`).
- [ ] Every requirement test has a `// Validates: ...` annotation and matching `vdo:validates` triple in `specs/traceability.yaml`.
- [ ] `specs/known-issues.md` marks KI-076, KI-078, KI-079, KI-106 as `fixed` with evidence; other KIs unchanged.
- [ ] `specs/manifest.json` and `specs/index/` regenerated; `build_manifest.py --check`, `build_index.py --check`, `validate_yaml.py`, `validate_markdown.py` pass.
- [ ] `pnpm --dir apps/services/frontend design:validate` passes.
- [ ] NL-query consent and length-limit negative tests use real HTTP requests and prove missing consent / oversized query / cross-project access are rejected before AI or query execution.
- [ ] OpenAPI contract tests pass; documentation updated; no M8 tests skipped.
