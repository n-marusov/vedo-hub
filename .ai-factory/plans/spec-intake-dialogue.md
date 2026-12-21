# Implementation Plan: Spec Intake Dialogue (owner ↔ Intake) for closing `specs/open-questions.md`

Branch: `feature/sdd-spec-migration` (stay; no branch switch)
Created: 2026-12-14

## Settings
- Testing: yes (TDD for the harness; test-annotation quick wins in the coverage triage)
- Logging: verbose
- Docs: yes (mandatory docs checkpoint: Antora developer-guide page + `tools/spec-intake/README.md` + `AGENTS.md` map update)

## Roadmap Linkage
Milestone: "none"
Rationale: this is specification debt closure (35 registry rows, 754 TBD tokens); no roadmap milestone owns it, and the decisions it produces feed M10/M11 scope rather than a milestone deliverable.

## Research Context
Source: `.ai-factory/RESEARCH.md` (Active Summary) + exploration session 2026-12-14.

Goal: run a bounded owner ↔ Intake dialogue (protocol of `aiplatform-backend` Millstones) over `specs/open-questions.md` and close all 35 rows: 6 business decisions, 29 mechanical gaps.

Facts (verified against the repos):
- Registry: 35 rows (`TBD-api1`, `TBD-api2`, `TBD-process3`, `TBD-auth4`, `TBD-public5`, `TBD-infra6`, `TBD-adr1..9`, `TBD-req1`, `TBD-trace`, 14 × `TBD-cov*`, `TBD-cb252b54`, `TBD-316973b9`, `TBD-acd028d8`, `TBD-8a55cd23`).
- Blast radius: 754 token occurrences in ~515 files. `TBD-process3` = 380/171, `TBD-trace` = 160/160, `TBD-cov*` = 133/133, `TBD-req1` = 21/12, `TBD-adr*` + template = 34/26.
- `TBD-cov*` are **coverage waivers** written by `tools/sdd-migration/find-uncovered-p0.py --waive`. 117 of 192 P0 requirements have no `Validates:` evidence; `tools/sdd-migration/check_traceability.py` fails if a P0 requirement loses its waiver without coverage or priority change.
- `TBD-process3` is used as `metric/target/measurement` placeholder in 170 requirement/business-rule YAMLs; closure needs concrete values, not prose.
- `.ai-factory/RESEARCH.md` already records decisions for `/api/v1/ontologies/*` removal, project-scoped REST, capability scopes, separate serving store — the dialogue ratifies and turns them into measurable values.
- Protocol invariants worth copying (verified): one machine-readable ```aif-statement``` block; business gap = `owner` + non-empty `options`; technical gap never reaches the owner; one question per `(round, subject)` with idempotency key; 3 rounds, 10 owner answers/run, ≤1200-char answer; empty answer is a failure; parser rejection escalates instead of retrying.
- Adaptation required: the experiment's frozen Intake ran **without repository access**; here the subject *is* the corpus. Intake must cite `path:line`.
- Environment: `python` 3.13.5 has PyYAML + pytest; `python3` lacks PyYAML. `sdd-specs` / `sdd-specs-write` MCP servers are configured but currently disconnected (30 s npx timeout) — writes go through `sdd-mcp` when available, otherwise through the documented fallback (manual edit + validators + reindex, `specs/AGENTS.md`).
- Authority (user decision): the owner **agent** decides; the human reviews ADR diffs before commit. Coverage scope (user decision): triage only — evidence mapping + owner decision on demote/milestone; new tests are a separate plan.

## Commit Plan
- **Commit 1** (after tasks 1-3): `feat(spec-intake): add registry census, statement parser, run state machine`
- **Commit 2** (after tasks 4-6): `feat(spec-intake): add sweep, closure verifier, CLI and gate wiring`
- **Commit 3** (after task 7): `docs(spec-intake): add protocol skill and owner role prompts`
- **Commit 4** (after tasks 8-10): submodule `docs(specs): close ADR-link, legacy-id and traceability gaps` + parent `chore(specs): bump corpus after mechanical TBD closure`
- **Commit 5** (after task 11): submodule `docs(specs): decide API surface questions (TBD-api1/2, public5, infra6)` + parent bump
- **Commit 6** (after task 12): submodule `docs(specs): decide HITL and capability model (TBD-process3, auth4)` + parent bump
- **Commit 7** (after tasks 13-14): submodule `docs(specs): close P0 coverage waivers and open-questions registry` + parent bump
- **Commit 8** (after task 15): `feat(ci): enforce spec-intake closure gate`

