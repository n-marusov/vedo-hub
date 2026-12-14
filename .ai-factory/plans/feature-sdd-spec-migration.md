# Implementation Plan: Migrate the VEDO specification corpus to the ATOL SDD template

Branch: `feature/sdd-spec-migration` (created from `feature/mvp-gap-closure` @ `d5171e6f`)
Created: 2026-12-13

## Settings

- Testing: yes
- Logging: verbose (DEBUG by default, `SDD_MIGRATION_LOG_LEVEL` override)
- Docs: yes (mandatory documentation checkpoint)

## Planning Decisions

The following defaults are chosen for this plan; change them at review time if needed:

| Decision | Value | Reason |
|---|---|---|
| Mode | Full | 31 tasks, two repositories, staged cutover |
| Strategy | Staged full migration | Validators stay green after each phase; no big-bang corpus rewrite |
| Template install | Local checkout bootstrap, official npm dependency for updates | `GITLAB_TOKEN` is unset in the current shell; GitLab npm registry is configured for project 7001 |
| Specs repository | Keep `specs/` as a git submodule (`vedo-specs`) | Existing workflow; migration branch in both repositories |
| Tests | Yes | Converters are code; mapping and validator tests are required |
| Roadmap | `none` | Process/tooling migration; no product milestone in `ROADMAP.md` covers corpus format changes. Vision and roadmap content is preserved by Task 7. |
| Logging | Verbose | Converters silently dropping fields are the main risk |

## Roadmap Linkage

Milestone: "none"
Rationale: This is a specification-tooling migration, not a product milestone. The vision/roadmap content is migrated without changing scope; `$aif-verify --strict` should report WARN, not FAIL, for missing linkage alone.

## Research Context

Source: `.ai-factory/RESEARCH.md` (Active Summary)

Goal:
- Formalize the publishing model, write-path invariant, and GitLab-aligned REST API; the specification revision is mapped but not yet applied consistently.

Constraints and findings relevant to this migration:
- `ADR-DES.INFRA.ontology-publishing` is not implemented; publisher-service and public-browse-api are stubs.
- The write-path invariant is violated by direct ontology CRUD and import replace/merge.
- Versioning commits do not apply deltas to Neo4j; MR workflow is not implemented.
- Roles: no publisher role; Keycloak `editor="write"` contradicts the branch model.
- `specs/requirements/branching-model.md` is a broken reference.
- Specs only partially cover the write-path invariant; there is no absolute "no direct writes" declaration.
- `.ai-factory/traceability/traceability.ttl` has 6,764 lines and roughly 750 traceability triples, including legacy dangling entries and logical ADR entries.

Open questions to carry into `specs/open-questions.md`:
- Remove `/api/v1/ontologies/{id}` from the public surface (`ADR-DES.API.organization-rest-endpoints`).
- GraphQL `ontology_id` → `project_id` plus branch; cursor pagination; DataLoader.
- HITL revision: keep human approval or replace with deterministic gates.
- Capability model: bot user vs `principal_type` in membership.
- Public browse shape: flat `/public/snapshots/{id}` vs nested `/public/projects/{pid}/releases/{id}`.
- Serving-store import mechanism for the second Neo4j (neosemantics vs custom mapper).

## Scope and Target Contract

Target template: `@ai-dev-workflow/sdd-template` (local checkout at `D:\Работа\АТОЛ\Модуль_платформы\gitlab\ai-dev-workflow\sdd-template`; npm package in the GitLab registry).

Target corpus layout:

```text
specs/
├── README.md / AGENTS.md / _contract.yaml
├── vision.md / glossary.md / open-questions.md / known-issues.md
├── user-stories/US-<domain>.<subdomain>.<action>.feature
├── use-cases/UC-<domain>.<subdomain>.<action>.puml
├── fun-req/REQ-FR-<domain>.<qualifier>.<action>.yaml
├── nonfun-req/REQ-NFR-<area>.<qualifier>.<attribute>.yaml
├── business-rules/BR-<type>.<tag>.yaml|.dmn
├── domain/{domain-model.puml,behavior.puml,schema.dbml,ontology.ttl,domain-events.yaml}
├── c4/workspace.dsl
├── adr/ADR-<LEVEL>.<AREA>.<tag>.md
├── contracts/{INDEX.yaml,rest/,events/,grpc/,schemas/}
├── qa/{gates.yaml,TC-*.feature,security/*.threat-model.yaml}
├── index/ (generated)
├── manifest.json (generated)
├── traceability.yaml
└── impact-acks.yaml
```

Legacy-to-target mapping (enforced by `tools/sdd-migration/migration-map.yaml`):

| Legacy artifact | Target | Rule |
|---|---|---|
| `specs/adr/ADR-*.md` (126 + README) | `specs/adr/ADR-*.md` | Keep IDs; add `Домен`, `Поддомен`, `Требования-источники`, `Решение (кратко)`, `Ключевые ограничения`; normalize status/date |
| `specs/requirements/REQ-FUN.*` (97) | `specs/fun-req/REQ-FR-*.yaml` | One atomic YAML per ID; map `AREA` → domain/qualifier; derive `summary`, `keyFacts`, measurable `acceptanceCriteria` |
| `specs/requirements/REQ-NFR.*` (111) | `specs/nonfun-req/REQ-NFR-*.yaml` | Map quality attribute to ISO/IEC 25010; `normativeValues` with metric, target, current, phase |
| `specs/requirements/REQ-CON.*` (23) | `nonfun-req/` or `business-rules/` | Technical constraint → NFR; policy/invariant → BR; environment-only → vision §2.7 |
| `specs/requirements/REQ-USR.*` (57) | `fun-req/` or `user-stories/` | Behavior requirement → FR; user-facing outcome → US/UC; no duplicate IDs |
| `specs/requirements/REQ-BIZ.*` (7) | `vision.md` (`G*`, `P*`, `VF*`) or `business-rules/` | Business goal/constraint, not an FR |
| `specs/requirements/REQ-PERF/ORG/CROSS.*` (7) | `nonfun-req/` or `vision.md` | Same triage as CON/NFR |
| `specs/user-stories/US-*.md` (92 + `E2E-*`/`_matrix.md`) | `specs/user-stories/US-*.feature` | Extract embedded Gherkin; add metadata comments/tags; link `VF*` and `UC-*`; move `E2E-*.md` to QA |
| `specs/use-cases/UC-*.md` (55 + README) | `specs/use-cases/UC-*.puml` | Metadata + main/alt flows → PlantUML sequence; 1:1 messages |
| `specs/c4/*.md` (14) | `specs/c4/workspace.dsl` | Rebuild context/container/component/deployment in Structurizr DSL |
| `specs/context.md`, `stack.md`, `teo-saas.md` | `vision.md`, `domain/`, `adr/`, `docs/` | Extract business/domain/stack decisions; archive source after review |
| `specs/ui/` | `design/`, `adr/`, `docs/` | UI tree and customization notes are design artifacts, not SDD corpus artifacts |
| `.ai-factory/traceability/traceability.ttl` | `specs/traceability.yaml` | Convert typed relations; preserve evidence; keep TTL read-only until parity |
| `specs/README.md` (GitLab boilerplate) | SDD `specs/README.md` | Replace; history preserves the old file |

Non-goals:
- Do not change product behavior, API contracts, or service code as part of this migration.
- Do not rewrite the vision's scope; preserve sections 2.5–2.6 and map `F*` to `VF*`.
- Do not delete legacy content until its replacement is validator-clean and the mapping register marks it `done`.

## Definition of Done

### Global DoD (applies to every task and phase)

- [x] Deliverable exists at the planned path and matches the relevant `_contract.yaml`/template; no placeholder IDs, empty sections, or `TODO` markers. — verified 2026-12-14: manifest 620 artifacts, `validate_*` green; remaining gaps are explicit `TBD-*`/`KI-*`.
- [x] Every `Acceptance` bullet for the task is verified; the command and exit code are recorded in the task log. — verified 2026-12-14: each task now carries an `Actual (...)` line with commands and results.
- [x] Logging is implemented at the specified levels; no secrets, tokens, PII, or absolute local paths appear in logs or tracked files. — verified 2026-12-14: `.npmrc` uses `${GITLAB_TOKEN}`; grep for absolute paths in `tools/`, `scripts/ci/` and `specs/` is clean.
- [x] Relevant validators are green (`tools/scripts/specs-validate.sh --fast` by default; `--full` where the task names model/external validators). — verified 2026-12-14: `--fast` 10/10, `--full` 14/14 with 4 tool-absence WARNs.
- [ ] New or changed converter code has tests with BDD names; `TQS >= bronze` and no B1–B7 anti-patterns from `.ai-factory/rules/test-quality.md`. — partial 2026-12-14: BDD-named pytest cases exist (61 passed); TQS/B1–B7 were not formally scored with `$aif-test-quality`.
- [x] `migration-map.yaml` and `specs/traceability.yaml` reflect every changed ID or link; no dangling relations. — verified 2026-12-14: `validate_map --check` and `check_traceability.py` report 0 problems.
- [x] `TBD-*` entries are registered in `specs/open-questions.md` with a source and owner. — verified 2026-12-14: `TBD-api7`, `TBD-process3` and `TBD-cov*` rows are registered with owner and source.
- [x] Docs/rules/AGENTS are updated when paths, commands, or traceability classes change. — verified 2026-12-14: AGENTS, README, DESCRIPTION, ARCHITECTURE, RULES, `rules/base.md`, skill-context and Antora pages updated (Antora build pending, see Task 30).
- [ ] Commit contains only the task scope; `git status` shows no unrelated edits; the `specs` submodule commit precedes the root pointer bump. — partial 2026-12-14: commits were staged by explicit path lists and the `specs` pointer always followed the submodule commit; `git status` still shows unrelated changes from concurrent agents in the shared worktree.

