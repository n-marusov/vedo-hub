# VEDO Core Operator Runbook

> **Offline copy:** this Markdown file is the mandatory offline runbook
> (`docs/runbooks/operator-runbook.md`). The Antora mirror is
> `docs/antora/admin-guide/modules/ROOT/pages/runbook.adoc`.

| Attribute | Value |
|-----------|-------|
| Runbook ID | OPS-RUNBOOK-001 |
| Owner | SRE Lead |
| Backup role | Senior SRE |
| Review cadence | Every 3 months (quarterly) |
| Drill period | Every 6 months |
| Severity scope | P0 / P1 |
| Related runbooks | [P0 Neo4j connectivity loss](./p0-neo4j-connectivity-loss.md), [SEC-004 DDoS attack response](./sec-004-ddos-response.md) |
| Requirement anchors | `REQ-FR-infra.platform.runbook-procedures`, `REQ-NFR-infra.usability.runbook-usability`, `REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence`, `ADR-DES.OPS.support-sla-and-escalation-strategy` |

## 1. Purpose and scope

This runbook lets an operator with basic platform training start the stack,
verify health, diagnose a P0/P1 incident by `trace_id`, and run backup/restore
without knowing service internals.

- Target Time-to-Diagnose: P0 ≤ 10 minutes, P1 ≤ 30 minutes via `vedo-cli diagnose`.
- Target recovery: P0 runbook recovery path ≤ 30 minutes without L2/L3 escalation
  for the documented scenarios; see the P0 runbook for data RTO/RPO.
- Every privileged operation is logged in the audit trail. CLI output and logs
  must never contain secrets, passwords, tokens, or DSN credentials.
- No direct production database access outside `vedo-cli` except an approved
  break-glass process.

## 2. Startup order (infra first)

Prerequisites: Docker Engine 24+, Docker Compose v2 (`docker compose`), GNU Make,
and Go 1.22+ only when building `vedo-cli` from source.

### 2.1 Standard dev start

```bash
make docker-up ENV=dev
```

`make docker-up ENV=dev` selects `deploy/docker-compose.dev.yml` (which includes
`deploy/docker-compose.yml` and `deploy/docker-compose.docs.yaml`), starts
containers in dependency order gated by health checks, and then runs
`make seed-dev` automatically. The dev overlay mints a short-lived self-signed
JWT on the host and never enables it in staging/production.

### 2.2 Dependency order

Compose waits for `condition: service_healthy` before starting dependants. The
effective startup order is:

| Phase | Services | Notes |
|-------|----------|-------|
| 0 — Infrastructure | `neo4j`, `postgres`, `redis`, `rabbitmq`, `minio`, `keycloak` | Must be healthy first; `make infra-up ENV=dev` starts only this layer |
| 1 — Core services | `ontology-service`, `versioning-service`, `auth-service`, `metrics-service`, `publisher-service`, `commenting-service`, `social-service`, `mcp-server`, `ticket-api`, `ai-orchestration-service` | Depend on phase 0 |
| 2 — Dependent services | `document-extractor`, `ticket-telemetry-listener`, `public-browse-api` | Depend on core services |
| 3 — Gateway | `api-gateway` | Waits for core services, Keycloak, and Redis |
| 4 — Frontends & docs | `frontend`, `publish-browse-ui`, `docs-antora` | `frontend` waits for `api-gateway`; docs are proxied at `/api/v1/documentation/` |

Infra-only start for native development:

```bash
make infra-up ENV=dev
# ... run services natively ...
make infra-down ENV=dev
```

### 2.3 Seed dev data

`make docker-up ENV=dev` runs `make seed-dev` after the stack is up. To run it
manually (idempotent, safe to repeat):

```bash
make seed-dev
```

It seeds the default `VEDO Hub Domain` project, the public `VEDO Demos` group
with five demo projects, branches, commits, merge requests, comments, releases,
queries, agent sandboxes, and MCP audit records. For the isolated test stack use
`make seed-test`.

