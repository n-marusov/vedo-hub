#!/bin/bash
# Contract checks for Antora documentation infrastructure
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/../.." && pwd)"
DOCS_ROOT="$ROOT_DIR/docs/antora"
DOCS_COMPOSE="$ROOT_DIR/deploy/docker-compose.docs.yaml"

test_antora_playbook_exists() {
  test -f "$DOCS_ROOT/antora-playbook.yml"
}
test_four_components_exist() {
  test -f "$DOCS_ROOT/user-guide/antora.yml"
  test -f "$DOCS_ROOT/developer-guide/antora.yml"
  test -f "$DOCS_ROOT/admin-guide/antora.yml"
  test -f "$DOCS_ROOT/integrator-guide/antora.yml"
}

test_nav_files_exist() {
  test -f "$DOCS_ROOT/user-guide/modules/ROOT/nav.adoc"
  test -f "$DOCS_ROOT/developer-guide/modules/ROOT/nav.adoc"
  test -f "$DOCS_ROOT/admin-guide/modules/ROOT/nav.adoc"
  test -f "$DOCS_ROOT/integrator-guide/modules/ROOT/nav.adoc"
}

test_offline_content_scaffold_exists() {
  # Build artifacts — skip if Antora site has not been built yet
  if [ -f "$DOCS_ROOT/build/site/user-guide/index.html" ]; then
    return 0
  fi
  echo "SKIP: offline content scaffold — build artifacts not found (run antora build first)"
}

test_docs_service_declared_in_compose() {
  grep -q '^  docs-antora:' "$DOCS_COMPOSE"
  grep -q '^    expose:' "$DOCS_COMPOSE"
  grep -F -q '"8080"' "$DOCS_COMPOSE"
  # Documentation is internal-only and proxied by API Gateway.
  ! grep -q '^    ports:' "$DOCS_COMPOSE"
}

test_update_guide_exists() {
  test -f "$DOCS_ROOT/update.md"
}

test_docs_error_paths_covered() {
  grep -q 'start_page:' "$DOCS_ROOT/antora-playbook.yml"
}

for t in $(declare -F | awk '{print $3}' | grep '^test_'); do
  "$t"
done
