#!/usr/bin/env bash
# Ensure the per-service PostgreSQL databases exist and the services that own
# them have applied their migrations.
#
# Fresh dev volumes create these databases through deploy/postgres/init/*.sql.
# Existing volumes (created before those init scripts were added) do not rerun
# initdb, so this script creates the missing databases and restarts only the
# services that need to reconnect and migrate.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
SEED_ENV="${SEED_ENV:-dev}"
ENV_FILE="${ENV_FILE:-$ROOT/config/.env.${SEED_ENV}}"
COMPOSE_FILE="${COMPOSE_FILE:-$ROOT/deploy/docker-compose.${SEED_ENV}.yml}"
COMPOSE=(docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE")

wait_healthy() {
  local svc="$1" cid status
  cid="$("${COMPOSE[@]}" ps -q "$svc" 2>/dev/null || true)"
  if [ -z "$cid" ]; then
    return 0
  fi
  for _ in $(seq 1 60); do
    status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || true)"
    case "$status" in
      healthy|running) return 0 ;;
    esac
    sleep 1
  done
  echo "WARN: ${svc} is not healthy yet" >&2
}

if [ -z "$("${COMPOSE[@]}" ps -q postgres 2>/dev/null || true)" ]; then
  echo "ERROR: ${SEED_ENV} postgres container is not running." >&2
  echo "Start the ${SEED_ENV} stack first: make docker-up ENV=${SEED_ENV}" >&2
  exit 1
fi

wait_healthy postgres

POSTGRES_USER="$(grep -E '^POSTGRES_USER=' "$ENV_FILE" | tail -n 1 | cut -d= -f2- | tr -d '\r' || true)"
POSTGRES_USER="${POSTGRES_USER:-postgres}"

db_exists() {
  local db="$1"
  "${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname='${db}'" 2>/dev/null | tr -d '[:space:]' | grep -q 1
}

create_db() {
  local db="$1"
  "${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -c \
    "CREATE DATABASE \"${db}\" WITH ENCODING 'UTF8' LC_COLLATE = 'en_US.utf8' LC_CTYPE = 'en_US.utf8' TEMPLATE template0;" >/dev/null
}

restart_versioning=0
restart_commenting=0
restart_social=0
restart_mcp=0
restart_publisher=0
restart_gateway=0

for db in vedo_versioning vedo_comments vedo_social vedo_support vedo_queries vedo_gateway vedo_mcp vedo_publisher; do
  if db_exists "$db"; then
    echo "DB ${db}: exists"
  else
    echo "DB ${db}: creating..."
    create_db "$db"
    echo "DB ${db}: created"
    case "$db" in
      vedo_versioning) restart_versioning=1 ;;
      vedo_comments) restart_commenting=1 ;;
      vedo_social) restart_social=1 ;;
      vedo_mcp) restart_mcp=1 ;;
      vedo_publisher) restart_publisher=1 ;;
      vedo_gateway|vedo_queries) restart_gateway=1 ;;
    esac
  fi
done

table_exists() {
  local db="$1" table="$2"
  "${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d "$db" -tAc \
    "SELECT to_regclass('public.${table}') IS NOT NULL" 2>/dev/null | tr -d '[:space:]' | grep -q t
}

# A database may exist while the service still runs without a pool (it was
# started before the database was created). Restart in that case as well.
if table_exists vedo_versioning branches; then
  echo "TABLE vedo_versioning.branches: exists"
else
  echo "TABLE vedo_versioning.branches: missing"
  restart_versioning=1
fi
if table_exists vedo_comments comments; then
  echo "TABLE vedo_comments.comments: exists"
else
  echo "TABLE vedo_comments.comments: missing"
  restart_commenting=1
fi
if table_exists vedo_social author_profiles && table_exists vedo_social author_ontologies; then
  echo "TABLES vedo_social.author_profiles, author_ontologies: exist"
else
  echo "TABLES vedo_social.author_profiles, author_ontologies: missing"
  restart_social=1
fi
if table_exists vedo_mcp mcp_audit_logs; then
  echo "TABLE vedo_mcp.mcp_audit_logs: exists"
