#!/usr/bin/env bash
# Operator backup wrapper — creates a full VEDO Core backup through vedo-cli.
# Usage: tools/scripts/backup.sh [name] [extra vedo-cli backup create flags]
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
NAME="${1:-pre-upgrade}"
if [ "$#" -gt 0 ]; then
  shift
fi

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

"$CLI_BIN" backup create --full --name "$NAME" "$@"
