# Project Rules

> This file declares top-level project rules, constraints, and axioms that guide AI agent behavior.
> More specific rules by area (API, frontend, backend, database) may be created in `.ai-factory/rules/`.

## Working with the Repository

1. **Shell commands must be decomposed** — do not chain `cd` with `&&`. Use separate steps.
2. **Read before edit** — understand full context before modifying files.
3. **Run tests after changes** — verify the relevant test suite passes.
4. **Use `$aif-plan` for new features** — plan before implementing.
5. **Use `$aif-fix` for bugs** — structured bug fix workflow.
6. **Keep AGENTS.md updated** — structural changes require AGENTS.md updates.
7. **Use Lefthook for pre-commit hooks** — all pre-commit validation (linting, formatting, type-checking) must be configured via `lefthook.yml` at the project root. Run `lefthook install` after cloning. See `.ai-factory/references/lefthook.md` for configuration reference.

## Planning

1. **Reference specification artifacts in plan tasks** — every task in a plan must cite the concrete specification artifact(s) it implements (requirement/ADR/BR/UC/US ID plus exact `specs/...` path); phase DoD must state which specification acceptance criteria that phase verifies.
2. **Commit after each plan phase** — during plan implementation, commit after each phase once its DoD acceptance criteria pass, using the commit message defined for that phase in the plan's Commit Plan.
3. **Never expand plan scope during `$aif-improve`** — plan refinement must preserve the feature scope; do not add new capabilities, milestones, or unrelated tasks. If scope expansion is genuinely required, ask the user explicitly for approval before changing the plan.

## Code Quality

1. **Structured logging** — all services must use structured JSON logging with trace context.
2. **Health endpoints** — every service must expose `/health` and `/ready` endpoints.
3. **OpenTelemetry** — trace context must propagate across all inter-service calls.
4. **Error codes** — use domain-prefixed error codes (e.g., `CLI-TICKET-NOT-FOUND`).
5. **No stub markers** — production code must not contain `[STUB]` prefixes or stubbed versions.
6. **Docker quality gate** — the quality gate must verify Docker container builds, docker-compose startup, and health status of all services.
7. **Milestone Docker gate** — at every milestone completion, run `tests/test_milestone_docker_gate.sh` as a mandatory gate. All services must build successfully and report healthy before the milestone can be marked complete. The gate is also wired into CI via `tests/run_all_tests.sh`.
8. **Linter/formatter compliance** — `$aif-implement` must follow linter and formatter configurations defined in each service project. After implementation, run the project's linter and formatter on all changed files: `ruff check --fix && ruff format` for Python services, `biome check --fix` for TypeScript/Vue services. Fix any issues before marking a task complete.
9. **uv is the Python package manager** — all Python services must use `uv` (not pip) for dependency management, both locally (`uv sync`) and in Docker (`uv sync --frozen --no-dev --no-editable`). Use `uv lock` to generate and commit `uv.lock` alongside `pyproject.toml` for reproducible builds. Two-stage Docker builds are mandatory: builder stage with `uv sync`, runtime stage with `uvx`/`uv` or the `.venv` copied.
10. **Validation gates fail closed** — every declared validation gate must have an invocation path (hook task, make target, or CI job) verified by running it; a gate whose required tooling is missing or broken, or whose input cannot be read, must fail instead of reporting success.

## Domain Terminology

1. **Follow the glossary for naming** — when naming domain entities, types, fields, error codes, and API surfaces in code, use the canonical terms defined in `specs/glossary.md` (e.g., `Ontology`, `Project`, `Group`, `Commit`, `Branch`, `MergeRequest`, `Triple`, `Class`); do not invent synonyms, abbreviations, or translations that diverge from the glossary's canonical English term in parentheses.

## Contract-First Frontend Development

1. **Verify design contract before frontend work** — before planning or implementing any frontend GUI, the agent must confirm that the necessary tokens, components, states and routes exist in `design/tokens.json`, `design/manifest.json` and `design/gui-tree.yaml`; if something is missing, the implementation plan must include updating the contract before or together with the code. Do not create `.pen` files and do not use Pencil/Penpot as a source of truth — see `specs/adr/ADR-DES.UI.design-system-contract.md`.

