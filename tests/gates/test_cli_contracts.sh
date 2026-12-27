#!/usr/bin/env bash
# CLI command framework contract tests — Go unit tests for vedo-cli
set -euo pipefail

cd "$(dirname "$0")/../.."
echo "=== CLI Contract Tests ==="
go -C apps/vedo-cli test ./... -v
echo "=== CLI Contract Tests: ALL PASSED ==="
echo "=== CLI Shell Operations Tests ==="
bash tests/gates/test_cli_ops.sh
echo "=== CLI Shell Operations Tests: ALL PASSED ==="