## Tasks

### Phase 1: Harness (TDD, tests first)

- [ ] Task 1: Registry and token-census module
  Write tests first, then implement `tools/spec-intake/registry.py`:
  - parse `specs/open-questions.md` rows (ID, question, source, affects, owner, status) without a Markdown library; return `dict[str, RegistryRow]`;
  - census: for each `TBD-*` in `specs/**` (`.md`, `.yaml`, `.yml`, `.feature`, `.puml`, `.dbml`), count occurrences and files; exclude `specs/open-questions.md` from the artifact count;
  - inputs for the closure predicate: `tools/sdd-migration/test-coverage.json` coverage map, requirement `priority`/`status`/`tbd` from YAML;
  - CLI-free pure functions; deterministic ordering.
  Tests: `tools/spec-intake/tests/test_registry.py` over a fixture corpus `tools/spec-intake/tests/fixtures/corpus/` (mini `open-questions.md`, 3 YAMLs, 2 ADRs); cases: table parsed with status/owner, token counted once per file, registry excluded, unknown token reported, malformed table → explicit error.
  BDD naming for test functions: `[Condition]_[Action]_[ExpectedResult]`.
  LOGGING: `[spec-intake.registry]` DEBUG per parsed row, INFO summary `rows=N open=M`, WARN on malformed row; level via `SPEC_INTAKE_LOG_LEVEL` (default DEBUG).
  Files: `tools/spec-intake/registry.py`, `tools/spec-intake/tests/conftest.py`, `tools/spec-intake/tests/test_registry.py`, `tools/spec-intake/tests/fixtures/corpus/**`.

- [ ] Task 2: Statement parser and validator
  Tests first, then `tools/spec-intake/statement.py`; contract `kind=decision`:
  ```json
  {"kind":"decision","run":"r5-api-surface","subject":["TBD-api1"],
   "cells":{"3.2":"..."},
   "citations":["specs/adr/ADR-...md:31"],
   "criteria":[{"id":"AC-1","subject":"TBD-api1","class":"deterministic",
                "check":"grep -rc ...","expect":"0","text":"..."}],
   "gaps":[{"subject":"TBD-public5","cell":"3.2","code":"decision_open",
            "reason":"...","owner":"domain-architect","options":["A: … — цена: …"]}],
   "risk":{"tier":"medium","reasons":["..."]}}
  ```
  Rules: exactly one fenced ```aif-statement``` block; `kind == "decision"`; every `subject` is an `open` registry row; business gap ⇔ `owner` + non-empty `options` (and vice versa); technical gap requires `code` from the taxonomy (`statement_section_missing`, `evidence_missing`, `closure_blocked`, `task_description_has_tbd`, plus experiment codes) and a resolvable `citation`; `risk.tier ∈ {low,medium,high}`; every `criteria[].check` is a shell command with `expect`; citations must resolve to an existing `path` and an in-range line.
  Tests: `tools/spec-intake/tests/test_statement.py`; cases: no block / two blocks / bad JSON / kind not decision / business gap without options / technical gap with options / unknown subject / unresolvable citation / missing risk / valid block.
  LOGGING: `[spec-intake.statement]` INFO `parsed run=… subjects=… gaps=business/technical`, WARN per rejected rule, ERROR on contract violation; no PII.
  Files: `tools/spec-intake/statement.py`, `tools/spec-intake/tests/test_statement.py`.

