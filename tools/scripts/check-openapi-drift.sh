#!/usr/bin/env bash
# check-openapi-drift.sh — compare the REST contract in specs/ with the
# authoritative OpenAPI document produced by api-gateway.
#
# Usage: tools/scripts/check-openapi-drift.sh [--root DIR]
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --root) ROOT="$2"; shift 2 ;;
    -h|--help) sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) printf '[ERROR] unknown argument: %s\n' "$1" >&2; exit 2 ;;
  esac
done

PYTHON=""
for candidate in "${SPECS_PYTHON:-}" python3 tools/sdd-migration/.venv/Scripts/python.exe tools/sdd-migration/.venv/bin/python python; do
  [[ -z "$candidate" ]] && continue
  command -v "$candidate" >/dev/null 2>&1 || continue
  if "$candidate" -c "import yaml" >/dev/null 2>&1; then PYTHON="$candidate"; break; fi
done
if [[ -z "$PYTHON" ]]; then
  printf '[ERROR] no Python with PyYAML found\n' >&2
  exit 2
fi

"$PYTHON" - "$ROOT" <<'PY'
import json
import sys
from pathlib import Path

import yaml

root = Path(sys.argv[1])
source = root / "apps/services/api-gateway/docs/openapi.json"
contract = root / "specs/contracts/rest/vedo-api.openapi.yaml"
if not source.exists():
    print(f"[ERROR] source OpenAPI not found: {source}", file=sys.stderr)
    raise SystemExit(2)
if not contract.exists():
    print(f"[ERROR] contract not found: {contract}", file=sys.stderr)
    raise SystemExit(2)

src = json.loads(source.read_text(encoding="utf-8"))
doc = yaml.safe_load(contract.read_text(encoding="utf-8"))
problems = []

def operations(document):
    return {
        (method.upper(), path)
        for path, methods in (document.get("paths") or {}).items()
        for method in methods
    }

def schemas(document):
    return set(((document.get("components") or {}).get("schemas") or {}))

print(f"[INFO] [drift] scope: {source.relative_to(root)} vs {contract.relative_to(root)}")
src_ops, doc_ops = operations(src), operations(doc)
if src_ops != doc_ops:
    for item in sorted(src_ops - doc_ops):
        problems.append(f"missing operation in contract: {item[0]} {item[1]}")
    for item in sorted(doc_ops - src_ops):
        problems.append(f"extra operation in contract: {item[0]} {item[1]}")

src_schemas, doc_schemas = schemas(src), schemas(doc)
for name in sorted(src_schemas - doc_schemas):
    problems.append(f"missing schema in contract: {name}")
for name in sorted(doc_schemas - src_schemas):
    problems.append(f"extra schema in contract: {name}")

src_version = (src.get("info") or {}).get("version")
doc_version = (doc.get("info") or {}).get("version")
if src_version != doc_version:
    problems.append(f"version drift: source={src_version} contract={doc_version}")

for problem in problems:
    print(f"[ERROR] {problem}", file=sys.stderr)
print(f"[INFO] OpenAPI drift check: {len(src_ops)} operations, {len(src_schemas)} schemas, problems={len(problems)}")
raise SystemExit(0 if not problems else 1)
PY