### 2.4 Observability stack (required for `diagnose trace`)

The observability services live in `deploy/docker-compose.observability.yml`
behind the `obs` profile and are not included in the default compose file:

```bash
docker compose --env-file config/.env.dev \
  -f deploy/docker-compose.yml \
  -f deploy/docker-compose.observability.yml \
  --profile obs up -d
```

Tempo, Loki, Prometheus, Grafana, and the OpenTelemetry Collector are then
reachable on the dev ports in the deployment reference (`3200`, `3100`, `9090`,
`3001`, `8888/8889`).

### 2.5 Stop

```bash
make docker-down ENV=dev
```

## 3. Health checks

```bash
make docker-status ENV=dev        # Name / Health / Ports table
make docker-status-full ENV=dev   # Machine-readable JSON
make docker-ps ENV=dev            # Compose ps
make docker-logs ENV=dev          # Tail logs (Ctrl-C to exit)
```

```bash
curl -fsS http://localhost:8080/health   # API Gateway -> {"status":"healthy"}
curl -fsS http://localhost:3000/health   # Frontend
curl -fsS http://localhost:3000/         # Frontend SPA
curl -fsS http://localhost:8080/api/v1/documentation/  # Antora docs via gateway
```

Full smoke check:

```bash
tools/scripts/compose-smoke.sh
```

`compose-smoke.sh` starts `deploy/docker-compose.yml` and verifies `/health` and
the root endpoint for each domain service. For a container without a host port,
check from inside the network:

```bash
docker compose --env-file config/.env.dev -f deploy/docker-compose.dev.yml \
  exec -T ontology-service wget -q -O- http://127.0.0.1:8082/health
```

Observability readiness (when the `obs` profile is up):

```bash
curl -fsS http://localhost:3200/ready     # Tempo
curl -fsS http://localhost:3100/ready     # Loki
curl -fsS http://localhost:9090/-/healthy # Prometheus
curl -fsS http://localhost:3001/api/health # Grafana
```

## 4. Incident diagnosis

### 4.1 Diagnose by `trace_id`

Every request entering the API Gateway gets a trace id (`X-Trace-Id` header and
`trace_id` log field). When an alert supplies a trace id:

```bash
vedo-cli diagnose trace --id <trace_id> --format json
# or via Make:
make diagnose-trace ID=<trace_id> FORMAT=json
```

The command correlates the three observability backends:

1. **Tempo** — `GET /api/traces/<trace_id>`: extracts spans, service names,
   error spans, failing services, and the incident time window.
2. **Loki** — `{trace_id="<trace_id>"}` over the trace window: counts correlated
   log entries.
3. **Prometheus** — error rate, p99 latency, CPU, and memory queries over the
   trace window.

Structured output contains: `trace_id`, `found`, `matched_spans`,
`matched_logs`, `matched_metrics`, `failing_services`, `error_spans`, `metrics`,
`backends` (tempo/loki/prometheus status), `window_start`, `window_end`, and
`recommendation`.

Exit codes and failure handling:

- `0` — trace correlated successfully.
- non-zero — trace not found (`DIAGNOSE_TRACE_NOT_FOUND`), backend unavailable,
  or correlation incomplete (`DIAGNOSE_CORRELATION_FAILED`). The JSON output
  still carries the partial diagnosis and backend statuses.
- Trace not found: check the Tempo retention window (7 days by default) and
  verify `X-Trace-Id`/`traceparent` propagation. The recommendation field
  records this guidance.

Environment overrides: `TEMPO_URL` (default `http://localhost:3200`),
`LOKI_URL` (`http://localhost:3100`), `PROMETHEUS_URL` (`http://localhost:9090`),
`DIAGNOSE_TIMEOUT_SECONDS` (default 15), `DIAGNOSE_WINDOW_MINUTES` (default 15).

### 4.2 Diagnose compose health