- [ ] Task 3: Run state machine and dialogue ledger
  Tests first, then `tools/spec-intake/run.py`:
  - run directory `.ai-factory/spec-intake/runs/<run-id>/` with `run.json` (state, round, subjects, answers count, verdict), `dialogue.jsonl` (append-only), `statements/round-<N>.md`, `decisions/<subject>.json`;
  - transitions: `new → statement(N) → (technical gaps → rejected_for_intake) | (business gaps → awaiting_owner) → statement(N+1) … → verdict → decided → closed`;
  - limits: `max_rounds=3`, `max_answers=10`, `max_answer_chars=1200`; one answer per `(round, subject)` with idempotency key `run:owner:<round>:<subject>`; duplicate key with different text → error; empty/whitespace answer → error; technical gap → `technical_gap_unclosed` error, never an owner question;
  - verdict: only when no business gaps remain; exactly one occurrence of `Принимаю` or `Отклоняю`; rejection is terminal with reason;
  - every transition validates that the previous state's prerequisites hold.
  Tests: `tools/spec-intake/tests/test_run.py`; cases: happy path with 2 rounds; round cap; answer cap; duplicate answer; empty answer; technical gap escalation; verdict with both words; verdict before gaps closed; unknown subject.
  LOGGING: `[spec-intake.run]` DEBUG per transition with `run/round/state`, INFO `run=<id> round=N gaps=business:… technical:…`, WARN on retry/idempotency hit, ERROR on invalid transition.
  Files: `tools/spec-intake/run.py`, `tools/spec-intake/tests/test_run.py`.

### Phase 2: Closure mechanics

- [ ] Task 4: Sweep engine (text-level, idempotent)
  Tests first, then `tools/spec-intake/sweep.py`. The engine applies a reviewable closure plan (`closure/<run>.json`) — never a blind regex over the corpus:
  - ops: `remove_tbd_item` (drop `- TBD-x` under `tbd:`, keep `tbd: []` when empty), `replace_line` (exact old line → new line, count=1), `quality_values` (replace `metric`/`target`/`measurement`/`verification` values inside a `quality:` or `acceptanceCriteria` block), `prose_replace` (ADR prose bullet);
  - guards: path must be under `specs/` and not `specs/index/**` / `specs/manifest.json`; `expected_sha256` per file; dry-run by default (`--check` prints a unified diff, `--apply` writes); re-running `--check` after `--apply` yields an empty diff; text edits only — no YAML round-trip (comments, key order, formatting preserved).
  Tests: `tools/spec-intake/tests/test_sweep.py` + fixture YAML/ADR files; cases: idempotent re-apply, comment/format preservation, sha mismatch → refuse, path outside `specs/` → refuse, generated path → refuse, partial-plan failure rolls back the file set, empty diff when nothing matches.
  LOGGING: `[spec-intake.sweep]` DEBUG per op with `path/line`, INFO `planned=… changed=… skipped=…`, WARN on already-applied op, ERROR on guard violation/rollback.
  Files: `tools/spec-intake/sweep.py`, `tools/spec-intake/tests/test_sweep.py`, `tools/spec-intake/tests/fixtures/sweep/**`.

- [ ] Task 5: Closure verifier
  Tests first, then `tools/spec-intake/verify.py`. Predicate per subject:
  1. registry row `status=closed` and its decision reference resolves to an existing file;
  2. decision record exists with non-empty `decision`, `boundaries`, `criterion`, `revision`, `ratified_by`, `evidence[]` (each path exists);
  3. token count in `specs/**` excluding `specs/open-questions.md` is 0;
  4. `TBD-cov*`: coverage entry exists in `tools/sdd-migration/test-coverage.json` **or** requirement `priority != P0` **or** `status=deleted` (the validator constraint);
  5. every `criteria[].check` runs from repo root, exit 0, and its output matches `expect`;
  6. `--with-gates` additionally runs `bash tools/scripts/specs-validate.sh --fast`, `python scripts/ci/build_manifest.py --check`, `python scripts/ci/build_index.py --check`.
  Exit codes: `0` all closed, `1` open subjects, `2` invalid run/plan. Never reports success when a command is missing or its input cannot be read (fail closed).
  Tests: `tools/spec-intake/tests/test_verify.py`; cases: all predicates pass; token remains; registry still `open`; missing decision field; cov waiver removed without coverage/priority change; failing criterion; missing gate command → exit 2; `--with-gates` with a stub script.
  LOGGING: `[spec-intake.verify]` INFO per subject `subject=… closed=… reason=…`, DEBUG per predicate, ERROR on missing tooling.
  Files: `tools/spec-intake/verify.py`, `tools/spec-intake/tests/test_verify.py`.

