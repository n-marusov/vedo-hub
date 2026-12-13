# SDD migration tooling

Tools that migrate the VEDO specification corpus (`specs/`, submodule `vedo-specs`)
from the legacy Markdown layout to the ATOL SDD corpus layout
(`@ai-dev-workflow/sdd-template`).

Everything here reads the **legacy corpus from a read-only worktree outside this
repository** and writes only into this repository (`tools/sdd-migration/`,
`specs/`, `scripts/ci/`).

## Environment

| Variable | Purpose |
|---|---|
| `SPECS_LEGACY` | Absolute path of the read-only legacy worktree (`git worktree add --detach "$SPECS_LEGACY" main` inside `specs/`). No migration tool writes there. |
| `SDD_TEMPLATE_SRC` | Absolute path of the local `sdd-template` checkout, used for the bootstrap installer (`node "$SDD_TEMPLATE_SRC/scripts/install.cjs"`). Never committed to tracked files. |
| `SDD_MIGRATION_LOG_LEVEL` | Minimum log level for migration tools (`DEBUG` by default; `INFO`, `WARN`, `ERROR`). |
| `GITLAB_TOKEN` | Token for the `@ai-dev-workflow/*` packages in the GitLab npm registry. Required for `npm install`; not required for the local bootstrap. |

## Two-repository workflow

The specification corpus is the `vedo-specs` git submodule at `specs/`; the code and
tooling live in the root repository.

1. **Freeze the legacy corpus.** Create a detached worktree of the submodule outside
   the root repository:

   ```bash
   git -C specs worktree add --detach "$SPECS_LEGACY" main
   ```

   `--detach` is required because `main` is checked out in the submodule itself.
   The worktree is read-only by convention; none of the tools write to it.

2. **Create the migration branch in both repositories.** Root:
   `feature/sdd-spec-migration`. Submodule: `git -C specs checkout -b feature/sdd-spec-migration`.

3. **Run the migration tools** from the root repository. They accept
   `--legacy-root "$SPECS_LEGACY"`; `SPECS_LEGACY` is the default.

4. **Commit the submodule first, then the root pointer.** A root commit that bumps
   `specs` must reference a reachable `vedo-specs` commit, otherwise CI checks out an
   empty or stale corpus. Sequence:

   ```bash
   git -C specs add -A
   git -C specs commit -m "docs(specs): ..."
   git -C specs push origin feature/sdd-spec-migration
   git add specs
   git commit -m "chore(specs): bump specs pointer"
   ```

5. **Cut over.** Legacy paths are removed only after their replacements pass the
   validators; `main` history and `$SPECS_LEGACY` remain the rollback source until the
   migration branch is merged.

## Bootstrap and update

The scaffold is installed from a local `sdd-template` checkout while the registry is
not reachable from the developer shell; the npm package is the update path once a
`GITLAB_TOKEN` is available.

```bash
# Local checkout (no registry access needed)
SDD_TEMPLATE_SRC="$SDD_TEMPLATE_SRC" tools/scripts/specs-bootstrap.sh

# Strict dry-run: fails on kept_unknown files
SDD_TEMPLATE_SRC="$SDD_TEMPLATE_SRC" tools/scripts/specs-bootstrap.sh --dry-run

# Registry path (after `npm ci` with GITLAB_TOKEN set)
npx sdd-template-init --dry-run --strict
```

The wrapper writes `INFO`/`WARN`/`ERROR` lines, warns when `GITLAB_TOKEN` is unset,
and forwards the installer exit code. It never writes `SDD_TEMPLATE_SRC` into a
tracked file.

Node scripts:

| Command | Purpose |
|---|---|
| `npm run specs:init` | Install/update the scaffold (`sdd-template-init`). |
| `npm run specs:check` | Strict dry-run drift check. |
| `npm run specs:manifest` | Regenerate `specs/manifest.json`. |
| `npm run specs:index` | Regenerate `specs/index/`. |
| `npm run specs:validate` | Run `tools/scripts/specs-validate.sh`. |

## Tools

| Tool | Purpose |
|---|---|
| `inventory.py` | Hash and classify every legacy artifact; writes `baseline.json` and a JSONL log under `logs/` (gitignored). |
| `validate_map.py` | Validate `migration-map.yaml` against `migration-map.schema.json` and the coverage gate. |
| `check_ids.py` | Validate IDs against `vocabulary.yaml` and the per-class regexes. |
| `normalize_adr.py` | Normalize legacy ADRs to the SDD ADR contract. |
| `convert_us.py` | Convert legacy user-story cards to Gherkin `.feature` files. |
| `convert_uc.py` | Convert legacy use cases to PlantUML sequence diagrams. |
| `convert_req.py` | Split and convert legacy `REQ-*` files to `fun-req/` and `nonfun-req/` YAML. |
| `check_adr_refs.py` | Extract ADR references and resolve them against the migration register. |
| `check_traceability_consumers.py` | Inventory every `.ai-factory/traceability/traceability.ttl` consumer and its disposition. |
| `convert_ttl.py` | Convert the legacy Turtle traceability graph to `specs/traceability.yaml`. |

Tests live in `tools/sdd-migration/tests/` and run with `pytest` from this directory.

## Baseline

`baseline.json` is the immutable inventory of the legacy corpus, captured before the
first rewrite. It records, per file: path relative to the legacy root, artifact type,
size, SHA-256, logical ID(s), metadata completeness, and broken relative links. It does
not record absolute paths, timestamps, or machine-specific data, so it is deterministic
and safe to commit.

Regenerate it only when the legacy corpus itself changes (it should not; the worktree is
frozen). `inventory.py` exits non-zero when the artifact counts drift from the recorded
expectations:

| Artifact | Expected |
|---|---|
| ADRs | 126 (+ `README.md`) |
| Requirement files | 295 (+ `README.md`), 322 logical IDs incl. 2 grouped files |
| Use cases | 55 (+ `README.md`) |
| C4 files | 14 |
| User-story Markdown files | 101 (92 `US-*`, 7 `E2E-*`, `_matrix.md`, `README.md`) |

## Rollback

| Situation | Rollback |
|---|---|
| Bad scaffold install | `git -C specs checkout -- .` (submodule) / `git checkout -- .` (root); re-run the installer. |
| Bad conversion batch | `git -C specs checkout -- <paths>`; re-run the converter from `$SPECS_LEGACY`. |
| Legacy corpus deleted too early | `git -C specs checkout main -- <paths>` or copy from `$SPECS_LEGACY`. |
| Wrong submodule pointer | `git -C specs reset --hard <previous-sha>`; `git add specs`; commit. |

## Constraints

- No secrets and no absolute local paths in tracked files or logs.
- No writes under `$SPECS_LEGACY` or under `specs/` before the scaffold phase.
- Every tool accepts `--log-level`/`SDD_MIGRATION_LOG_LEVEL` and writes JSONL logs with
  `DEBUG` per item, `INFO` totals, `WARN` recoverable gaps, `ERROR` blocking failures.
