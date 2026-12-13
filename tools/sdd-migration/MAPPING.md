# Legacy → SDD mapping contract

Normative rules for converting the VEDO legacy specification corpus
(`specs/` @ `vedo-specs` before the migration) into the ATOL SDD corpus layout.
Converters implement this document; `migration-map.yaml` records the per-artifact
outcome; `validate_map.py` enforces it.

Vocabulary source of truth: `tools/sdd-migration/vocabulary.yaml` (created in
Task 2a). This document explains the rules; it does not duplicate the ID lists.

---

## 1. Target artifact classes

| Target path | Class | ID grammar |
|---|---|---|
| `specs/vision.md` | Vision | `G*`, `P*`, `D*`, `VF*` |
| `specs/glossary.md` | Glossary | term headings |
| `specs/open-questions.md` | Open questions | `TBD-<area><n>` |
| `specs/known-issues.md` | Known issues | `KI-<nnn>` |
| `specs/user-stories/US-*.feature` | User story | `US-<L1>.<L2>.<action>` |
| `specs/use-cases/UC-*.puml` | Use case | `UC-<L1>.<L2>.<action>` |
| `specs/fun-req/REQ-FR-*.yaml` | Functional requirement | `REQ-FR-<domain>.<qualifier>.<action>` |
| `specs/nonfun-req/REQ-NFR-*.yaml` | Non-functional requirement | `REQ-NFR-<area>.<qualifier>.<attribute>` |
| `specs/business-rules/BR-*.yaml` | Business rule | `BR-<type>.<tag>` |
| `specs/adr/ADR-*.md` | Architecture decision | `ADR-<LEVEL>.<AREA>.<tag>` |
| `specs/contracts/*` | Contract | `INDEX.yaml` `id` |
| `specs/qa/TC-*.feature` | Test case | `TC-<L1>.<L2>.<action>` |
| `specs/domain/*` | Domain model | element IDs per file type |
| `specs/c4/workspace.dsl` | C4 model | Structurizr element names |
| `specs/traceability.yaml` | Traceability | relation `from`/`to` IDs |
| `specs/impact-acks.yaml` | Impact acknowledgements | artifact path + ack ID |

---

## 2. Domains (L1) and subdomains (L2)

L1 is the product domain. L2 is the bounded sub-area inside it. Both are frozen in
`vocabulary.yaml` and shared by US, UC, and functional requirements.

| L1 | Source | L2 values | Vision link |
|---|---|---|---|
| `a11y` | observed in legacy US | `account`, `auth`, `classes`, `comments`, `editing`, `i18n`, `individuals`, `navigation`, `properties`, `publish`, `search`, `versioning` | `VF2` (accessibility of editing; also `VF1`, `VF4`) |
| `abox` | use-cases README | `individuals` | `VF4` |
| `admin` | use-cases README | `access`, `airgap`, `backup`, `endpoints`, `migration`, `system` | `VF9` |
| `api` | use-cases README | `auth`, `classes`, `cypher`, `docs`, `integration`, `ontologies`, `sparql`, `webhooks` | `VF16` (also `VF6`) |
| `auth` | observed in legacy US | `login` | `VF17` |
| `browse` | use-cases README | `graph`, `individuals`, `public`, `search`, `tree` | `VF1` |
| `diagnostics` | use-cases README | `trace` | `VF9` |
| `editor` | use-cases README | `annotations`, `classes`, `properties`, `rules` | `VF2` |
| `git` | use-cases README | `branches`, `commits` | `VF3` |
| `io` | use-cases README | `document`, `export`, `forms`, `import`, `publish`, `reports`, `xlsx` | `VF8` |
| `metrics` | use-cases README | `analytics` | `VF7` |
| `ops` | use-cases README (declared, currently unused by US/UC) | `operations` | `VF9` |
| `org` | observed in legacy US | `groups`, `projects` | `VF17` |
| `platform` | use-cases README | `landing` | `VF13` |
| `projects` | observed in legacy US/UC (`UC-projects.fork`) | `fork`, `lifecycle` | `VF17` |
| `support` | use-cases README | `community`, `feedback`, `knowledge`, `roadmap`, `status`, `telemetry`, `tickets` | `VF12` |
| `team` | use-cases README | `comments`, `reviews` | `VF5` |

Rules:

1. No new L1 without a `vocabulary.yaml` change; `check_ids.py` rejects unlisted L1/L2.
2. `ops` is reserved: declared by the legacy catalog but has no US/UC. It may appear in
   requirements but not in new user stories until a use case exists.
3. The `VF*` column is the vision function that each domain realizes. Task 10 writes the
   inverse `VF → L1` links into `specs/use-cases/README.md`.

Two-segment legacy IDs (only `US-auth.keycloak-login`, `US-projects.fork`,
`UC-projects.fork`) are expanded to the three-segment target grammar with a fixed
subdomain: `auth → login`, `projects → lifecycle`. Example:
`US-projects.fork` → `US-projects.lifecycle.fork`. No other renames are allowed.

---

## 3. Vision functions: `F*` → `VF*`

Legacy `vision.md` numbers functions `F1`…`F17` with sub-functions `F2.1`, `F4.10`, etc.
The SDD corpus prefixes them with `V` to distinguish vision functions from feature IDs:

| Legacy | Target | Rule |
|---|---|---|
| `F<n>` | `VF<n>` | 1:1, same n |
| `F<n>.<m>` | `VF<n>.<m>` | 1:1, same n.m |
| `F*` in US/UC/ADR references | `VF*` | rewrite the token; keep surrounding prose |

Non-goals: no renumbering, no merging, no dropping of L2/L3 detail. `F2.1` → `VF2.1`.
Section 2.5 (MVP) and 2.6 (Roadmap) content is preserved in meaning.

---

## 4. Requirements: level conversion and triage

### 4.1 Functional requirements

`REQ-FUN.<AREA>.<tag>` → `REQ-FR-<domain>.<qualifier>.<action>` (one YAML per atomic ID).

`domain` and `qualifier` come from the legacy AREA, so the mapping is mechanical and
stable; `action` is the legacy semantic tag:

| Legacy AREA | `domain` | `qualifier` |
|---|---|---|
| `API` | `api` | `contract` |
| `DATA` | `data` | `model` |
| `INFRA` | `infra` | `platform` |
| `SECURITY` | `security` | `boundary` |
| `UI` | `ui` | `experience` |
| `PROCESS` | `process` | `workflow` |
| `INTEGRATION` | `integration` | `boundary` |
| `STACK` | `stack` | `technology` |
| `OPS` | `ops` | `operations` |
| `DOC` | `docs` | `content` |
| `SUP` | `support` | `service` |
| `ORG` | `org` | `organization` |
| `CROSS` | `cross` | `cross-cutting` |
| `PERF` | `perf` | `performance` |

Example: `REQ-FUN.API.rest-gitlab-alignment` → `REQ-FR-api.contract.rest-gitlab-alignment`.

Grouped files are split per logical ID and each section keeps its own scope and
acceptance criteria:

| Legacy file | Logical IDs | Target |
|---|---|---|
| `REQ-NFR.SECURITY.parser-query-fuzz-gates.md` | 20 (`FZ-*` workload profiles) | 20 `nonfun-req` YAMLs, one per profile, with the shared thresholds repeated as `keyFacts` |
| `REQ-USR.UI.public-landing.md` | 9 (`REQ-USR.UI.public-landing.*`) | 9 `fun-req`/`nonfun-req` YAMLs per §4.3 triage |

### 4.2 Non-functional requirements

`REQ-NFR.<AREA>.<tag>` → `REQ-NFR-<area>.<qualifier>.<attribute>`:

- `area` = lowercase legacy AREA (`security`, `data`, `api`, `infra`, `ops`, `ui`, `doc`,
  `integration`, `process`, `sup`, `cross`, `perf`).
- `qualifier` = ISO/IEC 25010 characteristic from §7 (lowercase kebab-case).
- `attribute` = legacy semantic tag.

Example: `REQ-NFR.SECURITY.parser-query-fuzz-gates` →
`REQ-NFR-security.functional-suitability.parser-query-fuzz-gates`.

### 4.3 `CON`, `USR`, `BIZ` triage

Legacy levels that are not `FUN`/`NFR` do not map 1:1 to a target level. Triage per
artifact, using this decision order:

| Legacy | Condition | Target |
|---|---|---|
| `CON` | Technical constraint on stack, infrastructure, deployment, or CI | `nonfun-req` (`area` = legacy AREA, qualifier = maintainability/portability/compatibility per §7) |
| `CON` | Policy, invariant, or prohibition that changes allowed behavior (write-path, RBAC, retention) | `business-rules/BR-<type>.<tag>.yaml` |
| `CON` | Environment-only fact with no testable obligation (geography, hosting model) | `vision.md` §2.7 (constraints and assumptions) |
| `USR` | Behavior of the system, testable with observable AC | `fun-req` |
| `USR` | User-facing outcome, one actor, one goal | `user-stories/US-*.feature` (derive from the existing US if one exists) |
| `USR` | Multi-actor or multi-step flow | `use-cases/UC-*.puml` |
| `BIZ` | Strategic goal, market position, value proposition | `vision.md` (`G*`, `P*`, `VF*`) |
| `BIZ` | Commercial or policy constraint with an enforceable obligation | `business-rules` |
| `PERF`/`ORG`/`CROSS` | Same as `NFR` when measurable | `nonfun-req` |
| `PERF`/`ORG`/`CROSS` | Organizational or scope statement without a metric | `vision.md` §2.7/§2.8 |

Every triaged artifact keeps its legacy ID in `migration-map.yaml` `legacy_ids`, and its
target ID in `target_ids`. A legacy artifact may produce several target IDs
(`split`); several legacy artifacts may collapse into one (`merged`).

### 4.4 Acceptance criteria

- Legacy `Критерии приёмки` lists become `acceptanceCriteria[]`.
- A legacy `—` placeholder becomes a `TBD-<area><n>` entry in `tbd` and a row in
  `specs/open-questions.md`; it never stays `—`.
- Criteria must be observable and measurable. Code paths, symbols, and source-file paths
  are removed. API endpoint paths stay only where the requirement is explicitly about the
  API surface.

---

## 5. ADR normalization

### 5.1 Status

| Legacy value | Target | Note |
|---|---|---|
| `Принято`, `ПРИНЯТО`, `ACCEPTED`, `УТВЕРЖДЕНО` | `ПРИНЯТО` | |
| `Предложено`, `ПРЕДЛОЖЕНО`, `PROPOSED`, `ЧЕРНОВИК` | `ПРЕДЛОЖЕНО` | drafts are proposals until accepted |
| `Изменено`, `Изменён` | `ПРИНЯТО` | add an amendment note with the change date |
| `Устарело`, `УСТАРЕЛО`, `DEPRECATED` | `УСТАРЕЛО` | |
| `Заменено`, `ЗАМЕНЕНО`, `SUPERSEDED` | `ЗАМЕНЕНО` | must name the superseding ADR |
| anything else | `ПРЕДЛОЖЕНО` + `WARN` | reported per file, resolved manually |

Date normalization: `ГГГГ-ММ-ДД`; `2026-08-01` stays; missing date → `TBD-*` + `WARN`.

### 5.2 Required header fields

Every ADR keeps its existing prose and gains the SDD contract header:

| Field | Content |
|---|---|
| `**Дата:**` | normalized ISO date |
| `**Статус:**` | normalized status |
| `**Домен:**` | L1 domain that the decision governs (or `platform`) |
| `**Поддомен:**` | L2 subdomain, or `architecture` for cross-cutting decisions |
| `**Требования-источники:**` | resolved `REQ-FR-*` / `REQ-NFR-*` / `BR-*` IDs |
| `**Решение (кратко):**` | one-sentence decision derived from `## Решение` |
| `**Ключевые ограничения:**` | constraints that the decision imposes |

The six sections (`Контекст`, `Требование-источник`, `Решение`, `Рассмотренные
альтернативы`, `Последствия`) are preserved verbatim; normalization never deletes
content. Non-conforming filenames are reported and renamed to
`ADR-<LEVEL>.<AREA>.<tag>.md`.

### 5.3 Requirement sources

`ADR` → requirement links resolve through `migration-map.yaml`:

1. Legacy `REQ-*` path/link → target ID from the row whose `legacy_ids` contains it.
2. No row or no target → `TBD-*` with a link to `specs/open-questions.md`.
3. Broken relative link (e.g. `requirements/branching-model.md`) → replaced by the
   existing `BR-PROCESS.*` rule or an ADR section; never left dangling.

`decided-by` relations are emitted only for targets that already exist at conversion
time (Phases 3 and 5).

---

## 6. `as is` / `to be` classification

Every US, UC, FR, and NFR carries `class: as is | to be`.