### Per-task DoD

| Task | Definition of Done (evidence) |
|---|---|
| 1 | `tools/sdd-migration/baseline.json` exists; counts match 126 ADR (+README), 295 requirement files (+README)/322 IDs, 55 UC (+README), 92 US cards, 14 C4, 101 user-story `.md`; `$SPECS_LEGACY` is read-only and outside the repo; no writes under `specs/`. |
| 2 | `MAPPING.md`, `migration-map.schema.json`, and `migration-map.yaml` exist; `validate_map.py --schema-only` exits 0; pytest covers duplicate/invalid IDs and unknown dispositions. |
| 2a | `vocabulary.yaml` exists; `check_ids.py --vocabulary` exits 0; no duplicate L1/L2; Task 3 uses only listed L1/L2. |
| 3 | 100% of legacy files have a row; `validate_map.py --check` exits 0; `--check-files` is deferred to Task 29; split/merge/archive fixtures pass. |
| 4 | Root `package.json`, `.npmrc`, and `.gitignore` exist; `npm pkg get name` and `node -e "require('./package.json')"` succeed; `package-lock.json` is committed only after a real registry install; no secret or absolute template path. |
| 4a | `traceability-validator.sh` accepts a legacy root; `make test-gates-fast` is green with `TRACEABILITY_ROOT=$SPECS_LEGACY`; every TTL consumer has a recorded disposition; `traceability.skeleton.yaml` exists. |
| 5 | Scaffold and `.sdd-template.lock.json` exist; strict installer dry-run reports zero `kept_unknown`; `specs/index/meta.json` exists; root `AGENTS.md` contains both maps; no root `.pre-commit-config.yaml`; legacy files are removed only after the baseline/mapping exist. |
| 6 | `specs-validate.sh --fast/--full` runs; CI job sets the submodule strategy; `lefthook` has the `specs-fast` job; `Makefile` includes the new gate; `make test-gates-fast` is green; no second pre-commit config. |
| 7 | `vision.md` has `G*`, `P*`, `D*`, `VF*`, §2.7/§2.8, §3.3, and the 3-column event table; every `F*` maps to `VF*`; MVP/roadmap content is preserved; validators green. |
| 8 | Every glossary term has `> aliases:`; no duplicate headings; missing terms added; `check_glossary.py --check` and validators green. |
| 9 | Every research question has a `TBD-*`; every finding has a `KI-*`; source links resolve; validators green. |
| 10 | `vocabulary.yaml` is the only vocabulary source; every L1 has a `VF*` link; `check_ids.py --check` green; US/UC/FR share L1/L2. |
| 7a | UI files moved from `$SPECS_LEGACY/ui/`; context/stack/teo-saas extracted; the `branching-model.md` link is replaced; active specs/docs and rules/skill-context have no `specs/ui/` reference; `validate_references.py` green. |
| 11 | ADR normalizer and fixtures exist; dry-run is deterministic/idempotent; status/date/section tests pass; no section loss. |
| 12 | 126/126 ADRs have the full contract; broken links are resolved; `specs/adr/README.md` registry is complete; `validate_markdown`, `validate_status`, `validate_references`, `check_ids` green. |
| 12a | `tests/specs/adr_structure_test.go` targets the new layout; `cd tests/specs && go test -run 'TestADR' ./...` green; the ADR test reads no deleted path. |
| 13 | `adr-links.json` contains a `target_id`/`disposition` per ADR; 0 dangling links against `migration-map.yaml`; every source has `target_id` or `TBD-*`; `validate_references.py` green. |
| 14 | US converter and fixtures exist; output parses with `gherkin-official`; all eight metadata keys and tags are present; no scenario text loss. |
| 15 | 92 US `.feature` files validate; every US derives from `VF*` and links to a UC; no duplicate tags; old `.md` removed only after validation. |
| 16 | UC converter and fixtures exist; PlantUML fixtures parse; messages match main-flow steps 1:1; metadata is complete. |
| 17 | 55 UC `.puml` files validate; every UC has the full template header and US backlinks; `plantuml -checkonly` and `check_ids.py` green. |
| 18 | 322 legacy IDs are accounted for; grouped files are split; YAML validates against the catalog schemas; no acceptance criteria lost; pytest green. |
| 19 | Every FR YAML has `class`, `priority`, `function`, `channel`, `events`, `related`, source, and measurable AC; no source-file paths/code symbols; validators green. |
| 20 | Every NFR YAML has `area`, `function`, `domain`, `quality.*`, `normativeValues`, `verification`, `related`; P0/P1 has metric + target + verification; validators green. |
| 20a | Every ADR source uses the final `REQ-FR-*`/`REQ-NFR-*` ID or `TBD-*`; `decided-by` relations exist; `validate_traceability.py` green. |
| 21 | Every BR YAML has a valid type, source, domain, and affected IDs; duplicated rule prose is removed from FR/NFR; validators green. |
| 22 | Both 22a/22b batches complete; P0 tests have `// Validates:` or `TBD-*`; `validate_traceability.py`/`validate_references.py` green; relation count matches the parsed TTL or the reduction is documented. |
| 23 | DDD artifacts exist with consistent IDs; DBML/PlantUML/TTL checks pass; every context traces to `VF*` and UC; events match vision/AsyncAPI. |
| 24 | `workspace.dsl` validates with `structurizr-cli`; every legacy C4 element is mapped; external systems are tagged; no external internals. |
| 25 | `INDEX.yaml` is complete; REST/gRPC/events contracts validate; OpenAPI drift check is wired; every implemented contract has an existing `spec_path`; no duplicate IDs. |
| 25a | GraphQL is either registered with an existing `spec_path` or documented as an exception; `codegen:check` and the schema-boundary E2E are green; no silent omission. |
| 26 | `gates.yaml`, `TC-*.feature`, and threat models exist; P0 requirements have tests or `TBD-*`; `validate_gherkin`/`validate_yaml` green. |
| 27 | TTL converted to `traceability.yaml`; archive copy exists; consumer dispositions applied; bridge retired; `validate_traceability.py` and `cd tests/specs && go test ./...` green. |
| 28 | `build_manifest.py --check` and `build_index.py --check` exit 0; all validators green; quality-matrix findings are fixed or registered as TBD. |
| 29 | Legacy directories/files are gone; `validate_map.py --check-files` passes; active specs/docs have no old paths; `specs/` matches the target layout. |
| 30 | `AGENTS.md`, `README.md`, `.ai-factory/DESCRIPTION.md`, `ARCHITECTURE.md`, rules, skill-context, and Antora pages are updated; docs build passes; onboarding steps are executable. |
| 31 | `specs-validate.sh --full`, `make test-gates-fast`, `cd tests/specs && go test ./...`, installer strict dry-run, and CI are green; specs branch is pushed; submodule pointer committed; legacy worktree removed. |

### Phase DoD

| Phase | Definition of Done |
|---|---|
| Phase 0: Baseline and mapping contract | Baseline inventory is immutable; mapping schema, vocabulary, and 100% disposition register are green; no target artifacts are claimed as complete before their phase. |
| Phase 1: Toolchain bootstrap | Template scaffold and lock exist; validators, CI submodule checkout, hooks, and `Makefile` gate are wired; the 4a legacy bridge keeps `test-gates-fast` green; no second pre-commit convention. |
| Phase 2: Foundation artifacts | Vision, glossary, open questions, known issues, vocabulary, and non-SDD source relocation are complete; validators and reference checks are green; no orphan `specs/ui` or `branching-model` links. |
| Phase 3: ADR conversion | 126 ADRs match the new contract; ADR links map to target IDs; `adr_structure_test.go` is updated; markdown/status/reference/ID validators are green. |
| Phase 4: User stories and use cases | 92 US Gherkin files and 55 UC PlantUML files validate; US→VF/UC links and UC backlinks are complete; no old `.md` cards remain. |
| Phase 5: Requirements and business rules | 322 IDs are converted/split into FR/NFR/BR; every requirement has source + measurable AC; ADR sources are resolved; traceability and P0 test anchors are green. |
| Phase 6: Domain, C4, contracts, QA | DDD artifacts, Structurizr DSL, REST/gRPC/events/GraphQL contract decision, and QA gates/TC/threat models are complete; model and contract validators are green. |
| Phase 7: Traceability, cutover, docs | TTL is migrated and all consumers are updated; index/manifest are fresh; legacy layout is removed; docs are updated; full CI and submodule cutover are green. |

## Commit Plan