- [ ] Task 6: CLI, invocation paths, baseline census
  Implement `tools/spec-intake/cli.py` (argparse, subcommands `census`, `run new|status|next|answer|statement`, `decide`, `sweep`, `verify`, `report`; `--json` output, `--log-level`), `tools/spec-intake/README.md`, then wire invocation:
  - `Makefile`: `specs-intake-test` (`python -m pytest tools/spec-intake/tests -q`), `specs-intake-verify` (`python tools/spec-intake/cli.py verify --all --with-gates`), `specs-intake-report`;
  - `lefthook.yml`: add `tools/spec-intake/**` to the `specs-validate-fast` glob and a `spec-intake-tests` pre-push job;
  - `deploy/ci/gitlab-ci.yml`: `specs-intake` job running `make specs-intake-test` (changes: `tools/spec-intake/**`, `specs`, `specs/**/*`).
  Run `python tools/spec-intake/cli.py census --out .ai-factory/spec-intake/census.json`, commit the census and record the environment facts (`python` has PyYAML; `sdd-specs-write` availability) in the README.
  Acceptance: every declared target/job is executed once and fails when its inputs are broken (RULE 10); tests green; `ruff check --fix tools/spec-intake && ruff format tools/spec-intake`.
  LOGGING: `[spec-intake.cli]` INFO per command with `run/exit`, DEBUG args; JSON logs when `--json`.
  Files: `tools/spec-intake/cli.py`, `tools/spec-intake/README.md`, `Makefile`, `lefthook.yml`, `deploy/ci/gitlab-ci.yml`, `.ai-factory/spec-intake/census.json`.

### Phase 3: Protocol skill and roles

- [ ] Task 7: `spec-intake` skill package
  Create `.agents/skills/spec-intake/SKILL.md` + references, encoding the experiment invariants and the vedo-hub adaptations:
  - `references/STATEMENT-SCHEMA.md` — the `decision` contract, gap taxonomy, citation rules, verdict protocol;
  - `references/OWNER-PRODUCT.md`, `references/OWNER-ARCHITECT.md` — owner role prompts (answer format `Ответ/Почему/Границы/Критерий/Пересматриваем если`, ≤1200 chars, no code facts, verdict line when asked to approve, risk calibration);
  - `references/DECISION-CLASSES.md` — the 10 classes (process3, auth4, api1, api2, public5, infra6, trace, req1, cov*, adr*), blast radius, owner routing, dependency order;
  - `references/RUNBOOK.md` — exact command sequence per run, subagent context separation (owner sees only the question payload), budgets, review gate (human reviews ADR diffs before commit).
  Acceptance: skill files render as valid Markdown, every CLI command referenced exists, no invented `sdd-mcp` tool names (only those in `.agents/skills/sdd/references/TOOLS.md`).
  Files: `.agents/skills/spec-intake/**`.

### Phase 4: Mechanical closure runs

- [ ] Task 8: Run `r1-adr-links` — 13 subjects (`TBD-adr1..9`, `TBD-cb252b54`, `TBD-316973b9`, `TBD-acd028d8`, `TBD-8a55cd23`)
  Intake subagent (grounded, `path:line`) builds one statement; technical gaps only. Actions per row: restore the missing ADR/requirement link when the artifact exists under another ID (cite it), otherwise remove the dangling reference and record the rationale in the ADR. Apply via `/sdd update` when `sdd-specs-write` answers, else closure plan + `sweep --apply`; then `verify`. Close the 13 registry rows with decision references.
  Acceptance: `verify --run r1-adr-links` exit 0; `specs-validate.sh --fast` green; `build_manifest/index --check` green.
  LOGGING: `[spec-intake.r1]` INFO per subject decision, DEBUG per citation check.
  Files: `specs/adr/*.md`, `specs/adr/ADR-DES.INFRA.ai-orchestration-service-strategy.md`, `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r1-adr-links/**`.

- [ ] Task 9: Run `r2-legacy-ids` — `TBD-req1`
  Locate the 9 unknown atomic IDs in `tools/sdd-migration/logs/*.jsonl` (`req.unknown_id`) and `tools/sdd-migration/migration-map.yaml`; restore the requirement or drop the dangling reference in the 12 affected artifacts; apply; close the row.
  Acceptance: `verify --run r2-legacy-ids` exit 0; no new `validate_references` errors.
  LOGGING: `[spec-intake.r2]` INFO per resolved ID with source (`log path:line` or `migration-map`), WARN for IDs with no evidence.
  Files: `specs/fun-req/**`, `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r2-legacy-ids/**`.

