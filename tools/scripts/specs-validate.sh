#!/usr/bin/env bash
# specs-validate.sh — run the SDD corpus validators.
#
# Usage:
#   tools/scripts/specs-validate.sh --fast   # PR gate: structure + drift
#   tools/scripts/specs-validate.sh --full   # adds model validators and
#                                            # optional external tools
#
# Environment:
#   SPECS_PYTHON        Python interpreter override (must import yaml).
#   TRACEABILITY_ROOT   Legacy corpus root while the SDD cutover is in progress;
#                       forwarded to validate_traceability.py --legacy-root.
#   SDD_MIGRATION_LOG_LEVEL  DEBUG|INFO|WARN|ERROR (default INFO).
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
LOG_LEVEL="${SDD_MIGRATION_LOG_LEVEL:-INFO}"
MODE="fast"
LOG_FILE="$(mktemp -t specs-validate.XXXXXX)"
trap 'rm -f "$LOG_FILE"' EXIT

for arg in "$@"; do
  case "$arg" in
    --fast) MODE="fast" ;;
    --full) MODE="full" ;;
    -h|--help)
      sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      printf '[ERROR] unknown argument: %s\n' "$arg" >&2
      exit 2
      ;;
  esac
done

log() {
  local level="$1"
  shift
  case "$LOG_LEVEL" in
    DEBUG) ;;
    INFO) [[ "$level" == "DEBUG" ]] && return 0 ;;
    WARN) [[ "$level" == "DEBUG" || "$level" == "INFO" ]] && return 0 ;;
    ERROR) [[ "$level" != "ERROR" ]] && return 0 ;;
  esac
  printf '[%s] %s\n' "$level" "$*" >&2
}

cd "$ROOT" || { log ERROR "cannot enter repository root: $ROOT"; exit 2; }
log INFO "specs validation mode=$MODE root=$ROOT"

# ── Resolve a Python that can import the validator dependencies ─────────────
PYTHON=""
for candidate in "${SPECS_PYTHON:-}" python3 tools/sdd-migration/.venv/Scripts/python.exe \
                 tools/sdd-migration/.venv/bin/python python; do
  [[ -z "$candidate" ]] && continue
  command -v "$candidate" >/dev/null 2>&1 || continue
  if "$candidate" -c "import yaml" >/dev/null 2>&1; then
    PYTHON="$candidate"
    break
  fi
done
if [[ -z "$PYTHON" ]]; then
  log ERROR "no Python with PyYAML found; install scripts/ci/requirements.txt or set SPECS_PYTHON"
  exit 2
fi
log INFO "python=$PYTHON"

FAILED=()
CHECKED=0

run_validator() {
  local label="$1"
  shift
  CHECKED=$((CHECKED + 1))
  log DEBUG "validator: $label :: $*"
  if "$@" >"$LOG_FILE" 2>&1; then
    log INFO "PASS $label"
    while IFS= read -r line; do log DEBUG "  $line"; done <"$LOG_FILE"
  else
    local code=$?
    log ERROR "FAIL $label (exit $code)"
    tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
    FAILED+=("$label")
  fi
}

run_script() {
  run_validator "$1" "$PYTHON" "scripts/ci/$1.py" "${@:2}"
}

TRACE_ARGS=()
if [[ -n "${TRACEABILITY_ROOT:-}" ]]; then
  TRACE_ARGS=(--legacy-root "$TRACEABILITY_ROOT")
fi
# Exactly one line per run, so the resolved bridge root is always visible.
log INFO "traceability legacy root: ${TRACEABILITY_ROOT:-none}"

# ── Fast validators ─────────────────────────────────────────────────────────
run_script validate_yaml
run_script validate_contracts
run_validator validate_traceability "$PYTHON" scripts/ci/validate_traceability.py "${TRACE_ARGS[@]}"
run_validator check_traceability "$PYTHON" tools/sdd-migration/check_traceability.py
run_script validate_markdown
run_script validate_status
run_script validate_references
run_script validate_contract_links
run_validator "build_manifest --check" "$PYTHON" scripts/ci/build_manifest.py --check
run_validator "build_index --check" "$PYTHON" scripts/ci/build_index.py --check
run_script validate_gherkin