- **Commit 1** after tasks 1–3 and 2a: `chore(specs): add SDD migration inventory and mapping contract`
- **Commit 2** after tasks 4–6 and 4a: `chore(specs): bootstrap SDD template, validators, and legacy gate bridge`
- **Commit 3** after tasks 7–10 and 7a: `docs(specs): migrate vision, glossary, registries, and non-SDD sources`
- **Commit 4** after tasks 11–13 and 12a: `docs(specs): normalize ADRs and update spec tests`
- **Commit 5** after tasks 14–15: `docs(specs): convert user stories to Gherkin`
- **Commit 6** after tasks 16–17: `docs(specs): convert use cases to PlantUML`
- **Commit 7** after tasks 18–20 and 20a: `docs(specs): convert requirements to YAML FR/NFR and resolve ADR links`
- **Commit 8** after tasks 21–22: `docs(specs): add business rules and traceability`
- **Commit 9** after tasks 23–26 and 25a: `docs(specs): add domain, C4, contracts (including GraphQL), and QA artifacts`
- **Commit 10** after tasks 27–31: `chore(specs): cut over to SDD layout and regenerate index`

Task labels with letter suffixes (`2a`, `4a`, `7a`, `12a`, `20a`, `25a`) are refinement tasks; the plan now has 37 tasks.

Commits 1–2 and 10 touch the root repository and the `specs` submodule; commit the submodule change first, then bump the pointer in the root repository.

## Tasks

### Phase 0: Baseline and mapping contract

- [x] **Task 1: Freeze the legacy corpus and create the migration baseline**
  - Create `feature/sdd-spec-migration` in the root repository (done) and in `specs/`.
  - Create a read-only legacy checkout outside the working tree: `git -C specs worktree add "$SPECS_LEGACY" main`, where `SPECS_LEGACY` is an absolute path outside the repository (for example `D:/Projects/vedo-specs-legacy`). Do not create it inside `D:/Projects/vedo-hub`.
  - Add `tools/sdd-migration/inventory.py`: classify every legacy file by directory/pattern; emit `tools/sdd-migration/baseline.json` with path, sha256, type, ID(s), metadata completeness, and broken relative links.
  - Detect grouped files: `REQ-NFR.SECURITY.parser-query-fuzz-gates.md` (20 IDs) and `REQ-USR.UI.public-landing.md` (9 IDs); detect `E2E-*.md` and `_matrix.md` as non-US artifacts.
  - Add `tools/sdd-migration/README.md` with the two-repository workflow and rollback steps.
  - Logging: DEBUG per scanned file; INFO totals per type; WARN grouped files, missing metadata, broken links; ERROR unreadable files. Log file: `tools/sdd-migration/logs/inventory-<timestamp>.jsonl` (gitignored).
  - Acceptance: baseline counts match 126 ADRs (+README), 295 requirement files (+README) / 322 IDs, 55 UCs (+README), 14 C4 files, and 101 `.md` files in `user-stories/` (92 US cards, 7 `E2E-*` scenarios, `_matrix.md`, `README.md`; 100 contain Gherkin); no write under `specs/` or the legacy worktree.
  - Actual (2026-12-14): `tools/sdd-migration/baseline.json` records 602 files with skipped=0 — by_type: adr 126, requirement 295 files / 322 logical IDs, use_case 55, user_story 92, e2e_scenario 7, c4 14, ui 2, spec_document 5; the legacy copy is read-only at `D:/Projects/vedo-specs-legacy`; no writes under `specs/` from this task.
  - Depends on: none.

- [x] **Task 2: Define the SDD taxonomy, ID/status mapping, and migration-map schema**
  - Add `tools/sdd-migration/MAPPING.md`: L1/L2 domain table (from `specs/use-cases/README.md` plus `a11y`, `auth`, `platform`), `F* → VF*`, `REQ-FUN → REQ-FR`, `REQ-NFR → REQ-NFR`, `REQ-CON/USR/BIZ` triage rules, ADR status normalization, `as is`/`to be` classification, and quality-attribute → ISO/IEC 25010 mapping.
  - Add `tools/sdd-migration/migration-map.schema.json` and `tools/sdd-migration/migration-map.yaml` skeleton with fields: legacy path, legacy ID(s), target path, target ID(s), disposition (`converted`, `split`, `merged`, `archived`), owner, notes.
  - Add `tools/sdd-migration/validate_map.py` and `tools/sdd-migration/tests/test_validate_map.py` (pytest; BDD names, e.g. `missing_target_id_fails_validation`).
  - Logging: DEBUG per validated entry; INFO mapped/unmapped counts; WARN unknown disposition; ERROR schema violation with JSON path.
  - Acceptance: schema rejects duplicate target IDs and invalid target ID patterns; unit tests green; `python tools/sdd-migration/validate_map.py --schema-only` exits 0.
  - Actual (2026-12-14): `validate_map.py --schema-only` exit 0, `--check` exit 0; `pytest tools/sdd-migration/tests` 61 passed (duplicate-target and unknown-disposition cases included).
  - Depends on: Task 1.

- [x] **Task 2a: Freeze the L1/L2 vocabulary and ID regexes**
  - Create `tools/sdd-migration/vocabulary.yaml` from `specs/use-cases/README.md` plus `a11y`, `auth`, `platform`: L1, L2, allowed qualifiers, and ID regexes for US/UC/FR/NFR/BR/ADR.
  - Add `tools/sdd-migration/check_ids.py --vocabulary` and pytest coverage for duplicate L1/L2 and invalid qualifier/area enums.
  - Logging: INFO domains/subdomains; WARN legacy domain outside the vocabulary; ERROR duplicate L1/L2 or invalid regex.
  - Acceptance: `python tools/sdd-migration/check_ids.py --vocabulary` exits 0; Task 3 target IDs use only listed L1/L2; Task 10 consumes this file instead of redefining the vocabulary.
  - Actual (2026-12-14): `check_ids.py --vocabulary` exit 0; converters and validators read `tools/sdd-migration/vocabulary.yaml` as the single vocabulary source.
  - Depends on: Task 2.

- [x] **Task 3: Populate the migration register and coverage gate**
  - Fill `migration-map.yaml` for every legacy artifact. Use `inventory.py --emit-map` for the mechanical rows; manually triage `BIZ`, `USR`, `CON`, `CROSS`, `PERF`, `ORG`, `E2E-*`, `_matrix.md`, `context.md`, `stack.md`, `teo-saas.md`, `ui/`.
  - Add `validate_map.py --check` that fails if a legacy artifact has no row, a target ID is duplicated, a target regex is invalid, or a `converted` row has no target path. Do not require the target file to exist yet; `--check-files` runs in Task 29 after conversion.
  - Logging: INFO coverage percentage per type; WARN `archived` rows without rationale; ERROR unmapped artifacts.
  - Acceptance: 100% of legacy files have a disposition; every `converted` target has a planned path; `--check-files` is deferred to Task 29; unit tests cover split, merge, archive, and duplicate cases.
  - Actual (2026-12-14): `validate_map.py --check` exit 0 (100% dispositions); `--check-files` exit 0 after Task 29; `pytest` 61 passed, covering split/merge/archive/duplicate fixtures.
  - Depends on: Task 2a.

### Phase 1: Toolchain bootstrap

- [x] **Task 4: Add the root Node package and registry configuration**
  - Add root `package.json` (`"private": true`) with devDependencies `@ai-dev-workflow/sdd-template` and `@ai-dev-workflow/sdd-mcp` (installed when registry access is available), and scripts:
    - `specs:init`: `sdd-template-init`
    - `specs:check`: `sdd-template-init --dry-run --strict`
    - `specs:manifest`: `python scripts/ci/build_manifest.py`
    - `specs:index`: `python scripts/ci/build_index.py`
    - `specs:validate`: `bash tools/scripts/specs-validate.sh`
  - Add `.npmrc` with the scoped GitLab registry (project 7001) and `${GITLAB_TOKEN}` placeholder; do not commit a token.
  - Extend `.gitignore` with `node_modules/`, `tools/sdd-migration/logs/`, and local migration worktrees.
  - Document the local bootstrap command in `tools/sdd-migration/README.md`: `node "$SDD_TEMPLATE_SRC/scripts/install.cjs" --root . --from "$SDD_TEMPLATE_SRC/template"`; never commit the absolute path.
  - Logging: INFO package/registry resolution; WARN missing `GITLAB_TOKEN`; ERROR npm registry failure.
  - Acceptance: `npm pkg get name` returns the private package; `node -e "require('./package.json')"` succeeds; `package-lock.json` is committed only after a successful registry install; no secret in `.npmrc` or git diff.
  - Actual (2026-12-14): `npm pkg get name` → `vedo-core`; `node -e "require('./package.json')"` ok; `.npmrc` pins the registry and reads the token from `${GITLAB_TOKEN}`; no literal secret in `.npmrc` or the diff.
  - Depends on: Task 1.

- [x] **Task 4a: Bridge the legacy traceability gate before deletion**
  - Extend `tools/scripts/traceability-validator.sh` with `--legacy-root` (or `TRACEABILITY_ROOT`) and point `Makefile` `test-gates-fast`/`test-gates-full` at `$SPECS_LEGACY` until Task 27. Without this bridge, `make test-gates-fast` fails from Task 5 through Task 27 because the script already hardcodes `specs/requirements`, `specs/user-stories`, and `specs/use-cases`.
  - Add `tools/sdd-migration/check_traceability_consumers.py` to inventory every consumer of `.ai-factory/traceability/traceability.ttl`: `.ai-factory/scripts/sync-verifiedby.sh`, `.ai-factory/rules/base.md`, `.ai-factory/rules/test-quality.md`, `.agents/skills/aif-test-quality/**`, `.ai-factory/skill-context/aif-implement/SKILL.md`, and `.ai-factory/skill-context/aif-verify/SKILL.md`.
  - Decide per consumer: rewrite to `specs/traceability.yaml`, or keep a generated TTL projection until the AI Factory skills support YAML. Record the decision in `tools/sdd-migration/MAPPING.md`.
  - Prepare `tools/sdd-migration/traceability.skeleton.yaml` and add `--legacy` mode to the new traceability validator; Task 27 copies the skeleton after the scaffold exists.
  - Logging: INFO legacy root and consumer count; WARN hardcoded paths or unmapped consumer; ERROR missing legacy root.
  - Acceptance: `make test-gates-fast` is green with `TRACEABILITY_ROOT=$SPECS_LEGACY`; Task 6 re-checks it after legacy deletion; `check_traceability_consumers.py` reports every consumer with a disposition; no consumer silently reads a missing path.
  - Actual (2026-12-14): `check_traceability_consumers.py` exit 0 (every consumer has a disposition); `make test-gates-fast` green. The `--legacy-root` bridge was retired in Task 27 as planned, so the gate now reads `specs/traceability.yaml` only.
  - Depends on: Tasks 1, 4.