## Reference Files

- `.ai-factory/DESCRIPTION.md` — Project specification
- `.ai-factory/ARCHITECTURE.md` — Architecture guidelines
- `.ai-factory/rules/base.md` — Codebase conventions
- `.ai-factory/references/lefthook.md` — Lefthook Git hooks manager reference (install, configuration, commands, scripts, best practices)
- `specs/traceability.yaml` — Artifact traceability graph (RDF Turtle)
- `AGENTS.md` — Project structure map for AI agents

## Traceability

1. **Keep traceability.yaml up to date** — every new or modified artifact (service, command, test suite, security boundary, error code, deployment config) must be reflected in `specs/traceability.yaml`.
2. **Always run change impact analysis via traceability.yaml** — before modifying any artifact, query the traceability graph to identify all dependent artifacts that may be affected.
3. **Use the VEDO ontology vocabulary** — all traceability relationships (implements, validates, satisfies, constrains, deploys, monitors, affectedBy) must use the vdo: prefix defined in traceability.yaml.
4. **Internal AI Factory artifacts are excluded from mandatory traceability** — the following artifacts are internal agent workflow metadata and do not require entries in `specs/traceability.yaml` unless they directly define product behavior (e.g., a skill-context rule that mandates a production-visible configuration change):
   - `.ai-factory/evolutions/*` — agent self-improvement evolution logs
   - `.ai-factory/skill-context/*` — project-specific skill rules accumulated by `$aif-evolve`
   - Agent plan/review/fix metadata (plan files, review reports, fix patches)

   Product artifacts (service code, tests, configs, deployment specs, API contracts) remain subject to the mandatory traceability requirement in point 1 above. When in doubt, err on the side of adding a traceability entry — the exclusion is for strictly internal agent orchestration files that have no observable product behavior impact.

## Testing (TDD)

1. **Follow TDD methodology** — unit tests are the primary reference for behavior verification; subsequent implementation must conform to the behavior described in the unit tests, alongside requirements.
2. **Plan tests in order via `$aif-plan`** — unit tests per-task first, then integration tests as needed, then E2E tests for the whole feature.
3. **Major-feature plans start with E2E tests** — a plan for a major feature must begin by implementing the E2E tests for that feature.
4. **Plan integration tests for external interfaces** — if a feature touches external interfaces, the plan must include integration tests.
5. **Describe subtask sequence per task** — every task in the plan must describe its ordered sequence of subtasks. When unit tests are needed for the task, the first subtask must be writing those unit tests; subsequent implementation subtasks must use the unit tests as the behavior reference.
6. **Update traceability for tests** — when tests are written or modified, reflect them in the artifact traceability ontology (`specs/traceability.yaml`).

## Documentation

1. **User-facing documentation must use Antora** — all user, developer, administrator, and operator documentation must be authored in AsciiDoc format under `src/docs/antora/` and organized as Antora component modules. This documentation is intended for publication via Antora site generation.
2. **System specification is maintained in the `specs/` submodule** — the `specs/` git submodule contains requirements, ADRs, use cases, user stories, and architectural specifications. This is the authoritative source for system design and must be consulted during development. Changes to specifications require updating the submodule separately.
3. **Requirements, rules, and ADRs must follow the SDD contracts** — functional requirements are `specs/fun-req/REQ-FR-<domain>.<qualifier>.<action>.yaml`; non-functional requirements are `specs/nonfun-req/REQ-NFR-<area>.<qualifier>.<attribute>.yaml`; business rules are `specs/business-rules/BR-<type>.<tag>.yaml|.dmn`; ADRs are `specs/adr/ADR-<LEVEL>.<AREA>.<semantic-tag>.md` with LEVEL ∈ {BIZ, DES, IMPL} and AREA ∈ {API, DATA, INFRA, SECURITY, UI, PROCESS, INTEGRATION, STACK, OPS, DOC, SUP}. Read the directory `README.md`, `_contract.yaml`, and `_template.*` before creating an artifact; never invent new LEVEL or AREA values.
