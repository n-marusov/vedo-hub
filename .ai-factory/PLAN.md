# Implementation Plan: Review Suggestions — Validation-Surface Hardening

Branch: sdd-spec-migration (current; fast plan, no branch creation)
Created: 2026-12-14
Source: `$aif-review` of the SDD spec migration (suggestions S1–S12)

## Settings
- Testing: yes — every task that changes behaviour ships a test or a command-level proof
- Logging: verbose — structured events (`logger.info/warning/error("event.name", key=value)`) for Python, `INFO|WARN|ERROR` prefixes for shell
- Docs: no (warn-only) — update `docs/antora/.../testing.adoc` only where a documented command changes (Task 5)

## Scope Boundary

Five suggestions are already being delivered by the in-flight `$aif-fix` on the review
blockers and MUST NOT be re-planned here:

| Suggestion | Delivered by |
|---|---|
| S6 `description` truncated at 2000 chars without a marker | `$aif-fix` → `convert_req` (truncation marker + `req.description_truncated`) |
| S7 heading markers leak into `summary` (`#### R3: …`) | `$aif-fix` → `convert_req.clean_prose` |
| S8 hardcoded `topics: [billing, policy]` and `status: approved` on BRs | `$aif-fix` → `convert_req.build_br` |
| S10 `sanitize_ids` order-dependence + Russian substitution | `$aif-fix` → `convert_req.sanitize_ids` |
| S9 part 1 `normalize_adr` `.group("area")` on `None` | `$aif-fix` → `normalize_adr` |

Remaining scope: **S1, S2, S3, S4, S5, S9 part 2, S11, S12** → 9 tasks below.

## Tasks

### Phase 1 — Validation surfaces that are dead or duplicated

- [ ] **Task 1: Give the OpenAPI drift check an execution path** — S1
  - Files: `Makefile`, `lefthook.yml`, `tools/scripts/check-openapi-drift.sh`
  - Add `api-drift` make target; add a lefthook pre-commit job gated on
    `specs`, `specs/**`, `apps/services/api-gateway/docs/openapi.json`; call the target from `test-gates-fast`.
  - Logging: script already prints its operation/schema counts — keep; add `INFO [drift] scope: <files>` before the comparison.

- [ ] **Task 2: Delete the unreachable pre-commit configuration** — S2
  - Files: `tools/dockerfiles/.pre-commit-config.yaml`
  - The root `.pre-commit-config.yaml` is gone and lefthook is the only hook manager;
    the 14 hook definitions there also glob `specs/…`, which a gitlink cannot match.
    Remove the block (or move it under `tools/dockerfiles/scaffolds/` if it is still a scaffold asset) — no project path may silently keep hook definitions that never run.
  - Verification: `rg -n "pre-commit" tools/dockerfiles/` returns only intentional scaffold references.

- [ ] **Task 3: Narrow the ruff exclusion from a directory to the templated files** — S3
  - Files: `lefthook.yml`
  - Replace `exclude: "{.agents,scripts/ci}/**"` with `.agents/**` plus the explicit list of
    template-shipped validators in `scripts/ci/`, so any new in-repo file under `scripts/ci/` is linted.
  - Then fix whatever the newly covered files report (currently 67 findings) or list them individually with a comment naming the template as the source.

- [ ] **Task 4: Run traceability once, with one environment contract** — S4
  - Files: `Makefile`, `tools/scripts/specs-validate.sh`
  - `test-gates-fast` runs the TTL gate twice (via `specs-validate.sh` and directly) and the two
    paths disagree: `Makefile:805` accepts `SPECS_LEGACY` as an alias, `specs-validate.sh:93` reads only `TRACEABILITY_ROOT`.
  - Keep a single run; define one variable contract (`TRACEABILITY_ROOT` primary, `SPECS_LEGACY` alias resolved in one place) and pass it explicitly.
  - Logging: `INFO [traceability] legacy root: <path|none>` exactly once.

- [ ] **Task 5: Make `traceability-validator.sh` honest about its flags** — S5
  - Files: `tools/scripts/traceability-validator.sh`, `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc`
  - Collapse the two byte-identical `if/else` branches; forward `--json` and `--strict` to the Python checker, or reject them with a non-zero exit and a message. Docs at `testing.adoc:217` promise `--json` — either implement it or remove the claim.
  - Acceptance: `bash tools/scripts/traceability-validator.sh --json` exits 0 and emits JSON, or exits non-zero with an explicit "unsupported" message; the doc matches.

### Phase 2 — Tooling robustness

- [ ] **Task 6: Count the leftover buckets in the inventory** — S11
  - Files: `tools/sdd-migration/inventory.py`
  - `verify_counts` omits `adr_other` / `requirement_other`, so a renamed artifact passes the
    inventory check and only fails later in `validate_map`. Add both buckets with expected `0`.
  - Test: feed a synthetic inventory containing one `adr_other` artifact; assert non-zero exit and a named event.

