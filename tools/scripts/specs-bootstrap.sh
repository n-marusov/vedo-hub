#!/usr/bin/env bash
# Bootstrap or update the SDD scaffold from a local sdd-template checkout.
#
# Usage:
#   SDD_TEMPLATE_SRC=/path/to/sdd-template tools/scripts/specs-bootstrap.sh [--dry-run]
#
# Environment:
#   SDD_TEMPLATE_SRC  Local sdd-template checkout (required here; never commit
#                     its absolute path). The npm package is the alternative:
#                     npx sdd-template-init [--dry-run --strict].
#   GITLAB_TOKEN      Token for the @ai-dev-workflow npm registry; only needed
#                     for npm install, not for this local bootstrap.
set -uo pipefail

LOG_LEVEL="${SDD_MIGRATION_LOG_LEVEL:-INFO}"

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

dry_run=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    *) log ERROR "unknown argument: $arg"; exit 2 ;;
  esac
done

if [[ -z "${SDD_TEMPLATE_SRC:-}" ]]; then
  log ERROR "SDD_TEMPLATE_SRC is not set; point it at the local sdd-template checkout"
  exit 2
fi

installer="$SDD_TEMPLATE_SRC/scripts/install.cjs"
template="$SDD_TEMPLATE_SRC/template"

if [[ ! -f "$installer" ]]; then
  log ERROR "installer not found: $installer"
  exit 2
fi
if [[ ! -d "$template" ]]; then
  log ERROR "template directory not found: $template"
  exit 2
fi

if [[ -z "${GITLAB_TOKEN:-}" ]]; then
  log WARN "GITLAB_TOKEN is unset; npm installs from the @ai-dev-workflow registry will fail (local bootstrap works)"
fi

log INFO "SDD template source resolved (local checkout)"
log INFO "installer: scripts/install.cjs; template: template/; root: $(pwd)"

args=(--root . --from "$template")
if [[ "$dry_run" == "1" ]]; then
  args+=(--dry-run --strict)
  log INFO "running installer in strict dry-run mode"
else
  log INFO "running installer"
fi

node "$installer" "${args[@]}"
status=$?

if [[ $status -ne 0 ]]; then
  log ERROR "installer exited with code $status"
  exit $status
fi

log INFO "installer finished with code 0"
