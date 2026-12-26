#!/usr/bin/env bash
# Acceptance verification gate for the remaining user stories (Phase 8).
#
# Runs static contracts, Go/Rust/TypeScript tests, security integration and
# API/GUI Playwright E2E against a fresh test compose stack.
#
# Usage: make verify-remaining-us
#        bash tools/scripts/verify-acceptance.sh
#
# Environment:
#   VERIFY_SKIP_STACK=1   reuse an already-running test stack (no down/up)
#   VERIFY_KEEP_STACK=1   leave the fresh test stack running on exit
#   VERIFY_SKIP_E2E=1     skip Playwright phases (static/unit/security only)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"

COMPOSE_FILE="deploy/docker-compose.test.yml"
ENV_FILE="config/.env.test"
STACK_STARTED=0

log() { printf '[verify] %s\n' "$*"; }
phase() { printf '\n[verify] === %s ===\n' "$*"; }
fail() { printf '[verify] ERROR: %s\n' "$*" >&2; exit 1; }

run() {
  local label="$1"
  shift
  log "RUN $label"
  if ! "$@"; then
    fail "$label failed"
  fi
  log "PASS $label"
}

cleanup() {
  if [ "$STACK_STARTED" = "1" ] && [ "${VERIFY_KEEP_STACK:-0}" != "1" ]; then
    log "Stopping fresh test stack"
    docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

# ── Static contracts ────────────────────────────────────────────────────────
phase "Static contracts"
PYTHON_BIN="${SPECS_PYTHON:-}"
if [ -z "$PYTHON_BIN" ]; then
  for candidate in tools/sdd-migration/.venv/Scripts/python.exe tools/sdd-migration/.venv/bin/python python3 python; do
    if command -v "$candidate" >/dev/null 2>&1 && "$candidate" -c "import yaml" >/dev/null 2>&1; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
fi
[ -n "$PYTHON_BIN" ] || fail "no Python with PyYAML found"

run "frontend design:validate" pnpm --dir apps/services/frontend design:validate
run "OpenAPI drift" bash tools/scripts/check-openapi-drift.sh
run "proto lint" make proto-lint
run "Keycloak realm JSON" python3 -m json.tool deploy/keycloak/vedo-core-realm.json
run "specs validate --fast" env SPECS_PYTHON="$PYTHON_BIN" bash tools/scripts/specs-validate.sh --fast
run "check_ids" "$PYTHON_BIN" tools/sdd-migration/check_ids.py --check

# ── Unit / contract tests ───────────────────────────────────────────────────
phase "Go tests"
for svc in api-gateway auth-service commenting-service social-service mcp-server support-service; do
  if [ -f "apps/services/${svc}/go.mod" ]; then
    run "go test ${svc}" bash -c "cd apps/services/${svc} && go test ./..."
  fi
done
if [ -f "apps/vedo-cli/go.mod" ]; then
  run "go test vedo-cli" bash -c "cd apps/vedo-cli && go test ./..."
fi

phase "Frontend unit tests"
run "frontend vitest" pnpm --dir apps/services/frontend test
run "publish-browse-ui vitest" pnpm --dir apps/services/publish-browse-ui test

# ── Fresh test stack ────────────────────────────────────────────────────────
if [ "${VERIFY_SKIP_STACK:-0}" != "1" ]; then
  phase "Fresh test stack"
  log "Removing stale test stack/volumes"
  docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
  run "compose up --build --wait" docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --build --wait --wait-timeout 600
  STACK_STARTED=1
fi

phase "Seed test stack"
run "seed test projects" make seed-test

# ── Rust + versioning integration ───────────────────────────────────────────
phase "Rust integration"
run "ontology-service integration" make test-integration-rust-fast
run "versioning-service integration" make test-versioning-fast

# ── Security integration ────────────────────────────────────────────────────
phase "Security integration"
export E2E_BASE_URL="${E2E_BASE_URL:-http://localhost:13000}"
run "security boundaries" bash tests/gates/test_security_integration.sh

# ── API/GUI Playwright ──────────────────────────────────────────────────────
if [ "${VERIFY_SKIP_E2E:-0}" != "1" ]; then
  phase "Playwright API + GUI"
  run "playwright install" bash -c "cd tests/e2e && pnpm install --frozen-lockfile && pnpm exec playwright install chromium"
  run "M7 real-stack smoke" env E2E_REUSE_EXISTING=1 bash -c "cd tests/e2e && pnpm exec playwright test --config=config/playwright.m7.demo.config.ts"
  run "API e2e" env E2E_REUSE_EXISTING=1 bash -c "cd tests/e2e && pnpm exec playwright test --config=config/playwright.api.config.ts"
  run "GUI e2e" env E2E_REUSE_EXISTING=1 bash -c "cd tests/e2e && pnpm exec playwright test --config=config/playwright.gui.config.ts"
fi

printf '\n[verify] PASS all acceptance phases\n'