- [ ] **Task 7: Guard the remaining latent crashes** — S9 part 2
  - Files: `tools/sdd-migration/convert_us.py`, `tools/sdd-migration/convert_uc.py`, `tools/sdd-migration/validate_map.py`
  - `l1, l2 = legacy_id.split(".")` raises on a single-segment id; `validate_map` raises `AttributeError` on an empty YAML document.
    Return after a `WARN` (or skip the row) instead of raising; count skipped rows in the run summary.
  - Test: one-segment id and empty-YAML fixtures assert `WARN` + no exception.

### Phase 3 — Regression guards

- [ ] **Task 8: Cover the converter primitives the current suite skips** — S12
  - Files: `tools/sdd-migration/tests/test_convert_req.py` (+ fixtures)
  - Table-driven cases for `chunk_map` (grouped file, unknown id), `meta` (section override),
    `section`, `fact_ids` (spacing + cap), `sanitize_ids` (determinism across `PYTHONHASHSEED`), `nfr_values` (metric/threshold precedence).
  - BDD naming: `[Condition]_[Action]_[ExpectedResult]`
  - Anti-patterns: see `.ai-factory/rules/test-quality.md`

- [ ] **Task 9: Pin the gate wiring so it cannot regress silently** — S1/S2/S3/S4 guard
  - Files: `tests/gates/test_specs_wiring.sh` (new), `Makefile` (call it from `test-gates-fast`)
  - Assert: `lefthook dump` registers `specs-fast` and `specs-full`; every `specs-validate*` job in
    `deploy/ci/gitlab-ci.yml` lists the bare `specs` gitlink in `changes` and has no `git submodule` in `before_script`;
    `test-gates-full` invokes `--full`; `ruff` exclusion does not name the whole `scripts/ci/` directory.
  - This is the regression test for the four blockers that only a command could catch.

## Files to Modify

- `lefthook.yml` — api-drift job, ruff exclusion scope
- `Makefile` — `api-drift`, single traceability run, wiring test
- `deploy/ci/gitlab-ci.yml` — (guard only; asserted by Task 9)
- `tools/scripts/check-openapi-drift.sh` — scope log line
- `tools/scripts/traceability-validator.sh` — flag handling, branch collapse
- `tools/scripts/specs-validate.sh` — single env contract
- `tools/dockerfiles/.pre-commit-config.yaml` — remove dead hook block
- `tools/sdd-migration/inventory.py` — leftover buckets
- `tools/sdd-migration/convert_us.py`, `convert_uc.py`, `validate_map.py` — latent guards
- `tools/sdd-migration/tests/test_convert_req.py` + fixtures — primitive coverage
- `tests/gates/test_specs_wiring.sh` — new gate
- `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` — `--json` claim

## Risks & Considerations

- **Corpus is mid-fix.** `specs/` is being regenerated by the running `$aif-fix`; start this plan only
  after that fix lands and the corpus is committed, otherwise hook/gate assertions test a moving tree.
- **Task 3 surfaces 67 pre-existing findings.** Budget for either fixing them or listing them with a
  comment; do not silently reintroduce a directory-wide exclusion.
- **Task 4 touches a documented env var.** `SPECS_LEGACY` may be set in someone's shell; keep it working
  as an alias and log the resolved value.
- **Task 9 asserts on config text.** Keep assertions structural (parse YAML with python, `lefthook dump`),
  not grep-on-substring, so reformatting does not break the gate.

## Test Coverage

- Python: `pytest tools/sdd-migration/tests` — primitives (Task 8), inventory buckets (Task 6), latent guards (Task 7).
- Shell: `tests/gates/test_specs_wiring.sh` (Task 9); `bash -n` on every touched script.
- Command-level proof for Tasks 1–5: run the wired target and show exit 0 plus the new log line.
- Traceability: these tests cover tooling, not requirements — `specs/traceability.yaml` stays untouched by
  this plan (no `vdo:TestSuite` entries for `tools/**`); state this explicitly in the commit message.

## Acceptance Criteria

- [ ] `bash tools/scripts/specs-validate.sh --fast` and `--full` exit 0
- [ ] `pytest tools/sdd-migration/tests` green; `ruff check tools/sdd-migration scripts/ci` clean for in-repo files
- [ ] Test Quality Score (TQS) ≥ bronze (6.0); no B1–B7 anti-patterns
- [ ] `lefthook run specs-fast` and `make api-drift` exit 0; `tests/gates/test_specs_wiring.sh` exit 0
- [ ] No hook/CI target remains that nothing invokes
- [ ] `docs/antora/.../testing.adoc` matches the actual flag surface

## Commit Plan

| # | Tasks | Message |
|---|---|---|
| 1 | 1–3 | `chore(hooks): give every validation surface an execution path` |
| 2 | 4–7 | `refactor(gates): single traceability run, honest flags, latent-crash guards` |
| 3 | 8–9 | `test(sdd): cover converter primitives and pin the gate wiring` |
