#!/usr/bin/env bash
# Legacy entry point kept for compatibility with older runbooks.
# The real dev seed now lives in deploy/seeds/dev and runs through the
# API Gateway with dev-minted JWTs:
#   make seed-dev
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
echo "deploy/seeds/vedo-demos/bootstrap.sh is superseded by 'make seed-dev'." >&2
exec make -C "$ROOT" seed-dev