else
  echo "TABLE vedo_mcp.mcp_audit_logs: missing"
  restart_mcp=1
fi
if table_exists vedo_publisher snapshots; then
  echo "TABLE vedo_publisher.snapshots: exists"
else
  echo "TABLE vedo_publisher.snapshots: missing"
  restart_publisher=1
fi
if table_exists vedo_gateway inbox_items; then
  echo "TABLE vedo_gateway.inbox_items: exists"
else
  echo "TABLE vedo_gateway.inbox_items: missing"
  restart_gateway=1
fi
if table_exists vedo_queries saved_queries; then
  echo "TABLE vedo_queries.saved_queries: exists"
else
  echo "TABLE vedo_queries.saved_queries: missing"
  restart_gateway=1
fi

if [ "$restart_versioning" = "1" ]; then
  echo "Restarting versioning-service to connect and run migrations..."
  "${COMPOSE[@]}" restart versioning-service >/dev/null
  echo "Restart versioning-service: requested"
fi
if [ "$restart_commenting" = "1" ]; then
  echo "Restarting commenting-service to connect and run migrations..."
  "${COMPOSE[@]}" restart commenting-service >/dev/null
  echo "Restart commenting-service: requested"
fi
if [ "$restart_social" = "1" ]; then
  echo "Restarting social-service to connect and run migrations..."
  "${COMPOSE[@]}" restart social-service >/dev/null
  echo "Restart social-service: requested"
fi
if [ "$restart_mcp" = "1" ]; then
  echo "Restarting mcp-server to connect and run migrations..."
  "${COMPOSE[@]}" restart mcp-server >/dev/null
  echo "Restart mcp-server: requested"
fi
if [ "$restart_publisher" = "1" ]; then
  echo "Restarting publisher-service to connect and run migrations..."
  "${COMPOSE[@]}" restart publisher-service >/dev/null
  echo "Restart publisher-service: requested"
fi
if [ "$restart_gateway" = "1" ]; then
  echo "Restarting api-gateway to connect and run migrations..."
  "${COMPOSE[@]}" restart api-gateway >/dev/null
  echo "Restart api-gateway: requested"
fi

wait_healthy versioning-service
wait_healthy commenting-service
wait_healthy social-service
wait_healthy mcp-server
wait_healthy publisher-service
wait_healthy api-gateway

# Idempotent cleanup of legacy comments stored under project.id instead of the
# paired ontology id (KI-048). The mapping comes from the org database; rows
# are moved to the canonical ontology id and exact duplicates are removed.
cleanup_comment_aliases() {
  if ! db_exists vedo_org; then
    echo "[cleanup] comment_alias skipped: vedo_org database is missing"
    return 0
  fi
  if ! table_exists vedo_org ontologies; then
    echo "[cleanup] comment_alias skipped: vedo_org.ontologies table is missing"
    return 0
  fi
  if ! table_exists vedo_comments comments; then
    echo "[cleanup] comment_alias skipped: vedo_comments.comments table is missing"
    return 0
  fi

  local mappings project_id ontology_id
  mappings="$("${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d vedo_org -tAc \
    "SELECT project_scope::text || '|' || ontology_id::text FROM ontologies WHERE ontology_id IS NOT NULL AND ontology_id <> project_scope ORDER BY project_scope" 2>/dev/null || true)"
  if [ -z "$mappings" ]; then
    echo "[cleanup] comment_alias mappings: none"
    return 0
  fi

  while IFS='|' read -r project_id ontology_id; do
    [ -z "$project_id" ] && continue
    [ -z "$ontology_id" ] && continue
    echo "[cleanup] comment_alias project_id=${project_id} ontology_id=${ontology_id}"
    "${COMPOSE[@]}" exec -T postgres psql -U "$POSTGRES_USER" -d vedo_comments -v ON_ERROR_STOP=1 \
      -v project_id="$project_id" -v ontology_id="$ontology_id" \
      -f - < "$ROOT/deploy/seeds/dev/cleanup-comment-aliases.sql"
  done <<< "$mappings"
}

cleanup_comment_aliases
echo "[ensure-dbs] env=${SEED_ENV} done"
