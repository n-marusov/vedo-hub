# SEC-004 — DDoS Attack Response

| Attribute | Value |
|-----------|-------|
| Runbook ID | SEC-004 |
| Owner | SRE Lead + Security Lead |
| Backup role | Senior SRE |
| Review cadence | Every 3 months |
| Drill period | Every 6 months |
| Severity | P1 |
| Parent runbook | [Operator runbook](./operator-runbook.md) |
| Related alerts | DDoS L7 detection, Rate limiting violations spike, WebSocket connection flood, SPARQL endpoint overload, Single IP traffic anomaly |

## Detection signals

| Signal | Source | Threshold |
|--------|--------|-----------|
| Sharp 5xx error growth | Gateway metrics | > 5% over 1 minute |
| "Possible DDoS attack detected" alert | Prometheus Alertmanager | P1 |
| Rate limiting violations spike | Gateway metrics | > 1000 rate-limited requests/minute |
| SPARQL latency p99 > 30 s | SPARQL metrics | Under load > 60 req/min per IP |
| WebSocket connection flood | Collaboration service metrics | > 1000 new connections/minute |
| User reports of unavailability | Support / status page | — |

## Step 1 — Confirm and scope

1. Open the incident ticket and start the P1 escalation timer.
2. Verify service health and capture the failing trace:

   ```bash
   make docker-status ENV=dev
   vedo-cli diagnose compose --format json
   vedo-cli diagnose trace --id <trace_id> --format json
   ```

   If alerts do not carry a trace id, take one from gateway logs
   (`trace_id` field) or a failing request's `X-Trace-Id` header.

3. Check gateway rate-limit and 429 metrics in Prometheus/Grafana
   (`http://localhost:9090`, `http://localhost:3001`) and review the latest
   `deploy/observability/prometheus/alert-rules.yml` thresholds.
4. Identify the offending source: single IP/subnet, tenant, endpoint, or
   WebSocket connection flood. Record the pattern in the ticket.

## Step 2 — Mitigate

1. Enforce or tighten gateway rate limits (unauthenticated 100 req/min,
   authenticated 1000 req/min, per-tenant 5000 req/min, SPARQL 30 req/min per
   IP) and confirm 429 responses dominate instead of 5xx.
2. Block or challenge offending IP ranges at the edge/ingress and WAF, keeping
   allow-lists for known partners.
3. Protect the collaboration path: cap or shed WebSocket connections for
   offending clients; keep ontology read/write paths available.
4. Scale the saturated stateless tier (API Gateway, frontends) if the traffic
   is legitimate-looking; contact the hosting/provider for volumetric scrubbing
   if the attack exceeds local capacity.
5. Do not disable authentication or MFA as a mitigation. Do not expose internal
   services directly to bypass the gateway.

## Step 3 — Verify and communicate

```bash
curl -fsS http://localhost:8080/health
vedo-cli diagnose trace --id <trace_id> --format json
```

Confirm error rate returns below 5%, 429 rate-limit violations return to
baseline, and SPARQL/WebSocket latency is normal. Publish status updates at
each phase and record all mitigations, blocked ranges, and timestamps in the
incident ticket.

## Step 4 — Escalation

P1 escalation timers start at incident confirmation:

| Severity | L1 → L2 | L2 → L3 | L3 → L4 | L4 → L5 |
|----------|---------|---------|---------|---------|
| P1 | 30 min | 90 min | 4 h | 8 h |

Escalate to Security Lead immediately for confirmed L7 attack, credential
abuse, or suspected data exfiltration. For P0 customer impact, follow the P0
matrix in the [operator runbook](./operator-runbook.md).

## Step 5 — Evidence and drill

Store drill/incident evidence: drill or incident ID/date, runbook revision,
signal/threshold observed, trace ids, timeline, mitigations, before/after
metrics, action items with owners, and owner sign-off.

## Requirements

- `REQ-FR-infra.platform.runbook-procedures` (SEC-004)
- `REQ-NFR-infra.maintainability.runbook-ownership-drill-evidence`