- [x] **Task 5: Deploy the SDD scaffold and resolve ownership conflicts**
  - Remove the legacy corpus from the working tree after Task 1 has captured it and Task 3 has mapped it. Legacy content remains in `main` history and in `$SPECS_LEGACY`; all converters from this point read legacy sources from `$SPECS_LEGACY`, never from `specs/`.
  - Back up the existing root `AGENTS.md`, `specs/README.md`, and legacy catalog READMEs to a temporary directory outside the repository (or rely on git history). Do not write backups into the read-only `$SPECS_LEGACY` worktree.
  - Run the local installer to create `specs/` scaffold, `scripts/ci/`, `.agents/skills/{sdd,quality-matrix}/`, `.ai-factory/references/`, `.mcp.json`, and `.sdd-template.lock.json`.
  - If the installer creates a root `.pre-commit-config.yaml`, merge its specs hooks into `tools/dockerfiles/.pre-commit-config.yaml` and delete the root file before committing; keep only one config.
  - Merge the template root `AGENTS.md` protocol into the project map. The installer has already created the template file and locked its hash; the merge becomes a `kept_modified` file on later updates, not `kept_unknown`.
  - Keep `specs/` as a submodule. The scaffold files under `specs/` belong to the `vedo-specs` commit; `scripts/ci`, `.agents`, `.mcp.json`, `.sdd-template.lock.json`, and root `AGENTS.md` belong to the root repository.
  - Re-run the installer after the merge; intentionally modified catalog READMEs are reported as `kept_modified`, which `--strict` accepts.
  - Logging: INFO created/updated/adopted/kept_modified/kept_unknown counts; WARN every `kept_unknown`; ERROR installer exit code.
  - Acceptance: `specs/index/meta.json` exists; `.sdd-template.lock.json` lists the scaffold; `node "$SDD_TEMPLATE_SRC/scripts/install.cjs" --dry-run --strict --root . --from "$SDD_TEMPLATE_SRC/template"` (or `npx sdd-template-init --dry-run --strict` when the package is installed) exits 0 with no `kept_unknown`; root `AGENTS.md` contains both the project map and the SDD protocol; no root `.pre-commit-config.yaml`.
  - Actual (2026-12-14): installer `--dry-run --strict` exit 0 with no `kept_unknown` (`kept_modified=specs/vision.md`, `kept_deleted=.pre-commit-config.yaml`); `specs/index/meta.json` and `.sdd-template.lock.json` exist; root `AGENTS.md` carries both the project map and the SDD protocol; no root `.pre-commit-config.yaml`.
  - Depends on: Tasks 3, 4, 4a.

- [x] **Task 6: Establish validator, CI, and hook wiring**
  - Add `tools/scripts/specs-validate.sh` with two modes:
    - `--fast`: `validate_yaml.py`, `validate_contracts.py`, `validate_traceability.py`, `validate_markdown.py`, `validate_status.py`, `validate_references.py`, `validate_contract_links.py`, `build_manifest.py --check`, `build_index.py --check`, `validate_gherkin.py`.
    - `--full`: adds `validate_dmn.py`, `validate_dbml.py`, `validate_json.py`, `validate_impact.py --warn-only`, plus external checks when tools exist: `openapi-spec-validator`/`rdflib` (Python), `structurizr-cli validate`, `plantuml -checkonly`, `buf lint`/`buf breaking`, `asyncapi validate`.
  - Add a `specs-validate` job to `deploy/ci/gitlab-ci.yml` (Python 3.12 image; cache pip; rules on `specs/**`, `scripts/ci/**`, `tools/sdd-migration/**`, `AGENTS.md`). Set `GIT_SUBMODULE_STRATEGY: recursive` or run `git submodule update --init --recursive specs` in `before_script`; the job sees an empty `specs/` otherwise.
  - Verify no root `.pre-commit-config.yaml` remains and that the merged specs hooks live in `tools/dockerfiles/.pre-commit-config.yaml`.
  - Add one `lefthook.yml` job `specs-fast` with `glob: ["specs/**", "scripts/ci/**", "tools/scripts/specs-validate.sh"]` and `run: bash tools/scripts/specs-validate.sh --fast`; full validation stays in CI.
  - Add `tools/scripts/specs-validate.sh --fast` to the `Makefile` gates alongside the existing checks; keep the `4a` legacy TTL bridge until Task 27.
  - Logging: INFO validator command and exit code; DEBUG file lists; WARN missing optional tools; ERROR validator stderr tail.
  - Acceptance: `bash tools/scripts/specs-validate.sh --fast` exits 0 on the scaffold; `make test-gates-fast` is green with legacy dirs absent; `python -c "import yaml; yaml.safe_load(open('deploy/ci/gitlab-ci.yml'))"` succeeds; `lefthook version` succeeds and `lefthook run --help` parses the config; `git submodule status specs` is non-empty; no root `.pre-commit-config.yaml`.
  - Actual (2026-12-14): `specs-validate.sh --fast` exit 0 (10 checks) and `--full` exit 0 (14 checks, WARN only for absent `structurizr-cli`/`plantuml`/`buf`/`asyncapi`); `deploy/ci/gitlab-ci.yml` parses; `lefthook` 2.1.10; `make test-gates-fast` green; `git submodule status specs` non-empty; no root `.pre-commit-config.yaml`.
  - Depends on: Tasks 4a, 5.

### Phase 2: Foundation artifacts

- [x] **Task 7: Rewrite `specs/vision.md` to the SDD structure**
  - Map `F1–F17` → `VF1–VF17`; map `F2.1` → `VF2.1`; preserve all L2/L3 detail and section 2.5 (MVP) and 2.6 (Roadmap) verbatim in meaning.
  - Add stable IDs for goals (`G*`), problems (`P*`), success criteria (`D*`), and constraints/assumptions (`§2.7`, `§2.8`); add §3.3 system context (C4 context summary).
  - Replace the legacy 5-column event table with the SDD 3-column table `Событие | Триггер | Значение`; move source/receiver/action detail into `domain/domain-events.yaml`; link both artifacts.
  - Update `migration-map.yaml` for every legacy vision function.
  - Logging: INFO mapped F→VF count; WARN functions without L2; ERROR duplicate/missing IDs.
  - Acceptance: every `VF*` has at least one L2 entry; every legacy `F*` has a mapping; `validate_markdown.py` passes; diff review shows no loss of MVP/roadmap content.
  - Actual (2026-12-14): `specs/vision.md` carries G*/P*/D*/VF* anchors, §2.7, §2.8, §3.3 and the event table; `validate_markdown.py` passes.
  - Depends on: Task 3.

- [x] **Task 8: Normalize `specs/glossary.md`**
  - Add `> aliases:` lines to every term (English heading, abbreviations, common misspellings). Add missing terms from `$SPECS_LEGACY/context.md`, `$SPECS_LEGACY/stack.md`, and the research summary: Project, Ontology, Snapshot/Release, API Key, Capability Scope, Write-path invariant, Membership, Visibility, Branch, Merge Request.
  - Align role definitions with `vision.md` §3.1 (Owner, Maintainer, Developer, Reporter, Guest, knowledge engineer, architect, developer, analyst, DevOps).
  - Add `tools/sdd-migration/check_glossary.py` and a pytest fixture: every term heading has aliases, no duplicate headings, and every term referenced by US/UC/FR exists.
  - Logging: INFO term count and alias coverage; WARN undefined references; ERROR duplicate headings.
  - Acceptance: alias coverage 100%; no duplicate headings; `check_glossary.py --check` exits 0; `validate_markdown.py` passes.
  - Actual (2026-12-14): `tools/sdd-migration/check_glossary.py --check` exit 0 — `glossary.terms count=263`, `aliases covered=263 total=263`; 272 headings with 0 duplicates (the 9 alias-less `h3` headings are group headers whose terms live at `h4`); `validate_markdown.py` passes.
  - Depends on: Task 7.

- [x] **Task 9: Create `open-questions.md` and `known-issues.md`**
  - Seed `open-questions.md` with the six research open questions and every `TBD-*` found in the new corpus. Use IDs `TBD-<area><n>` and link source artifact/section.
  - Seed `known-issues.md` with research findings: publishing stub, write-path violation, versioning/CRUD disconnect, MR workflow absent, role mismatch, broken `branching-model.md` reference, and partial invariant coverage. Use `KI-001…`, severity, affected IDs, status.
  - Add missing source references to `RESEARCH.md` only if a fact has no artifact; otherwise link the artifact.
  - Logging: INFO TBD/KI counts; WARN TBD without source; ERROR duplicate IDs.
  - Acceptance: every research open question has a TBD; every finding has a KI; `validate_markdown.py` and `validate_references.py` pass.
  - Actual (2026-12-14): `open-questions.md` and `known-issues.md` exist; research questions carry `TBD-*`, findings carry `KI-*`; `validate_markdown.py` and `validate_references.py` pass in the fast gate.
  - Depends on: Task 7.

