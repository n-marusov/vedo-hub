#!/bin/bash
# Gate: build-service discovery — every directory picked up by the Makefile
# build-* targets must be a real service package/dir with the commands those
# targets invoke.
#
# Regression: TS_DIRS used a repo-wide `find . -name package.json`, which pulled
# in the root package.json and vendored .agents/skills/* tooling. Neither has a
# `build` script, so `make build` failed in .agents/skills/archify.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT_DIR"

fail() {
  echo "  FAIL: $1"
  echo "[FIX] build service discovery: $1"
  return 1
}

# Ask Make itself what it will build so the gate cannot drift from the recipes.
discover_dirs() {
  make -n "$1" 2>/dev/null \
    | sed -n 's/.*for dir in \([^;]*\); do.*/\1/p' \
    | head -1
}

# Make evaluates $(ROOT) as an absolute path for Rust/Python; normalize to repo-relative.
normalize_dir() {
  printf '%s' "$1" | tr '\\' '/' | sed -E 's#^.*/(apps|src)/#\1/#'
}

test_ts_dirs_only_service_packages() {
  echo "TEST: build-typescript only discovers service packages under apps/services"

  local dirs dir failed=0
  dirs="$(discover_dirs build-typescript)"
  if [ -z "$dirs" ]; then
    fail "could not read TS_DIRS from 'make -n build-typescript'"
    return 1
  fi

  for dir in $dirs; do
    if ! printf '%s\n' "$dir" | grep -Eq '^(apps|src)/services/[^/]+$'; then
      fail "non-service directory discovered: '$dir'"
      failed=$((failed + 1))
    fi
  done

  [ "$failed" -eq 0 ] || return 1
  echo "PASS: TS_DIRS = $dirs"
}

test_ts_dirs_define_invoked_scripts() {
  echo "TEST: every discovered TypeScript service defines build and test scripts"

  local dirs dir pkg failed=0
  dirs="$(discover_dirs build-typescript)"
  for dir in $dirs; do
    pkg="$dir/package.json"
    if [ ! -f "$pkg" ]; then
      fail "missing package.json for discovered dir '$dir'"
      failed=$((failed + 1))
      continue
    fi
    for script in build test; do
      if ! grep -Eq "\"${script}\"[[:space:]]*:" "$pkg"; then
        fail "$pkg has no '${script}' script (invoked by build-typescript/test-typescript)"
        failed=$((failed + 1))
      fi
    done
  done

  [ "$failed" -eq 0 ] || return 1
  echo "PASS: all discovered services define build and test scripts"
}

test_ts_dirs_cover_all_service_packages() {
  echo "TEST: every apps/services/*/package.json is discovered"

  local dirs expected dir missing=0
  dirs="$(discover_dirs build-typescript)"
  expected="$(find apps/services -maxdepth 2 -name package.json -not -path '*/node_modules/*' -exec dirname {} \; 2>/dev/null | sort -u)"
  if [ -z "$expected" ]; then
    echo "  SKIP: no TypeScript services found under apps/services"
    return 0
  fi

  for dir in $expected; do
    if ! printf '%s\n' "$dirs" | tr ' ' '\n' | grep -qxF "$dir"; then
      fail "service package not discovered by build-typescript: '$dir'"
      missing=$((missing + 1))
    fi
  done

  [ "$missing" -eq 0 ] || return 1
  echo "PASS: all service packages are discovered"
}

test_other_languages_discover_only_service_dirs() {
  echo "TEST: build-rust/build-go/build-python only discover service directories"

  local target dirs dir norm failed=0
  for target in build-rust build-go build-python; do
    dirs="$(discover_dirs "$target")"
    if [ -z "$dirs" ]; then
      fail "could not read dirs from 'make -n $target'"
      failed=$((failed + 1))
      continue
    fi
    for dir in $dirs; do
      norm="$(normalize_dir "$dir")"
      case "$target" in
        build-rust)
          printf '%s\n' "$norm" | grep -Eq '^(apps/services/[^/]+|apps/shared)$' || {
            fail "$target discovered non-service directory: '$dir' (normalized: '$norm')"
            failed=$((failed + 1))
          } ;;
        build-go)
          printf '%s\n' "$norm" | grep -Eq '^(apps/services/.+|apps/shared/.+|apps/vedo-cli)$' || {
            fail "$target discovered non-service directory: '$dir' (normalized: '$norm')"
            failed=$((failed + 1))
          } ;;
        build-python)
          printf '%s\n' "$norm" | grep -Eq '^apps/services/[^/]+$' || {
            fail "$target discovered non-service directory: '$dir' (normalized: '$norm')"
            failed=$((failed + 1))
          } ;;
      esac
    done
  done

  [ "$failed" -eq 0 ] || return 1
  echo "PASS: Rust, Go, and Python targets stay inside service roots"
}

run_all() {
  local failed=0
  for test_fn in \
    test_ts_dirs_only_service_packages \
    test_ts_dirs_define_invoked_scripts \
    test_ts_dirs_cover_all_service_packages \
    test_other_languages_discover_only_service_dirs; do
    if ! "$test_fn"; then
      failed=$((failed + 1))
    fi
  done
  echo "=== Results: $failed failures ==="
  [ "$failed" -eq 0 ]
}

run_all