| Evidence | Class |
|---|---|
| The behavior is implemented and covered by a passing test that asserts it | `as is` |
| The behavior is implemented but untested | `as is` with a `TBD-*` for coverage |
| The artifact is marked planned (`Планируется`, `планируется`, draft status) | `to be` |
| No code path or test implements it | `to be` |
| Ambiguous (partial implementation) | `as is` for the implemented part, `to be` for the remainder; split the artifact |

The converter defaults to `to be` when no evidence exists and emits `WARN`. Evidence
must be a file path plus symbol, recorded in the YAML `keyFacts[].source` or in
`traceability.yaml`, not an assumption.

---

## 7. Quality attribute → ISO/IEC 25010

| Legacy `Атрибут качества` | ISO/IEC 25010 characteristic | Sub-characteristic default |
|---|---|---|
| Functionality | `functional-suitability` | `functional-correctness` |
| Usability | `usability` | `learnability` |
| Supportability | `maintainability` | `modifiability` |
| Reliability | `reliability` | `availability` |
| Security | `security` | `confidentiality` |
| Performance | `performance-efficiency` | `time-behaviour` |
| Interface | `compatibility` | `interoperability` |
| Implementation | `maintainability` | `analysability` |
| Physical | `portability` | `adaptability` |
| unknown | `functional-suitability` + `WARN` | — |

`normativeValues` carry `metric`, `target`, `current`, `phase`. `—` becomes `TBD-*`.

---

## 8. Dispositions and owners

| Disposition | Meaning | Required fields |
|---|---|---|
| `converted` | One legacy artifact → one target artifact | `target_path`, `target_ids` |
| `split` | One legacy artifact → several target artifacts | `target_paths`? No: one row per target, same `legacy_path` | `target_path`, `target_ids` per row |
| `merged` | Several legacy artifacts → one target artifact | `target_path`, `target_ids`, `notes` naming the merge |
| `archived` | Content preserved outside the SDD corpus (design, docs, ADR appendix, vision §2.7) | `target_path` optional, `notes` mandatory |

`owner` is the responsible role, not a person: `specs-maintainer` (default),
`domain-architect`, `qa-lead`, `platform-owner`.

`split` rows repeat the same `legacy_path`; `validate_map.py` accepts repeated
`legacy_path` only when every row for it is `split` or `merged`.

---

## 9. `traceability.ttl` consumers

The legacy graph is consumed by rules, skill-context files, the upstream
`aif-test-quality` skill, and `.ai-factory/scripts/sync-verifiedby.sh`. Every active
consumer is registered in `tools/sdd-migration/traceability-consumers.yaml` and checked
by `check_traceability_consumers.py`:

| Disposition | Meaning |
|---|---|
| `rewrite` | Points at `specs/traceability.yaml` after Task 27. |
| `keep-projection` | Keeps reading a generated TTL projection written from the YAML, because the tool or upstream skill does not parse YAML yet. |
| `keep-doc` | Mentions the legacy path in documentation without reading it. |

Historical artifacts (`plans/`, `patches/`, `evolution(s)/`, `archive/`, `qa/`,
`RESEARCH.md`, the QA reports) are excluded: they describe past work and are not part
of the cutover.

Until Task 27 the legacy gate reads the frozen corpus through
`traceability-validator.sh --legacy-root "$SPECS_LEGACY"` (or `TRACEABILITY_ROOT`);
the Makefile forwards `TRACEABILITY_ROOT`/`SPECS_LEGACY` and never hardcodes a path.
The `--legacy` mode of `scripts/ci/validate_traceability.py` is added once the
scaffold installs that file (Task 5) and is switched on in Task 27.

## 10. Known legacy defects to resolve during conversion

| Defect | Resolution |
|---|---|
| `use-cases/README.md` declares 48 UCs, the directory holds 55 | target README lists all 55; no ID renumbering |
| `user-stories/_matrix.md` links to a non-existent `use-cases.md` (269 broken links in the baseline) | matrix content moves to `traceability.yaml`; links are not carried forward |
| `ADR-DES.PROCESS.merge-request-strategy.md` references the missing `requirements/branching-model.md` | replaced by [BR-action.merge-request-workflow](../../specs/business-rules/BR-action.merge-request-workflow.yaml) (Task 7a) |
| `specs/ui/` is outside the SDD corpus | moved to `design/` (Task 7a) |
| `REQ-*` prose contains code paths and symbols | stripped in Phase 5 unless the requirement is API-scoped |
| Grouped requirement files hide 20 and 9 logical IDs | split in Phase 5 |
