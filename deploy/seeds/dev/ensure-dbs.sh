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
ENV_FILE="$ROOT/config/.env.dev"
COMPOSE_FILE="$ROOT/deploy/docker-compose.dev.yml"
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
  echo "ERROR: dev postgres container is not running." >&2
  echo "Start the dev stack first: make docker-up ENV=dev" >&2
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

for db in vedo_versioning vedo_comments vedo_social vedo_support vedo_queries; do
  if ! db_exists "$db"; then
    echo "Creating database ${db}..."
    create_db "$db"
    case "$db" in
      vedo_versioning) restart_versioning=1 ;;
      vedo_comments) restart_commenting=1 ;;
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
if ! table_exists vedo_versioning branches; then
  restart_versioning=1
fi
if ! table_exists vedo_comments comments; then
  restart_commenting=1
fi

if [ "$restart_versioning" = "1" ]; then
  echo "Restarting versioning-service to connect and run migrations..."
  "${COMPOSE[@]}" restart versioning-service >/dev/null
fi
if [ "$restart_commenting" = "1" ]; then
  echo "Restarting commenting-service to connect and run migrations..."
  "${COMPOSE[@]}" restart commenting-service >/dev/null
fi

wait_healthy versioning-service
wait_healthy commenting-service
