#!/usr/bin/env bash
# Operator restore wrapper — runs verified ordered restore through vedo-cli.
# Usage: tools/scripts/restore.sh <backup_id> [extra vedo-cli restore flags]
# The restore command requires a fresh MFA challenge (--mfa-challenge or VEDO_MFA_CHALLENGE).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_ID="${1:-}"
if [ -z "$BACKUP_ID" ]; then
  echo "Usage: tools/scripts/restore.sh <backup_id> [--mfa-challenge <id>] [flags]" >&2
  exit 2
fi
shift

TMP_CLI_DIR=""
cleanup() {
  if [ -n "$TMP_CLI_DIR" ]; then
    rm -rf "$TMP_CLI_DIR"
  fi
}
trap cleanup EXIT

resolve_cli() {
  if [ -n "${VEDO_CLI_BIN:-}" ]; then
    printf '%s\n' "$VEDO_CLI_BIN"
    return 0
  fi
  if command -v vedo-cli >/dev/null 2>&1; then
    command -v vedo-cli
    return 0
  fi
  TMP_CLI_DIR="$(mktemp -d)"
  (cd "$ROOT_DIR/apps/vedo-cli" && go build -o "$TMP_CLI_DIR/vedo-cli" ./cmd/vedo-cli)
  printf '%s\n' "$TMP_CLI_DIR/vedo-cli"
}

CLI_BIN="$(resolve_cli)"
cd "$ROOT_DIR"
export VEDO_BACKUP_DIR="${VEDO_BACKUP_DIR:-$ROOT_DIR/backups}"

args=(restore --id "$BACKUP_ID")
has_mfa_flag=0
for arg in "$@"; do
  if [ "$arg" = "--mfa-challenge" ] || [[ "$arg" == --mfa-challenge=* ]]; then
    has_mfa_flag=1
  fi
done
if [ "$has_mfa_flag" -eq 0 ] && [ -n "${VEDO_MFA_CHALLENGE:-}" ]; then
  args+=(--mfa-challenge "$VEDO_MFA_CHALLENGE")
fi

"$CLI_BIN" "${args[@]}" "$@"
