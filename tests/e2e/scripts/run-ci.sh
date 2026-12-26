#!/bin/bash
# E2E CI gate — runs API tests first (fast feedback), then GUI tests.
# Stops at first phase failure. GUI tests halt on first test failure.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

fail() { echo "[E2E] $1"; exit 1; }

# ── Prerequisites ────────────────────────────────────────────────────────────
if ! command -v pnpm >/dev/null 2>&1; then
  echo "[E2E] pnpm unavailable — skipping Playwright run"
  exit 0
fi

cd "$ROOT_DIR"
pnpm install --frozen-lockfile
pnpm exec playwright install chromium

# The CI job starts the fresh test stack before invoking this script.
export E2E_REUSE_EXISTING=1
export E2E_BASE_URL="${E2E_BASE_URL:-http://localhost:13000}"

# ── Phase 0: M7 real-stack MVP smoke ────────────────────────────────────────
echo ""
echo "=== Phase 0/3: M7 real-stack smoke (demo chain + MCP) ==="
pnpm exec playwright test --config=config/playwright.m7.demo.config.ts || fail "M7 smoke tests failed"

# ── Phase 1: API tests (fast) ──────────────────────────────────────────────
echo ""
echo "=== Phase 1/3: API tests ==="
pnpm exec playwright test --config=config/playwright.api.config.ts || fail "API tests failed"

# ── Phase 2: GUI tests (slow, stop on first failure) ────────────────────────
echo ""
echo "=== Phase 2/3: GUI tests ==="
pnpm exec playwright test --config=config/playwright.gui.config.ts || fail "GUI tests failed"

echo ""
echo "=== All E2E tests passed (M7 smoke + API + GUI) ==="