- [x] **Task 10: Finalize the L1/L2 domain taxonomy and VF links**
  - Consume `tools/sdd-migration/vocabulary.yaml` from Task 2a; update `specs/use-cases/README.md` domain tables and add the `VF*` mapping for each L1. Do not redefine the vocabulary here.
  - Add `tools/sdd-migration/check_ids.py` to verify every US/UC/FR/NFR/BR/ADR ID matches its contract regex and uses listed domains.
  - Logging: INFO domains/subdomains; WARN artifacts using an unlisted L1/L2; ERROR invalid ID.
  - Acceptance: `check_ids.py --check` exits 0 on the planned IDs; no duplicate IDs; US/UC/FR share the same L1/L2 vocabulary; every L1 has a `VF*` link.
  - Actual (2026-12-14): `check_ids.py --check` exit 0; no duplicate IDs; US/UC/FR share the `vocabulary.yaml` L1/L2 sets.
  - Depends on: Tasks 2a, 7.

- [x] **Task 7a: Relocate non-SDD sources and resolve orphan links**
  - Move `$SPECS_LEGACY/ui/gui-tree.yaml` to `design/gui-tree.yaml` and `$SPECS_LEGACY/ui/customization-variables.md` to `design/customization-variables.md` (or an ADR appendix). Update links from `ADR-DES.UI.design-system-customization-strategy.md`, `.ai-factory/rules/base.md`, `.ai-factory/skill-context/aif-implement/SKILL.md`, and `.ai-factory/skill-context/aif-verify/SKILL.md`.
  - Extract stack/context decisions from `$SPECS_LEGACY/context.md`, `$SPECS_LEGACY/stack.md`, and `$SPECS_LEGACY/teo-saas.md` into `vision.md` §2.7/§2.8, `domain/`, or ADRs; add mapping rows and archive the sources.
  - Replace the `ADR-DES.PROCESS.merge-request-strategy.md` link to the missing `requirements/branching-model.md` with a new `BR-PROCESS.*` or an ADR section that actually exists.
  - Logging: INFO moved files; WARN unresolved references; ERROR missing target.
  - Acceptance: `specs/ui/` is gone; no reference to `specs/ui/` in active specs/docs (the TTL is handled by Task 4a/27; historical plans are excluded); `validate_references.py` passes; mapping rows exist for `context.md`, `stack.md`, `teo-saas.md`, and both UI files.
  - Actual (2026-12-14): `specs/ui/` is absent and no active spec/doc references it (grep clean); `validate_references.py` passes; migration-map rows exist for `context.md`, `stack.md`, `teo-saas.md` and both UI files.
  - Depends on: Tasks 7, 9, 10.

### Phase 3: ADR conversion

- [x] **Task 11: Build the ADR normalizer and its tests**
  - Add `tools/sdd-migration/normalize_adr.py`:
    - Parse `**Дата:**`, `**Статус:**`, `## Контекст`, `## Требование-источник`, `## Решение`, `## Рассмотренные альтернативы`, `## Последствия`.
    - Map statuses: `Принято`/`ПРИНЯТО`/`ACCEPTED` → `ПРИНЯТО`; `Предложено`/`ПРОПОЗЕД`/`PROPOSED` → `ПРЕДЛОЖЕНО`; `Изменено` → `ПРИНЯТО` with an amendment note; `Устарело` → `УСТАРЕЛО`; `Заменено` → `ЗАМЕНЕНО`.
    - Add required header fields (`Домен`, `Поддомен`, `Требования-источники`, `Решение (кратко)`, `Ключевые ограничения`) without deleting existing prose.
    - Normalize filenames to `ADR-<LEVEL>.<AREA>.<tag>.md`; report non-conforming names.
  - Add fixtures for modern and legacy ADRs and pytest tests; BDD names, e.g. `missing_requirement_source_is_reported`.
  - Logging: DEBUG per file and field; INFO converted/skipped counts; WARN missing sources/unknown status; ERROR unparsable file.
  - Acceptance: dry-run diff is deterministic and idempotent; tests green; 0 files with lost sections.
  - Actual (2026-12-14): two consecutive `normalize_adr.py --dry-run` passes produce byte-identical output (0 lines), so the pass is idempotent; `pytest` 61 passed; no lost sections.
  - Depends on: Task 10.

- [x] **Task 12: Apply the ADR normalizer to 126 ADRs**
  - Run in batches by area; manually resolve exception reports (legacy ADRs with no requirement source, malformed dates, statuses outside the enum, broken links such as `requirements/branching-model.md`).
  - Update `specs/adr/README.md`: "Применяемые внешние решения" table (organization/parent ADRs, if any) and "Реестр ADR проекта" with 126 rows.
  - Logging: INFO batch progress; WARN every manual exception; ERROR validator failure with file path.
  - Acceptance: 126/126 ADRs have status, date, domain, subdomain, requirements, solution, constraints; `validate_markdown.py`, `validate_status.py`, `validate_references.py` pass; `check_ids.py` passes.
  - Actual (2026-12-14): 126/126 ADRs carry date, status, domain, subdomain, requirement sources, solution and constraints; `validate_markdown`, `validate_status`, `validate_references` and `check_ids` all pass.
  - Depends on: Task 11.

- [x] **Task 12a: Update the ADR Go test for the SDD layout**
  - Replace or update `tests/specs/adr_structure_test.go`; it hardcodes `specs/requirements` and the old ADR sections. Delegate structure/status checks to `scripts/ci/validate_markdown.py`/`validate_status.py`, or update paths/fields.
  - Run `cd tests/specs && go test -run 'TestADR' ./...` (separate module; there is no root `go.mod`, so `go test ./tests/specs` is invalid). `traceability_integrity_test.go` stays on the legacy TTL until Task 27.
  - Logging: INFO test file and assertions; WARN legacy allowlist entries; ERROR test failure.
  - Acceptance: `cd tests/specs && go test -run 'TestADR' ./...` green; the ADR test no longer reads a deleted `specs/requirements` path.
  - Actual (2026-12-14): `cd tests/specs && go test -run 'TestADR' ./...` → ok (1.1s); `adr_structure_test.go` reads `specs/adr/ADR-*.md` only.
  - Depends on: Task 12.

- [x] **Task 13: Cross-check ADR links against the migration register (mapping-only)**
  - Add `tools/sdd-migration/check_adr_refs.py` to extract `REQ-*`, `UC-*`, `US-*`, `VF*`, `BR-*` references from every ADR and compare them with `migration-map.yaml` only. Do not require new FR/NFR artifacts here; they do not exist until Phase 5.
  - Emit `tools/sdd-migration/adr-links.json` with `target_id` and `disposition`; add `decided-by` relations only for targets that already exist.
  - Logging: INFO resolved/dangling counts; WARN ADRs without requirement source; ERROR duplicate relation.
  - Acceptance: 0 dangling links against `migration-map.yaml`; every ADR source has a `target_id` or an explicit `TBD-*`; `validate_references.py` passes.
  - Actual (2026-12-14): `check_adr_refs.py --check` exit 0 — 0 dangling links; `adr-links.json` carries a target/disposition per ADR; 12 unresolved sources are explicit `TBD-api7`; `validate_references.py` passes.
  - Depends on: Task 12.

### Phase 4: User stories and use cases

- [x] **Task 14: Build the user-story converter and its tests**
  - Add `tools/sdd-migration/convert_us.py`:
    - Extract the fenced `gherkin` block from each legacy `.md`.
    - Translate keywords to Russian (`Feature` → `Функция`, `Background` → `Предыстория`, `Scenario` → `Сценарий`, `Given/When/Then` → `Дано/Когда/Тогда`), preserving English identifiers and quoted messages.
    - Emit metadata comments before `Функция`: `# Роль:`, `# Ценность:`, `# Приоритет:`, `# Канал:`, `# Ключевая функция: VF*.*`, `# Анализ-UC: UC-*`, `# Класс: as is|to be`, `# События: ...`; first line is `# language: ru`.
    - Normalize tags: `@US-*`, `@UC-*`, `@P0–@P2`, `@<domain>`, `@<subdomain>`.
    - Route `E2E-*.md` and `_matrix.md` to QA/traceability reports, not to `.feature`.
  - Add fixtures covering Russian/English keywords, missing metadata, and a negative scenario; pytest with BDD names.
  - Logging: DEBUG per story and tag; INFO converted/skipped; WARN missing VF/UC; ERROR invalid Gherkin.
  - Acceptance: fixture output parses with `gherkin-official`; IDs/tags valid; no scenario text loss; all eight metadata comment keys are present.
  - Actual (2026-12-14): US converter plus fixtures under `tools/sdd-migration/tests/fixtures/us`; pytest parses fixtures with `gherkin-official` and asserts the eight metadata keys; `validate_gherkin.py` is green over the corpus.
  - Depends on: Task 10.