```bash
vedo-cli diagnose compose --format json
# Explicit environment / compose file:
vedo-cli diagnose compose --compose-file deploy/docker-compose.dev.yml --env-file config/.env.dev --format json
make diagnose-compose FORMAT=json
```

The command runs `docker compose ... ps --format json` and reports total,
healthy, and unhealthy service names. It exits non-zero when Docker Compose
fails, reports no services, or any service is unhealthy.

### 4.3 Additional evidence

```bash
make docker-logs ENV=dev
docker compose --env-file config/.env.dev -f deploy/docker-compose.dev.yml logs --tail=200 ontology-service
```

Grafana (`http://localhost:3001`) provides dashboards for service health,
latency, error rate, traces (Tempo), and logs (Loki). The Prometheus alert rules
(including DDoS L7 detection) are in
`deploy/observability/prometheus/alert-rules.yml`.

## 5. Backup and restore

All backup/restore commands run through `vedo-cli` and write audit events. They
log each step, verification result, and duration without printing secrets.
Backups are stored under `VEDO_BACKUP_DIR` (default `backups/` at the repository
root when invoked from the repository root; Make targets set it explicitly).

### 5.1 Create a full backup

```bash
vedo-cli backup create --full --name <name> --format json
make backup-create NAME=<name> FORMAT=json
tools/scripts/backup.sh <name>
```

The full backup runs in order:

1. **PostgreSQL** — `pg_dump -Fc` for every configured database
   (`vedo_versioning`, `vedo_org`, `vedo_comments`, `vedo_social`,
   `vedo_support`, `vedo_queries` by default; override with
   `VEDO_BACKUP_PG_DATABASES`).
2. **Neo4j** — `neo4j-admin database dump <database> --to-path=<dir>/neo4j`.
3. **MinIO** — `mc mirror --overwrite <alias>/<bucket> <dir>/minio/<bucket>`.
4. **Manifest + verification** — writes `manifest.json` with artifact SHA-256
   hashes and sizes, then verifies the backup.

It returns the backup ID (`backup-YYYYMMDD-HHMMSS-<name>`) and the verification
result. A failure exits non-zero and records the failed step in the manifest.

Connection and tool settings: `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_USER`,
`POSTGRES_PASSWORD`, `NEO4J_DATABASE`, `NEO4J_USER`, `NEO4J_PASSWORD`,
`NEO4J_BOLT_URL`, `VEDO_BACKUP_MINIO_ALIAS`, `VEDO_BACKUP_MINIO_BUCKET`, and
binary overrides `VEDO_PG_DUMP_BIN`, `VEDO_PG_RESTORE_BIN`, `VEDO_PSQL_BIN`,
`VEDO_NEO4J_ADMIN_BIN`, `VEDO_CYPHER_SHELL_BIN`, `VEDO_MC_BIN`.

### 5.2 Verify a backup

```bash
vedo-cli backup verify --id <backup_id> --format json
make backup-verify ID=<backup_id> FORMAT=json
```

Verification recomputes every artifact hash and size, rejects manifest path
escapes, and updates the manifest status (`valid`/`invalid`). Non-zero exit
means the backup is invalid and must not be restored.

### 5.3 Schedule backups

```bash
vedo-cli backup schedule --format json
vedo-cli backup schedule --cron "0 2 * * *" --format json
make backup-schedule FORMAT=json
```

This writes `$VEDO_BACKUP_DIR/schedule.json` with the full cron (default
`0 2 * * *` UTC), incremental cron (`0 * * * *`), retention (`90` days), backup
directory, and the scheduled command. Install that command in the host cron or
job scheduler; the CLI does not modify host crontabs.

### 5.4 Restore a backup

```bash
vedo-cli restore --id <backup_id> --mfa-challenge <fresh_challenge_id> --format json
make restore ID=<backup_id> MFA_CHALLENGE=<fresh_challenge_id> FORMAT=json
VEDO_MFA_CHALLENGE=<fresh_challenge_id> tools/scripts/restore.sh <backup_id>
```

