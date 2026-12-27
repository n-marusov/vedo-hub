# P0 — Neo4j Connectivity Loss

| Attribute | Value |
|-----------|-------|
| Runbook ID | P0-NEO4J-01 |
| Owner | SRE Lead + Platform Lead |
| Backup role | Senior SRE |
| Review cadence | Every 3 months |
| Drill period | Every 6 months |
| Severity | P0 |
| Parent runbook | [Operator runbook](./operator-runbook.md) |
| Related runbooks | [SEC-004 DDoS attack response](./sec-004-ddos-response.md) |
| Primary alerts | Neo4j healthcheck failure, ontology-service 5xx spike, API Gateway 5xx spike, `leader-unavailable` Neo4j logs |

## Symptoms and impact

- `neo4j` container/process unreachable or failing its `cypher-shell` healthcheck.
- `ontology-service` returns 5xx / timeouts; API Gateway 5xx rises above 5%.
- Trace shows failing service `ontology-service` or `neo4j-cluster` with
  `leader-unavailable` / connection refused spans.
- Ontology reads, writes, imports, and materialization through versioning
  checkout fail.

## Targets

| Component | RPO | RTO |
|-----------|-----|-----|
| TBox (ontology schema) | 5 min | 30 min |
| ABox (ontology individuals) | 15 min | 1 h |
| Version Store (PostgreSQL) | 1 h | 2 h |
| Object storage / LFS (MinIO) | 24 h | 4 h |

## Step 1 — Diagnose (target ≤ 10 minutes)

1. Confirm the alert and start the escalation timer; create/track an incident
   ticket with severity P0.
2. Run the single-command diagnosis using the trace id from the alert:

   ```bash
   vedo-cli diagnose trace --id <trace_id> --format json
   # or: make diagnose-trace ID=<trace_id> FORMAT=json
   ```

   Expected output: `failing_services` contains `ontology-service` / Neo4j
   service name, Tempo shows connection errors or `leader-unavailable`, Loki has
   matching `trace_id` logs, Prometheus shows error rate/latency spike. The
   `recommendation` field points to the failing service.

3. Check container and service health:

   ```bash
   make docker-status ENV=dev
   vedo-cli diagnose compose --format json
   ```

4. Inspect logs:

   ```bash
   docker compose --env-file config/.env.dev -f deploy/docker-compose.dev.yml \
     logs --tail=200 neo4j ontology-service
   ```

5. Check Neo4j from inside the container:

   ```bash
   docker compose --env-file config/.env.dev -f deploy/docker-compose.dev.yml \
     exec -T neo4j cypher-shell -u neo4j -p "$NEO4J_PASSWORD" 'RETURN 1'
   ```

   Also check host disk space, memory pressure, and Neo4j data volume health
   (`docker inspect`, `df -h`, `docker stats`). If only leader election/network
   connectivity is flaky, record whether other infrastructure (`postgres`,
   `redis`, `minio`) is healthy — a broader host/network fault has a different
   escalation path.

## Step 2 — Mitigate

1. **Transient connectivity / crashed container** — restart Neo4j and wait for
   its healthcheck:

   ```bash
   docker compose --env-file config/.env.dev -f deploy/docker-compose.dev.yml restart neo4j
   make docker-status ENV=dev
   ```

   Confirm `ontology-service` recovers without restart; if it keeps stale
   connections, restart `ontology-service` after Neo4j is healthy.

2. **Corrupted or lost Neo4j data** — restore from the latest verified backup.
   Do not delete the data volume until the backup is verified and the incident
   commander approves:

   ```bash
   vedo-cli backup verify --id <backup_id> --format json
   vedo-cli restore --id <backup_id> --mfa-challenge <fresh_challenge_id> --format json
   ```

   In staging/production, use the PAM-approved production path:

   ```bash
   vedo-cli restore --id <backup_id> \
     --env production --ticket <incident_id> --role <role> \
     --mfa-factor webauthn --ttl 30 \
     --mfa-challenge <fresh_challenge_id> --format json
   ```

   Restore is ordered: PostgreSQL → Neo4j → MinIO, then post-restore checks
   (PostgreSQL `SELECT 1`, Neo4j `RETURN 1`, MinIO listing, API Gateway
   `/health`). A failed check exits non-zero — keep the incident open and
   escalate.

3. If restore cannot complete within the RTO or the backup is invalid, escalate
   immediately per the matrix below and record the reason in the incident
   ticket.

## Step 3 — Verify recovery

```bash
make docker-status ENV=dev
curl -fsS http://localhost:8080/health
vedo-cli diagnose trace --id <trace_id> --format json
curl -fsS http://localhost:8080/api/v1/graphql  # or a read-only ontology query through the UI/API
```

- Neo4j healthcheck is `healthy`; `ontology-service` returns healthy.
- A read and a write through the API/UI succeed; no new 5xx in Prometheus.
- Post-restore checks in the restore report are all `ok`.
- Record the final timeline and evidence in the incident ticket.

## Step 4 — Escalation

Timers start at incident confirmation (alert or customer report).

| Severity | L1 → L2 | L2 → L3 | L3 → L4 | L4 → L5 | L5 → L6 |
|----------|---------|---------|---------|---------|---------|
| P0 | 15 min | 30 min | 1 h | 2 h | 4 h |

Assign Incident Commander ≤ 5 min, Operations Lead ≤ 5 min, Communications
Lead ≤ 10 min for P0. Keep the ticket and status page updated at each phase
(acknowledged, investigating, mitigating, recovered).

## Step 5 — Drill scenario (example)

Scenario: Neo4j primary connectivity loss in staging during working hours.

1. Alert fires → ticket is created automatically and the escalation timer starts.
2. Operator opens this runbook (`docs/runbooks/p0-neo4j-connectivity-loss.md`).
3. Operator runs `vedo-cli diagnose trace --id <trace_id>` and sees
   `neo4j-cluster` / `leader-unavailable` with a recommendation.
4. Operator confirms compose health and Neo4j logs, restarts or restores Neo4j.
5. Operator verifies read/write recovery and records MTTD/RTO evidence.

Drill evidence must include: drill ID/date, runbook revision, environment,
participants, timeline, observed MTTD and RTO, trace/backup/restore evidence,
deviations, action items with owners, and owner sign-off. Store it with the
drill ticket and under `docs/runbooks/drills/`.

## Requirements

- `REQ-NFR-infra.usability.runbook-usability`
- `REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence`
- `REQ-NFR-data.reliability.backup-retention`
- `ADR-DES.OPS.support-sla-and-escalation-strategy`