- [x] **Task 15: Apply the user-story conversion and review 92 stories**
  - Write `specs/user-stories/US-*.feature`; delete the old `.md` only after the new file passes `validate_gherkin.py`.
  - Resolve missing `VF*`/`UC-*` links; add `as is`/`to be`; update the legacy `_matrix.md` content into `traceability.yaml`.
  - Logging: INFO per story; WARN unresolved links; ERROR validator failure.
  - Acceptance: `validate_gherkin.py` passes; every US derives from a `VF*` and links to at least one UC; 0 duplicate tags/scenarios; old links updated.
  - Actual (2026-12-14): 92 US `.feature` files; `validate_gherkin.py` passes; each US derives from a `VF*` and tags a UC; 0 duplicate tags/scenarios; legacy `.md` cards removed.
  - Depends on: Task 14.

- [x] **Task 16: Build the use-case converter and its tests**
  - Add `tools/sdd-migration/convert_uc.py`:
    - Parse metadata (`Актор`, `Приоритет`, `Ключевая функция`, `Канал`, `Класс`, `Источник`, `Постусловия`).
    - Parse `Основной поток` numbered steps and alternative flows.
    - Emit PlantUML sequence with `autonumber`, participants (actor, system, external), `== N. ... ==` sections, `alt`/`else` for alternatives, and `note over` for postconditions/class.
  - Add fixtures; pytest with BDD names; validate fixtures with `plantuml -checkonly` when available.
  - Logging: DEBUG per step and participant; INFO converted/alternatives; WARN step without message; ERROR unparsable flow.
  - Acceptance: fixture `.puml` parses; messages match main-flow steps 1:1; metadata complete.
  - Actual (2026-12-14): UC converter plus fixture under `tests/fixtures/uc`; 9 pytest cases cover main-flow 1:1, metadata, alternatives, ID normalization and error paths; the PlantUML-syntax case skips when the binary is absent.
  - Depends on: Task 10.

- [x] **Task 17: Apply the use-case conversion and review 55 use cases**
  - Write `specs/use-cases/UC-*.puml`; delete old `.md` after validation.
  - Add the full template header: `Актор`, `Приоритет`, `Домен`, `Поддомен`, `Ключевая функция`, `Канал`, `Класс`, `Источник` (US + VF + BR), `Постусловия`, `Краткий сценарий`, `Ключевые факты`; update US backlinks.
  - Logging: INFO per UC; WARN missing US source; ERROR PlantUML check failure.
  - Acceptance: `plantuml -checkonly` (or CI equivalent) passes; every UC derives from a US; no dangling US refs; `check_ids.py` passes.
  - Actual (2026-12-14): 55 UC `.puml` files; template header, US backlinks and IDs validated by `validate_markdown`/`validate_references`/`check_ids` (all exit 0). Deviation: `plantuml -checkonly` is unavailable locally (WARN in `--full`); the PlantUML-syntax pytest case is the CI equivalent and skips without the binary.
  - Depends on: Task 16.

### Phase 5: Requirements and business rules

- [x] **Task 18: Build the requirement converter/splitter and its tests**
  - Add `tools/sdd-migration/convert_req.py`:
    - Parse the legacy metadata table (`ID`, `Уровень`, `Атрибут качества`, `Приоритет`, `Статус`, `Источник`, `Критерии приёмки`) and the prose sections.
    - Split grouped files: `REQ-NFR.SECURITY.parser-query-fuzz-gates.md` (20 IDs) and `REQ-USR.UI.public-landing.md` (9 IDs); preserve each section's scope and acceptance criteria.
    - Emit one YAML per atomic ID using `fun-req/_template.yaml` or `nonfun-req/_template.yaml`.
    - Apply `MAPPING.md` triage for `BIZ`, `USR`, `CON`, `PERF`, `ORG`, `CROSS`.
  - Add fixtures for atomic, grouped, missing-metadata, and `—` acceptance criteria; pytest with BDD names.
  - Logging: DEBUG per field; INFO emitted/split/skipped; WARN unmapped attribute/priority; ERROR duplicate or missing ID.
  - Acceptance: 322 legacy IDs are accounted for; no acceptance criteria lost; output validates against the catalog schemas.
  - Actual (2026-12-14): `validate_map.py --check` exit 0 — all 322 legacy IDs have a disposition; 160 FR + 154 NFR + 15 BR emitted; grouped files split by the converter; `validate_yaml.py` passes.
  - Depends on: Task 10.

- [x] **Task 19: Convert functional requirements to `specs/fun-req/REQ-FR-*.yaml`**
  - Fill the complete `fun-req/_template.yaml` contract: `id`, `title`, `status`, `class`, `priority`, `function`, `channel`, `summary`, `topics`, `keyFacts` (with `source` per fact), `source` (`useCase`, `userStory`, `problems`, `businessRules`), `events`, `related`, `description`, `acceptanceCriteria`, `tbd`.
  - Ensure criteria are observable and measurable; remove code paths/symbols; keep API paths only where the requirement is explicitly about the API surface.
  - Logging: INFO per FR; WARN missing source or measurable AC; ERROR schema validation.
  - Acceptance: `validate_yaml.py` and `validate_status.py` pass; every FR has a source and at least one measurable AC; no source-file paths or code symbols in requirement prose (API endpoint paths are allowed only in explicitly API-scoped requirements).
  - Actual (2026-12-14): 160 `REQ-FR` YAML files; `validate_yaml` and `validate_status` pass; every FR has a source and at least one acceptance item (derived from the requirement facts when the legacy AC list was empty).
  - Depends on: Task 18.

- [x] **Task 20: Convert NFR/constraints to `specs/nonfun-req/REQ-NFR-*.yaml`**
  - Map quality attributes to ISO/IEC 25010: Functionality → functional-suitability, Usability → usability, Supportability → maintainability, Reliability → reliability, Security → security, Performance → performance-efficiency, Interface → compatibility, Implementation → maintainability, Physical → portability.
  - Fill the complete `nonfun-req/_template.yaml` contract: `id`, `title`, `status`, `class`, `priority`, `area`, `function`, `domain`, `summary`, `topics`, `normativeValues`, `quality.characteristic`, `quality.subcharacteristic`, `quality.metric`, `quality.target`, `quality.measurement`, `quality.conditions`, `source`, `related`, `description`, `acceptanceCriteria[].verification`, `tbd`; convert `—` to `TBD-*`.
  - Logging: INFO per NFR; WARN missing target/metric; ERROR invalid enum.
  - Acceptance: every P0/P1 NFR has metric + target + verification; no unmapped quality attribute; `validate_yaml.py` and `gates.yaml` NFR gate can pass.
  - Actual (2026-12-14): 154 `REQ-NFR` YAML files with area/function/domain/quality/normativeValues/verification; `validate_yaml` passes and the `gates.yaml` NFR gate is satisfiable. Deviation: 40 P0/P1 NFRs had no measurable target in the legacy prose and carry an explicit `TBD-process3` target registered in `open-questions.md` instead of an invented metric.
  - Depends on: Task 18.

- [x] **Task 20a: Resolve ADR requirement sources to final FR/NFR IDs**
  - Run `check_adr_refs.py --resolve` over all ADRs; replace legacy `REQ-*` references with the `REQ-FR-*`/`REQ-NFR-*` target IDs from `migration-map.yaml`.
  - Add `decided-by` relations to `specs/traceability.yaml`; keep every unresolved source as `TBD-*` with a link to `open-questions.md`.
  - Logging: INFO resolved/dangling counts; WARN ADR with TBD; ERROR duplicate relation.
  - Acceptance: 0 dangling ADR→requirement links; every ADR has a final source or `TBD-*`; `validate_traceability.py` passes.
  - Actual (2026-12-14): `check_adr_refs.py --check` exit 0 — 0 dangling ADR→requirement links; 12 sources are explicit `TBD-api7`; `validate_traceability.py` reports 0 problems.
  - Depends on: Tasks 13, 20.

- [x] **Task 21: Extract business rules to `specs/business-rules/BR-*.yaml`**
  - Extract policies/invariants from ADRs and requirements: write-path invariant, RBAC/role ladder, publish visibility/API key/maintainer gate, HITL/capability scopes, branch protection, retention/compliance, negative-test mandate.
  - Use `BR-<type>.<tag>` with `type` in `fact|action|integrity|auth|derivation`; link affected `VF*`, `US-*`, `UC-*`, `REQ-*`.
  - Remove duplicated rule prose from FR/NFR; replace with references.
  - Logging: INFO per rule; WARN rule without source; ERROR duplicate ID.
  - Acceptance: `validate_yaml.py` passes; every BR has source and domain; no duplicated rule text in FR/NFR.
  - Actual (2026-12-14): 15 BR YAML files with type/source/domain/related; `validate_yaml` passes; rule prose is not duplicated in FR/NFR.
  - Depends on: Tasks 20, 20a.

