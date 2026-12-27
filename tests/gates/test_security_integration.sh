#!/bin/bash
# Security integration gate — runs BOLA/BFLA/RBAC full-stack authorization tests
# Requires: Docker test stack (API Gateway, Keycloak, auth-service, PostgreSQL, Neo4j)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# detect Go across platforms (Linux, macOS, Windows/Git Bash, WSL)
detect_go() {
  if command -v go &>/dev/null; then
    echo "go"
    return 0
  fi
  if command -v go.exe &>/dev/null; then
    echo "go.exe"
    return 0
  fi
  for candidate in \
    "/mnt/c/Program Files/Go/bin/go.exe" \
    "/c/Program Files/Go/bin/go.exe" \
    "/mnt/c/Program Files (x86)/Go/bin/go.exe" \
    "/c/Program Files (x86)/Go/bin/go.exe" \
    "$LOCALAPPDATA/Programs/Go/bin/go.exe" \
    "$HOME/go/bin/go.exe"; do
    if [ -x "$candidate" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

echo "[security-gate] tooling check: go=$(command -v go || true) docker=$(command -v docker || true) curl=$(command -v curl || true)"
GO_CMD=$(detect_go) || true
if [ -z "$GO_CMD" ]; then
  echo "ERROR: Go toolchain not available — security integration gate fails closed" >&2
  echo "  Install Go 1.24+ and re-run: make test-gates-security-fast" >&2
  exit 2
fi

echo "=== Running BOLA/BFLA/RBAC full-stack integration tests with $GO_CMD ==="

# stack readiness probe — fail closed with a clear reason
if ! command -v curl >/dev/null 2>&1; then
  echo "ERROR: curl not available — cannot probe test stack readiness (fail closed)" >&2
  exit 2
fi
if ! curl -sf http://localhost:18080/health >/dev/null 2>&1; then
  echo "ERROR: API Gateway not available at http://localhost:18080" >&2
  echo "  Start the test stack with: make docker-up-test" >&2
  exit 1
fi
echo "[security-gate] stack probe: http://localhost:18080/health OK"

# run BOLA/BFLA fixture tests and comprehensive RBAC suite (integration tag required)
set +e
cd "$ROOT/tests/security/authorization"
"$GO_CMD" test -tags=integration ./... -count=1 -v 2>&1 | tee /tmp/vedo-security-test.log
TEST_EXIT=${PIPESTATUS[0]}
set -e

if [ "$TEST_EXIT" -ne 0 ]; then
  echo "[security-gate] test binary exit code: ${TEST_EXIT}" >&2
  echo "[security-gate] failing tests:" >&2
  grep -E '^--- FAIL:|^FAIL\s|^\s+[a-z_]+_test\.go:[0-9]+:' /tmp/vedo-security-test.log | head -80 >&2 || true
  echo "ERROR: security integration suite failed (exit ${TEST_EXIT})" >&2
  exit "$TEST_EXIT"
fi

echo "=== Security integration suite complete (exit 0) ==="