- [ ] Task 10: Run `r3-trace` — `TBD-trace` (160 files)
  Intake builds an evidence table: for each FR with `tbd: [TBD-trace]`, derive `source` from `tools/sdd-migration/migration-map.yaml` and logs; where no source exists, emit a business gap with options (record `source.assumptions: ["legacy: источник не зафиксирован при миграции"]` vs delete the requirement) — the owner agent decides per batch, not per file. Apply per batch (max 40 files per sweep), re-verify after each batch.
  Acceptance: 0 `TBD-trace` tokens outside the registry; every affected FR has non-empty `source.userStory|useCase|businessRules` or an explicit `legacy:` assumption; `verify --run r3-trace` exit 0.
  LOGGING: `[spec-intake.r3]` INFO per batch `batch=k files=n restored=m assumptions=k`, DEBUG per requirement.
  Files: `specs/fun-req/**`, `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r3-trace/**`.

### Phase 5: Owner decisions

- [ ] Task 11: Run `r5-api-surface` — `TBD-api1`, `TBD-api2`, `TBD-public5`, `TBD-infra6`
  Intake round 1 asks only the residual business boundary (e.g. “плоский `/ontologies/{id}` — поддерживаемый публичный контракт или внутренний?”), citing RESEARCH/ADR evidence; owner agent (domain-architect persona) answers; Intake derives the ADR/REQ/contract edits and a closure plan. Apply, reindex, close rows, present the ADR diff for the human review gate, then commit.
  Acceptance: 0 tokens for the 4 subjects; ADRs `organization-rest-endpoints`, `rest-graphql-mutation-boundary`, `protocol-stack-strategy`, `graphql-sparql-split-strategy`, publishing ADRs updated or explicitly “no change” with rationale; `specs-validate --fast`, `build_* --check` green; `verify --run r5-api-surface` exit 0.
  LOGGING: `[spec-intake.r5]` INFO per round/question/answer length, DEBUG per derived edit.
  Files: `specs/adr/**`, `specs/contracts/**` (only if the contract changes), `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r5-api-surface/**`.

- [ ] Task 12: Run `r6-hitl-capability` — `TBD-process3`, `TBD-auth4` (393 occurrences)
  Intake produces the quality-value table by `characteristic/subcharacteristic` (maintainability 21, functional-suitability 19, reliability 13, security 10, usability 7, portability 6, performance 2, plus 92 business-rule/FR files) and the capability-model statement (bot-user vs `principal_type`); owner agents answer with high-risk calibration (conservative, minimal scope); Intake applies the table, updates `REQ-NFR.*`, `BR-*`, `ADR-DES.SECURITY.gitlab-like-organization-model`, `ADR-DES.SECURITY.nl-query-opt-in-mandate`, `known-issues.md` links; human reviews the ADR diff before commit.
  Acceptance: 0 tokens for both subjects; every affected YAML has concrete `metric/target/measurement/verification` (no placeholder text); `check_traceability.py` green (no P0 waiver removed without coverage/priority change); `verify --run r6-hitl-capability` exit 0.
  LOGGING: `[spec-intake.r6]` INFO per subcharacteristic batch and per ADR edit, WARN for files needing manual override.
  Files: `specs/nonfun-req/**`, `specs/fun-req/**`, `specs/business-rules/**`, `specs/adr/**`, `specs/known-issues.md`, `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r6-hitl-capability/**`.

