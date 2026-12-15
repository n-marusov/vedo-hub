#!/bin/bash
# CT-SPECS-WIRING-001: every declared SDD validation surface must have an
# invocation path, and a submodule change must match the CI filters.
#
# This is the regression guard for four blockers that only a command could
# catch: a custom task with no `jobs:` (invisible to `lefthook run`), a CI job
# whose `changes:` cannot match a gitlink, a `git submodule` call in an image
# without git, and a full-mode validator set nothing invoked.
set -uo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
errors=0

fail() {
  echo "FAIL: $*"
  errors=$((errors + 1))
}

# ── Pick a Python that can read YAML ──
PYTHON=""
for candidate in "${SPECS_PYTHON:-}" python3 tools/sdd-migration/.venv/Scripts/python.exe \
  tools/sdd-migration/.venv/bin/python python; do
  [ -z "$candidate" ] && continue
  command -v "$candidate" >/dev/null 2>&1 || continue
  if "$candidate" -c "import yaml" >/dev/null 2>&1; then PYTHON="$candidate"; break; fi
done
if [ -z "$PYTHON" ]; then
  fail "no Python with PyYAML available"
  echo "FAILED: $errors wiring problem(s)"
  exit 1
fi

# ── Structural assertions over lefthook.yml and gitlab-ci.yml ──
"$PYTHON" - "$ROOT_DIR" <<'PY'
import sys
from pathlib import Path

import yaml

root = Path(sys.argv[1])
problems: list[str] = []

lefthook = yaml.safe_load((root / "lefthook.yml").read_text(encoding="utf-8")) or {}

for task in ("specs-fast", "specs-full"):
    entry = lefthook.get(task)
    if not isinstance(entry, dict) or not entry.get("jobs"):
        problems.append(
            f"lefthook: task '{task}' is not registered as a job list; "
            "`lefthook run` cannot find it"
        )

pre_commit_jobs = (lefthook.get("pre-commit") or {}).get("jobs") or []
by_name = {job.get("name"): job for job in pre_commit_jobs if isinstance(job, dict)}
drift = by_name.get("api-drift")
if drift is None:
    problems.append("lefthook: pre-commit has no 'api-drift' job")
else:
    globs = drift.get("glob") or []
    globs = [globs] if isinstance(globs, str) else list(globs)
    if "specs" not in globs:
        problems.append(
            "lefthook: 'api-drift' does not list the bare 'specs' gitlink in glob"
        )

for job_name in ("ruff", "ruff-format"):
    job = by_name.get(job_name)
    if job is None:
        continue
    exclude = job.get("exclude") or ""
    exclude = ",".join(exclude) if isinstance(exclude, list) else str(exclude)
    for fragment in exclude.split(","):
        fragment = fragment.strip()
        if fragment.startswith("scripts/ci") or fragment == "{.agents,scripts/ci}/**":
            problems.append(
                f"lefthook: '{job_name}' excludes '{fragment}', so new in-repo "
                "files under scripts/ci are never linted"
            )

ci = yaml.safe_load((root / "deploy/ci/gitlab-ci.yml").read_text(encoding="utf-8")) or {}
for job_name, job in ci.items():
    if not isinstance(job, dict):
        continue
    script = job.get("script") or []
    script = [script] if isinstance(script, str) else list(script)
    if not any("specs-validate.sh" in str(line) for line in script):
        continue

    before = job.get("before_script") or []
    before = [before] if isinstance(before, str) else list(before)
    if any("git submodule" in str(line) for line in before):
        problems.append(
            f"gitlab-ci: '{job_name}' calls git submodule in before_script; "
            "the job image ships no git"
        )

    changes: list[str] = []
    for rule in job.get("rules") or []:
        if isinstance(rule, dict):
            raw = rule.get("changes") or []
            raw = [raw] if isinstance(raw, str) else list(raw)
            changes.extend(str(item) for item in raw)
    if "specs" not in changes:
        problems.append(
            f"gitlab-ci: '{job_name}' changes list omits the bare 'specs' gitlink"
        )

print("\n".join(f"FAIL: {problem}" for problem in problems))
raise SystemExit(1 if problems else 0)
PY
if [ $? -ne 0 ]; then
  errors=$((errors + 1))
fi

# ── Makefile: the full validator set must be invoked by a gate target ──
# Command substitution instead of a pipe: `grep -q` closes the pipe early and
# `pipefail` would turn that SIGPIPE into a false failure.
full_target="$(awk '/^test-gates-full:/{flag=1} flag && /^$/{exit} flag' "$ROOT_DIR/Makefile")"
if ! grep -q "specs-validate.sh --full" <<<"$full_target"; then
  fail "Makefile: test-gates-full does not invoke specs-validate.sh --full"
fi

# ── Makefile: the drift check must be reachable from a target ──
if ! grep -q "^api-drift:" "$ROOT_DIR/Makefile"; then
  fail "Makefile: no 'api-drift' target for check-openapi-drift.sh"
fi
fast_target="$(awk '/^test-gates-fast:/{flag=1} flag && /^$/{exit} flag' "$ROOT_DIR/Makefile")"
if ! grep -q "check-openapi-drift.sh" <<<"$fast_target"; then
  fail "Makefile: test-gates-fast does not run check-openapi-drift.sh"
fi

if [ "$errors" -gt 0 ]; then
  echo "FAILED: $errors wiring problem(s)"
  exit 1
fi

echo "PASS: SDD validation surfaces are wired and the CI filters match the gitlink"