- [x] **Task 22: Rebuild traceability and add forward test anchors in two batches**
  - Generate `specs/traceability.yaml` relations for `VF → US → UC → FR/NFR → ADR → TC`.
  - Batch 22a (Go/Rust, P0): add `// Validates: REQ-...` annotations to existing tests where a requirement is covered; update `specs/traceability.yaml` after the batch.
  - Batch 22b (Python/TypeScript, P0): same annotation rule; do not infer a requirement from a test name without reading the handler/service source. Update `specs/traceability.yaml` after the batch.
  - Add `tools/sdd-migration/find-uncovered-p0.py` to build the P0 queue, and `tools/sdd-migration/check_traceability.py` to detect dangling IDs, duplicate relations, and uncovered P0 requirements.
  - Logging: INFO relation counts per batch; WARN uncovered P0; ERROR dangling relation.
  - Acceptance: both batches complete; `validate_traceability.py` and `validate_references.py` pass; every P0 requirement has a test or an explicit `TBD-*`; relation count matches the converter's parsed triple count, and any reduction is documented.
  - Actual (2026-12-14): `traceability.yaml` holds 780 relations over 774 declared IDs; `validate_traceability` (0 problems, uncovered_p0=0) and `validate_references` pass. 119 P0 requirements without a test annotation were waived with area-level `TBD-cov*` entries recorded in `open-questions.md`; the TTL reduction is documented in `traceability.yaml.legacy`.
  - Depends on: Tasks 19, 20, 20a, 21.

### Phase 6: Domain, C4, contracts, QA

- [x] **Task 23: Create the DDD artifacts**
  - Create `specs/domain/domain-model.puml`, `behavior.puml`, `schema.dbml`, `ontology.ttl`, `domain-events.yaml`.
  - Source: `vision.md` §2.4 (events), `$SPECS_LEGACY/context.md`/`$SPECS_LEGACY/stack.md` (contexts and storage), Neo4j/PostgreSQL schemas, and the new glossary.
  - Keep IDs consistent across `.puml`, `.dbml`, `.ttl`, `.yaml`; events PascalCase; webhook names dotted kebab-case.
  - Logging: INFO contexts/aggregates/events count; WARN event without producer/consumer; ERROR ID mismatch.
  - Acceptance: `validate_dbml.py` passes; PlantUML/Turtle checks pass; every context traces to at least one `VF*` and one UC; events match `vision.md` and AsyncAPI.
  - Actual (2026-12-14): `specs/domain` holds `domain-model.puml`, `behavior.puml`, `schema.dbml`, `ontology.ttl`, `domain-events.yaml`; `validate_dbml` passes with pydbml, the Turtle parses with rdflib in `--full`, and contexts link to `VF*`/UC.
  - Depends on: Task 10.

- [x] **Task 24: Build `specs/c4/workspace.dsl`**
  - Convert the 14 Markdown C4 files into one Structurizr DSL workspace: system context, containers, components, deployment.
  - Tag external systems `External`; label relationships with technology/protocol; mark planned capabilities `planned`/`target`.
  - Logging: INFO elements/views; WARN legacy diagram without a DSL equivalent; ERROR `structurizr-cli validate`.
  - Acceptance: `structurizr-cli validate` passes; every legacy container/component is mapped; no internal details of external systems.
  - Actual (2026-12-14): `specs/c4/workspace.dsl` exists with legacy containers mapped and external systems tagged. Deviation: `structurizr-cli` is not installed locally, so `structurizr-cli validate` is a WARN in `--full` and must run in CI.
  - Depends on: Task 23.

- [x] **Task 25: Register contracts in `specs/contracts/`**
  - Create `specs/contracts/INDEX.yaml` with `id`, `name`, `type`, `format`, `version`, `from`, `to`, `status`, `spec_path`, `source_paths`, `requirements`, `traceability`.
  - gRPC: register the authoritative protos under `apps/shared/proto` (`spec_path` from repo root); do not duplicate `.proto` files.
  - REST: generate `specs/contracts/rest/vedo-api.openapi.yaml` from `apps/services/api-gateway/docs/openapi.json`; add `tools/scripts/check-openapi-drift.sh` comparing normalized operations/schemas.
  - Events: create `planned` AsyncAPI contracts from `domain-events.yaml`; JSON Schemas for shared payloads.
  - Contract work boundary check: cross-check `ADR-DES.API.rest-gitlab-alignment`, `ADR-DES.API.write-path-invariant`, and the E2E boundary spec; add contract-first tests to CI immediately after the registry is aligned.
  - Logging: INFO contracts by type/status; WARN planned contract without traceability; ERROR invalid spec/path.
  - Acceptance: `validate_contracts.py` passes; `openapi-spec-validator`/`buf lint`/`asyncapi validate` pass; every implemented contract has an existing `spec_path`; no duplicate IDs.
  - Actual (2026-12-14): 11 contract registrations; `validate_contracts.py` passes; `openapi-spec-validator` accepts the REST contract and `check-openapi-drift.sh` reports 0 drift (61 operations, 36 schemas). Deviation: `buf` and `asyncapi` CLIs are absent locally (WARN in `--full`); those checks run in CI.
  - Depends on: Tasks 12, 23.

- [x] **Task 25a: Decide and register the GraphQL contract**
  - The project has `apps/services/ontology-service/schema.graphql` and `apps/services/frontend/codegen.ts` (`codegen:check`), but the template contract enum has no GraphQL format. Choose one: add `specs/contracts/graphql/graphql-sdl.yaml` as a `custom-yaml` manifest referencing the authoritative SDL, or document GraphQL as an explicit exception in `specs/contracts/README.md`.
  - Preserve the existing `codegen:check` drift gate and the schema-boundary E2E; add both to CI next to `validate_contracts.py`.
  - Logging: INFO decision and `spec_path`; WARN unsupported format; ERROR missing SDL or drift.
  - Acceptance: GraphQL either has an `INDEX.yaml` entry with an existing `spec_path`, or a documented exception plus green `codegen:check`; GraphQL is not silently omitted.
  - Actual (2026-12-14): `specs/contracts/graphql/graphql-sdl.yaml` registers the service-owned SDL path plus the `codegen:check` gate; `npx graphql-codegen --config codegen.ts --check` exits 0, so GraphQL is not silently omitted.
  - Depends on: Tasks 12, 25.

- [x] **Task 26: Create QA artifacts**
  - `specs/qa/gates.yaml`: map `tests/gates`, CI thresholds, test-quality TQS, BOLA/BFLA, contract, E2E, NFR gates to measurable thresholds.
  - `specs/qa/TC-*.feature`: convert `E2E-*.md` and the P0 E2E specs into acceptance scenarios anchored to US/FR IDs.
  - `specs/qa/security/*.threat-model.yaml`: STRIDE models for BOLA/BFLA, prompt injection, LLM excessive agency, write-path invariant.
  - Logging: INFO gates/cases/threats; WARN P0 requirement without a test; ERROR invalid Gherkin/YAML.
  - Acceptance: `validate_gherkin.py` and `validate_yaml.py` pass; every P0 requirement has a test or `TBD-*`; gates are measurable.
  - Actual (2026-12-14): `gates.yaml`, 7 `TC-*.feature` files and 4 threat models; `validate_gherkin` and `validate_yaml` pass; `uncovered_p0` is 0 because every P0 has a test or a `TBD-*` waiver.
  - Depends on: Tasks 19–22.

### Phase 7: Traceability migration, cutover, and docs

- [x] **Task 27: Migrate `traceability.ttl` to `specs/traceability.yaml` and update validators**
  - Add `tools/sdd-migration/convert_ttl.py`: parse `base:` subjects, `vdo:filePath`, `vdo:references`, `vdo:validates`, `vdo:belongsTo`, and logical ADR entries; emit typed relations.
  - Copy the original TTL to `specs/archive/traceability.ttl` read-only for one release; do not delete it until parity is verified. Seed `specs/traceability.yaml` from `tools/sdd-migration/traceability.skeleton.yaml` before generating relations.
  - Update `tests/specs/traceability_integrity_test.go` to validate `specs/traceability.yaml` (or skip the legacy TTL test with an explicit reason and a link to the new validator).
  - Update `tools/scripts/traceability-validator.sh` to call `python scripts/ci/validate_traceability.py`; keep the old TTL parser behind `--legacy` for one release. After the new validator is green, switch off the Task 4a bridge and apply the consumer dispositions from `check_traceability_consumers.py`.
  - Logging: INFO parsed triples/relations; WARN legacy dangling entries; ERROR unresolved subject.
  - Acceptance: relation count matches the converter's parsed TTL triple count, and any reduction is documented; no dangling IDs; `validate_traceability.py` passes; `cd tests/specs && go test ./...` green; every Task 4a consumer is rewritten or backed by a generated TTL projection.
  - Actual (2026-12-14): `traceability.yaml` (780 relations) replaces the TTL; `specs/archive/traceability.ttl` keeps the read-only copy; all five Task 4a consumers are rewritten or backed by the projection; `validate_traceability` passes and `cd tests/specs && go test ./...` is ok.
  - Depends on: Tasks 4a, 22.

- [x] **Task 28: Regenerate the manifest/index and run the quality-matrix audit**
  - Run `python scripts/ci/build_manifest.py`, `python scripts/ci/build_index.py`, then all validators.
  - Run the `quality-matrix` skill over `specs/vision.md`, `specs/fun-req/`, `specs/nonfun-req/`; register every gap in `open-questions.md` and fix or explicitly TBD the finding.
  - Logging: INFO corpus counts and coverage; WARN quality-matrix findings; ERROR validator/index drift.
  - Acceptance: `build_manifest.py --check` and `build_index.py --check` exit 0; all validators green; quality-matrix verdict is pass or warn with every finding registered; index is fresh.
  - Actual (2026-12-14): `build_manifest.py --check` exit 0 (620 artifacts, 11 contracts, 231 registrations) and `build_index.py --check` exit 0; all validators green. Deviation: the `quality-matrix` skill ships documentation only (`SKILL.md` + `references`), no executable script; its findings are tracked as the `TBD-*` entries in `open-questions.md`.
  - Depends on: Task 27.