# ── Full validators ─────────────────────────────────────────────────────────
if [[ "$MODE" == "full" ]]; then
  run_script validate_dmn
  run_script validate_dbml
  run_script validate_json
  run_script validate_impact --warn-only

  # Optional external validators: run when the tool is installed, warn otherwise.
  check_tool() {
    if command -v "$1" >/dev/null 2>&1; then
      log INFO "external tool available: $1"
      return 0
    fi
    log WARN "external tool not available — skipping: $1"
    return 1
  }

  # Verdict for an optional interpreter module. Absence (find_spec → None) is a
  # WARN + skip, but an install whose import raises (half-installed venv, missing
  # transitive dependency) must fail the gate instead of silently disabling it.
  python_module_verdict() {
    local label="$1" purpose="$2" module="${3:-${1//-/_}}" state
    state="$("$PYTHON" - "$module" <<'PY'
import importlib.util
import sys

name = sys.argv[1]
try:
    spec = importlib.util.find_spec(name)
except Exception as exc:  # an unhealthy install can break discovery too
    print(f"BROKEN {type(exc).__name__}: {exc}")
    raise SystemExit(0)
if spec is None:
    print("MISSING")
    raise SystemExit(0)
try:
    __import__(name)
except Exception as exc:  # not only ModuleNotFoundError: transitive deps raise ImportError
    print(f"BROKEN {type(exc).__name__}: {exc}")
else:
    print("OK")
PY
)"
    state="${state//$'\r'/}"
    case "$state" in
      OK) return 0 ;;
      MISSING)
        log WARN "$label not installed — skipping $purpose"
        return 1
        ;;
    esac
    log ERROR "$label is installed but broken (${state#BROKEN }): $purpose cannot run"
    FAILED+=("$label")
    return 1
  }

  # Validate every matching spec with "$@"; an empty search must warn, not pass.
  validate_spec_files() {
    local failure_key="$1" command_label="$2" specs_dir="$3" pattern="$4"
    shift 4
    local files=() spec
    while IFS= read -r spec; do
      [[ -n "$spec" ]] && files+=("$spec")
    done < <(find "$specs_dir" -name "$pattern" -type f 2>/dev/null | sort)
    if [[ ${#files[@]} -eq 0 ]]; then
      log WARN "no $pattern specs found under $specs_dir/ — skipping $command_label check"
      return 0
    fi
    for spec in "${files[@]}"; do
      if "$@" "$spec" >"$LOG_FILE" 2>&1; then
        log INFO "PASS $command_label $spec"
      else
        log ERROR "FAIL $command_label $spec"
        tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
        FAILED+=("$failure_key:$spec")
      fi
    done
  }

  if check_tool structurizr-cli; then
    if [[ -f specs/c4/workspace.dsl ]]; then
      structurizr-cli validate -workspace specs/c4/workspace.dsl >"$LOG_FILE" 2>&1
      if [[ $? -eq 0 ]]; then log INFO "PASS structurizr-cli validate"; else
        log ERROR "FAIL structurizr-cli validate"; tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
        FAILED+=("structurizr-cli")
      fi
    else
      log WARN "specs/c4/workspace.dsl not found — skipping Structurizr validation"
    fi
  fi

  if check_tool plantuml; then
    puml_files=$(find specs -name '*.puml' -type f 2>/dev/null)
    if [[ -n "$puml_files" ]]; then
      # shellcheck disable=SC2086
      if plantuml -checkonly $puml_files >"$LOG_FILE" 2>&1; then
        log INFO "PASS plantuml -checkonly"
      else
        log ERROR "FAIL plantuml -checkonly"
        tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
        FAILED+=("plantuml")
      fi
    else
      log WARN "no .puml files under specs/ — skipping PlantUML check"
    fi
  fi

  if check_tool buf; then
    if [[ -d apps/shared/proto ]]; then
      if (cd apps/shared/proto && buf lint) >"$LOG_FILE" 2>&1; then
        log INFO "PASS buf lint"
      else
        log ERROR "FAIL buf lint"; tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
        FAILED+=("buf lint")
      fi
    else
      log WARN "apps/shared/proto not found — skipping buf lint"
    fi
  fi

  if check_tool asyncapi; then
    validate_spec_files asyncapi "asyncapi validate" specs/contracts/events '*.asyncapi.yaml' \
      asyncapi validate
  fi

  if python_module_verdict openapi-spec-validator "REST contract validation"; then
    validate_spec_files openapi "openapi-spec-validator" specs/contracts/rest '*.openapi.yaml' \
      "$PYTHON" -m openapi_spec_validator
  fi

  if python_module_verdict rdflib "Turtle validation"; then
    if [[ -f specs/domain/ontology.ttl ]]; then
      if "$PYTHON" - "$ROOT" >"$LOG_FILE" 2>&1 <<'PY'
import sys
from pathlib import Path
from rdflib import Graph

root = Path(sys.argv[1])
graph = Graph()
graph.parse(root / "specs/domain/ontology.ttl", format="turtle")
print(f"turtle triples: {len(graph)}")
PY
      then
        log INFO "PASS rdflib turtle parse"
      else
        log ERROR "FAIL rdflib turtle parse"; tail -n 20 "$LOG_FILE" | while IFS= read -r line; do log ERROR "  $line"; done
        FAILED+=("rdflib")
      fi
    else
      log WARN "specs/domain/ontology.ttl not found — skipping Turtle validation"
    fi
  fi
fi

if [[ ${#FAILED[@]} -gt 0 ]]; then
  log ERROR "specs validation failed: ${FAILED[*]} (${#FAILED[@]} of $CHECKED checks)"
  exit 1
fi

log INFO "specs validation passed ($CHECKED checks, mode=$MODE)"
exit 0