Restore is a category B privileged operation:

- Fresh MFA challenge is mandatory on every invocation; service accounts are
  blocked.
- Production restores (`--env production`) also pass PAM JIT checks and require
  `--ticket <incident_id> --role <role> --mfa-factor webauthn|fido2 --ttl <1-60>`.
- The backup is verified before any destructive command runs.
- Ordered restore: PostgreSQL (`pg_restore --clean --if-exists --no-owner`) →
  Neo4j (`neo4j-admin database load --overwrite-destination=true`) → MinIO
  (`mc mirror --overwrite`) → post-restore checks.
- Post-restore checks: PostgreSQL `SELECT 1`, Neo4j `RETURN 1`, MinIO bucket
  listing, and API Gateway `/health` when `VEDO_HEALTH_URL` is set (default
  `http://localhost:8080/health`; set `VEDO_HEALTH_URL=off` to skip the gateway
  check during an offline drill).
- Any failed step or check exits non-zero with the failure recorded in the
  restore report and audit log.

## 6. Escalation and ownership

### 6.1 Runbook ownership

| Runbook | Owner | Backup role | Review cadence | Drill period |
|---------|-------|-------------|----------------|--------------|
| Operator runbook (OPS-RUNBOOK-001) | SRE Lead | Senior SRE | 3 months | 6 months |
| P0 Neo4j connectivity loss | SRE Lead + Platform Lead | Senior SRE | 3 months | 6 months |
| SEC-004 DDoS attack response | SRE Lead + Security Lead | Senior SRE | 3 months | 6 months |

Missing owner or an overdue mandatory drill for a P0/P1 scenario blocks the
production release.

### 6.2 Escalation matrix

Timers start when the incident is confirmed (alert firing or customer report),
not when the ticket is manually opened.

| Severity | L1 → L2 | L2 → L3 | L3 → L4 | L4 → L5 | L5 → L6 |
|----------|---------|---------|---------|---------|---------|
| P0 | 15 min | 30 min | 1 h | 2 h | 4 h |
| P1 | 30 min | 90 min | 4 h | 8 h | — |

P0 incident roles and response targets: Incident Commander ≤ 5 min,
Operations Lead ≤ 5 min, Communications Lead ≤ 10 min. Customer-facing
communication is published through the status page and support ticket.

### 6.3 Runbook routing

- Neo4j connectivity loss → [p0-neo4j-connectivity-loss.md](./p0-neo4j-connectivity-loss.md)
- DDoS / rate-limit / traffic flood → [SEC-004 DDoS attack response](./sec-004-ddos-response.md)
- All other P0/P1 incidents → follow sections 3–5 here, then escalate per the
  matrix above.

## 7. Drill evidence and review

Every P0/P1 runbook is drilled at least every 6 months (staging or isolated test
stack). Store evidence with the incident/drill ticket and in
`docs/runbooks/drills/` (or the runbook owner's evidence folder) using these
fields:

| Field | Content |
|-------|---------|
| Drill ID / date | Unique id and UTC timestamp |
| Runbook ID / version | Runbook and commit/revision exercised |
| Scenario / environment | E.g. Neo4j connectivity loss in staging |
| Participants | Operator, observer, Incident Commander |
| Timeline | Alert → ack → diagnose → mitigation → recovery timestamps |
| Metrics | Observed MTTD, RTO, RPO vs targets |
| Evidence | `trace_id`, backup ID, restore report, audit event ids, ticket |
| Result | Pass / fail and deviations |
| Action items | Owner, due date, follow-up ticket |
| Sign-off | Runbook owner approval |

Review checklist every 3 months: commands still work, paths/ports match
`deploy/`, owners and contacts current, alert thresholds match
`deploy/observability/prometheus/alert-rules.yml`, and drill actions closed.