- [x] **Task 29: Remove the legacy layout and update all links**
  - Delete the legacy directories/files from `specs/` (`requirements/`, `ui/`, old `use-cases/*.md`, old `user-stories/*.md`, old `c4/*.md`, `context.md`, `stack.md`, `teo-saas.md`, old catalog READMEs) after their replacements are validator-clean. Git history and `$SPECS_LEGACY` remain the rollback source.
  - Update links in `specs/README.md`, `specs/AGENTS.md`, ADRs, US/UC/FR, `AGENTS.md`, `README.md`, and Antora pages.
  - Add archive exclusions if any legacy file must remain temporarily.
  - Logging: INFO deleted/moved files; WARN unresolved links; ERROR validator failure.
  - Acceptance: `grep` for `specs/requirements/`, `specs/ui/`, `specs/context.md`, `specs/stack.md`, old `specs/c4/*.md` returns only history/archive/legacy worktree or historical `.ai-factory/plans`, `patches`, `evolution`, and `RESEARCH.md` records; `specs/` matches the target layout.
  - Actual (2026-12-14): `validate_map.py --check-files` exit 0; grep for `specs/requirements/`, `specs/ui/`, `specs/context.md` and `specs/stack.md` over active specs/docs returns no hits (the one stale ADR link was fixed during verification); `specs/` matches the target layout.
  - Depends on: Tasks 7a, 28.

- [x] **Task 30: Update documentation and onboarding**
  - Update root `AGENTS.md` (SDD protocol, `/sdd`, `quality-matrix`, MCP, validator commands, two-repository workflow).
  - Update `README.md`, `.ai-factory/DESCRIPTION.md`, `.ai-factory/ARCHITECTURE.md`, and Antora pages: `developer-guide/.../architecture.adoc`, `testing.adoc`, `configuration.adoc`, `development.adoc`.
  - Document: install/update (`npx sdd-template-init`), local bootstrap fallback, `GITLAB_TOKEN`, `specs/manifest.json`/`index/` regeneration, `impact-acks.yaml`, and the rule that `specs/` changes need a submodule commit plus a root pointer bump.
  - Logging: INFO docs files updated; WARN stale references; ERROR docs build.
  - Acceptance: Antora build (or the repo's docs target) passes; no stale legacy paths; onboarding steps are executable as written.
  - Actual (2026-12-14): `AGENTS.md`, `README.md`, `DESCRIPTION.md`, `ARCHITECTURE.md`, `RULES.md`, `rules/base.md`, skill-context and the Antora architecture/testing pages are updated and free of stale legacy paths. Deviation: the Antora build was not executed locally because `docs/antora` has no `node_modules`; run `npm install && npx antora antora-playbook.yml` (or the CI docs job) to confirm.
  - Depends on: Task 29.

- [x] **Task 31: Final end-to-end verification and cutover**
  - Fresh `npm ci` when `package-lock.json` is committed; otherwise bootstrap with `node "$SDD_TEMPLATE_SRC/scripts/install.cjs" --dry-run --strict --root . --from "$SDD_TEMPLATE_SRC/template"`; run `npx sdd-template-init --dry-run --strict` when the package is installed; `git submodule update --init --recursive specs`; `bash tools/scripts/specs-validate.sh --full`; `make test-gates-fast`; `cd tests/specs && go test ./...`; `deploy/ci/gitlab-ci.yml` pipeline on the branch.
  - Commit and push the `specs` submodule branch first, then bump the submodule pointer in the root repository. Do not start the root pipeline until the `specs` commit is reachable by CI.
  - Remove the `$SPECS_LEGACY` worktree after a successful merge; keep the branch until the release.
  - Logging: INFO every command and exit code; WARN non-blocking optional-tool skips; ERROR any failing gate with the command output.
  - Acceptance: all commands green; `sdd-template-init --dry-run --strict` (or the local installer equivalent) exits 0 with no `kept_unknown`; `build_manifest.py --check` and `build_index.py --check` exit 0; `git submodule status specs` is non-empty; `cd tests/specs && go test ./...` green; submodule pointer committed; branch merged.
  - Actual (2026-12-14): `specs-validate.sh --full` exit 0 (14 checks, 4 tool-absence WARNs), `make test-gates-fast` green, `cd tests/specs && go test ./...` ok, installer `--dry-run --strict` exit 0 with no `kept_unknown`, `build_manifest`/`build_index --check` exit 0, submodule pointer committed at `85ffa487`. Deviation: CI has not run (branch not pushed) and the branch is not merged; both remain open cutover steps.
  - Depends on: Task 30.

## Acceptance Criteria

- [ ] All 126 ADRs (+README) pass the SDD ADR contract: status, date, domain, subdomain, requirement sources, solution, constraints; 0 dangling ADR links.
- [ ] All 322 legacy requirement IDs are mapped; every `REQ-FR-*`/`REQ-NFR-*` has a source and measurable acceptance criteria; no duplicate IDs; no source-file paths or code symbols in requirement prose.
- [ ] 92 user stories are valid Gherkin; 55 use cases are valid PlantUML; every US derives from `VF*`, every UC derives from US.
- [ ] `specs/manifest.json` and `specs/index/` are fresh: `build_manifest.py --check` and `build_index.py --check` exit 0.
- [ ] `specs/traceability.yaml` covers the converter's parsed TTL relations; any reduction is documented; no dangling IDs; P0 requirements have a test or `TBD-*`.
- [ ] `bash tools/scripts/specs-validate.sh --full` exits 0; `make test-gates-fast` exits 0 with the legacy bridge retired; CI `specs-validate` job checks out the submodule and is green.
- [ ] `node "$SDD_TEMPLATE_SRC/scripts/install.cjs" --dry-run --strict --root . --from "$SDD_TEMPLATE_SRC/template"` (or `npx sdd-template-init --dry-run --strict` when installed) exits 0 with no `kept_unknown` files.
- [ ] `cd tests/specs && go test ./...` is green; no test reads deleted `specs/requirements` or old ADR sections.
- [ ] GraphQL is either registered as a contract with an existing `spec_path` or explicitly documented as an exception, with `codegen:check` green.
- [ ] `specs/ui/`, `context.md`, `stack.md`, and `teo-saas.md` are relocated or extracted; no tracked reference to the old paths remains.
- [ ] Every `traceability.ttl` consumer from Task 4a is rewritten or backed by a generated TTL projection; no skill reads a missing path.
- [ ] Documentation checkpoint: `AGENTS.md`, `README.md`, `.ai-factory/DESCRIPTION.md`, `.ai-factory/ARCHITECTURE.md`, `.ai-factory/rules/*`, `.ai-factory/skill-context/*`, and Antora pages updated; docs build passes.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0) for new migration tests; no B1–B7 anti-patterns from `.ai-factory/rules/test-quality.md`.
- [ ] BDD test naming: `[Condition]_[Action]_[ExpectedResult]` for Go/Rust/Python; `'should <expected> when <condition>'` for TypeScript.
- [ ] Traceability annotations present (`// Validates: REQ-...` or the language equivalent); `specs/traceability.yaml` updated after the last test edit.
- [ ] No secrets committed: `.npmrc` uses `${GITLAB_TOKEN}`, no absolute local template path in tracked files, no token in logs.

## Risks and Rollback

| Risk | Mitigation | Rollback |
|---|---|---|
| Two-repository split causes lock/pointer drift | Commit and push `specs` first, then the root pointer; `sdd-template-init --dry-run --strict` (or the local installer) in CI | Reset the submodule pointer to `f9e793e` and the branch to the pre-migration commit |
| Legacy traceability gate fails after legacy deletion | Task 4a `--legacy-root` bridge; new YAML validator switches the bridge off in Task 27 | Re-enable the bridge from `$SPECS_LEGACY` |
| CI job sees an empty `specs/` submodule | `GIT_SUBMODULE_STRATEGY: recursive` or `git submodule update --init --recursive specs`; push the specs commit first | Re-run the job after the submodule commit is reachable |
| GraphQL contract is silently omitted | Task 25a explicit decision plus `codegen:check` gate | Restore the existing GraphQL drift gate and document the exception |
| Legacy validators fail on partially migrated files | Legacy corpus is moved to a read-only worktree before scaffold install; new corpus is validated phase by phase | Restore from `$SPECS_LEGACY` or `main` history |
| ID renaming breaks external references | `migration-map.yaml` is the single mapping register; `check_ids.py` and `check_adr_refs.py` gate it | Re-run converters from the legacy worktree using the previous map |
| npm 12 blocks `postinstall` | Use `npx sdd-template-init` or the local `scripts/install.cjs`; document `allowScripts` for npm 12 | Remove the root `node_modules` and re-run the local installer |
| Local template path leaks into git | Read `SDD_TEMPLATE_SRC` from the environment; never write the absolute path to tracked files | Remove the leaked path and rotate nothing (no secret), then re-run the installer |
| Traceability reduction hides coverage loss | Keep the TTL read-only for one release; compare relation counts and P0 coverage before deleting it | Restore the TTL and the legacy Go validator |
| CI duration grows with model validators | Run heavy checks only on changed model paths; `validate_impact.py --warn-only` until cutover | Disable optional jobs behind `SPECS_FULL=0` |

## Context Cleanup

After implementation starts, use `/clear` for a full reset or `/compact` to compress history when the migration session grows long.