- [ ] Task 13: Run `r4-coverage` — 14 `TBD-cov*` subjects (117 P0 requirements)
  Triage (no new tests): build `triage.json` per requirement — `{id, area, priority, implemented_capability, candidate_tests, decision}`; annotate existing tests with `Validates:` where evidence is real (comment-only edits, per-service batches), otherwise the owner decides `demote` (P0→P1) or `delete` (status `deleted` + registry reference to a follow-up plan). Regenerate coverage: `python tools/sdd-migration/build_traceability.py`; remove waivers only where the closure predicate allows.
  Acceptance: 0 `TBD-cov*` tokens; `check_traceability.py` green; `test-coverage.json` regenerated; touched service tests green (targeted: `go test ./<pkg>`, `pytest <file>`, `cargo test <module>`); `verify --run r4-coverage` exit 0.
  LOGGING: `[spec-intake.r4]` INFO `annotated=n demoted=n deleted=n`, DEBUG per requirement decision, WARN for requirements without evidence.
  Files: `tools/sdd-migration/test-coverage.json`, affected test files under `apps/services/**` and `tests/**`, `specs/fun-req/**`, `specs/nonfun-req/**`, `specs/open-questions.md`, `.ai-factory/spec-intake/runs/r4-coverage/**`.

### Phase 6: Close-out, docs, gates

- [ ] Task 14: Registry close-out and final verification
  Set all 35 rows to `closed` with decision references; rewrite the summary table (counts, blocking flags) and the closing section; regenerate `specs/manifest.json` and `specs/index/`; commit submodule + parent bump.
  Acceptance: `python tools/spec-intake/cli.py verify --all --with-gates` exit 0; `specs/index/gaps.jsonl` has no `"type":"tbd"` row with `"status":"open"` (closed rows stay as history); `bash tools/scripts/specs-validate.sh --fast` green; `python -m pytest tools/spec-intake/tests scripts/ci/tests -q` green; documented edge cases from tasks 1-5 re-run.
  LOGGING: `[spec-intake.closeout]` INFO per gate with exit code, ERROR on first failure (fail closed).
  Files: `specs/open-questions.md`, `specs/manifest.json`, `specs/index/**`, `specs/traceability.yaml` (only if validators require regeneration).

- [ ] Task 15: Gate flip and documentation checkpoint
  Turn the closure gate into a blocking CI job (`specs-intake-closure`) and a `make specs-intake-verify` dependency of `test-gates-fast`; document the protocol in `docs/antora/developer-guide/modules/ROOT/pages/spec-intake.adoc`, add the tool/skill to `AGENTS.md` project map, and finish `tools/spec-intake/README.md`.
  Acceptance: `make specs-intake-test`, `make specs-intake-verify`, `make test-gates-fast` executed after the last edit and green; Antora page included in the nav; AGENTS.md lists `tools/spec-intake/` and `.agents/skills/spec-intake/`.
  LOGGING: `[spec-intake.docs]` INFO checkpoint path; WARN when a docs target is missing.
  Files: `deploy/ci/gitlab-ci.yml`, `Makefile`, `docs/antora/developer-guide/modules/ROOT/pages/spec-intake.adoc`, `docs/antora/developer-guide/modules/ROOT/nav.adoc`, `AGENTS.md`, `tools/spec-intake/README.md`.

## Acceptance Criteria
- [ ] `python -m pytest tools/spec-intake/tests -q` green after the last edit
- [ ] Test Quality Score (TQS) ≥ bronze (6.0) for new tests; no B1-B7 anti-patterns (`.ai-factory/rules/test-quality.md`)
- [ ] BDD naming in test functions: `[Condition]_[Action]_[ExpectedResult]`
- [ ] Traceability: after test tasks, run `python tools/sdd-migration/build_traceability.py` and `python tools/sdd-migration/check_traceability.py`; harness tests carry no `Validates:` (process tooling) and this is stated in the plan report; `test-coverage.json` unchanged except by Task 13
- [ ] `python tools/spec-intake/cli.py verify --all --with-gates` exit 0 — every registry row `closed`, 0 tokens outside the registry, decision records complete
- [ ] `bash tools/scripts/specs-validate.sh --fast` and `python scripts/ci/build_manifest.py --check` / `build_index.py --check` green
- [ ] `make specs-intake-test`, `make specs-intake-verify`, `make test-gates-fast` have a verified invocation path and fail closed when tooling or inputs are missing
- [ ] `ruff check --fix tools/spec-intake && ruff format tools/spec-intake` clean
- [ ] `AGENTS.md` and the Antora developer-guide page list the new tool and skill
- [ ] ADR diffs from Tasks 11-12 reviewed by a human before commit (user decision: agent decides, human reviews ADRs)
