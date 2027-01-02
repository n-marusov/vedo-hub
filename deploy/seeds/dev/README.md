# Dev Seed — Default Ontology & Demo Content

Seeds the dev stack with a realistic world you can explore through the UI and
APIs:

- group hierarchy `VEDO Dev / Platform` and public `VEDO Demos`
- project `VEDO Core Dev` in `VEDO Dev` with a platform-services ontology
- default project `VEDO Hub Domain` in `Platform` with an extended VEDO Hub
  domain ontology (organization, ontologies, versioning, review, publishing,
  collaboration, validation, AI sandboxes, social features, support; 27 classes,
  56 properties, 32 sample individuals) plus annotations
- five public demo projects in `VEDO Demos` (`ENVO`, `UO`, `PO`, `QUDT`,
  `Brick`) loaded from `deploy/seeds/vedo-demos/`:
  - ENVO, UO, PO — OBO ontologies parsed at seed time;
  - QUDT, Brick — normalized JSON converted from pinned RDF releases by
    `deploy/seeds/vedo-demos/convert_rdf_ontologies.py`
- commits per ontology (`main`, chunked and tagged with the source revision
  and content digest for large ontologies), plus feature branches and merge
  requests (open, merged and closed states) with notes and approvals
- threaded comments on classes, properties and individuals (stored once under
  the canonical ontology id; 8 seeded comments in total)
- a `v1.0.0` release on each project
- stars, an attribute policy (`uri_prefix` read rule), validation history,
  agent sandboxes and MCP audit records for every project; issues and saved
  SPARQL/Cypher queries for the default project
- dev inbox items, owner profile, commission and sponsorship (startup seed)

## Usage

```bash
make seed-dev
```

`make docker-up ENV=dev` runs the seed automatically after the dev stack is
started. The seed is idempotent and safe to run repeatedly.

The seed runs through the API Gateway (and the ontology internal state
endpoint for the paired ontology id) so data follows the real write path:

1. `POST /api/v1/groups`, `/api/v1/projects`, `/api/v1/projects/:id/members`
2. `POST /api/v1/versioning/branches` and `/api/v1/versioning/commits`
3. `POST /api/v1/versioning/commits/:id/checkout` → materializes Neo4j
4. `POST /api/v1/ontologies/:id/comments`
5. `POST /api/v1/projects/:id/releases`
6. `POST /api/v1/projects/:id/star`, `/issues`, `/saved_queries`, `/policies`
7. `POST /api/v1/projects/:id/repository/validate`
8. `POST /api/v1/projects/:id/agent/sandboxes` (+ proposals, gate, accept)
9. `POST /api/v1/mcp` `tools/call` on the MCP server (audit records)
10. `PUT /api/v1/authors/:handle/ontologies` — registers author profile ontology
    links (`alice`, `bob`, `user-123`) using the real `VEDO Demos`
    project/ontology UUIDs created in step 1

## Persistence and startup seed

Seeded data is persisted in per-service PostgreSQL databases and survives
container restarts; `make seed-dev` does not need to be rerun after a restart:

| Database | Owner / state |
|----------|---------------|
| `vedo_social` | social-service: stars, issues, author profiles, author ontology links (`author_ontologies`), sponsorship tiers/sponsorships, commissions/payouts (startup seed includes the `user-123` profile, one available commission and one sponsorship; migrations `001_initial_schema.sql` and `002_author_ontologies.sql` run on startup) |
| `vedo_queries` | API Gateway query library: saved SPARQL/Cypher queries and export jobs |
| `vedo_gateway` | API Gateway-owned stores: inbox, validation history, agent sandboxes/policies/audits, refinement history, MCP audit access logs |
| `vedo_mcp` | mcp-server: MCP tool-call audit records (`mcp_audit_logs`, migration owned by mcp-server) |
| `vedo_publisher` | publisher-service: snapshot, release and deployment metadata (snapshot payload object storage remains M11/KI-001) |
| `vedo_support` | support seed data |
| `vedo_org`, `vedo_versioning`, `vedo_comments` | org/auth, versioning and commenting stores |

Each service owns its schema and applies its own migration on startup. When a
service starts with an empty store, its idempotent startup seed populates dev
defaults (for example the API Gateway `VEDO_DEV_SEED=true` inbox items and the
social profile/commission/sponsorship seed); existing rows are preserved.

`deploy/seeds/dev/ensure-dbs.sh` creates any missing service database on an
existing PostgreSQL volume (fresh volumes get them from
`deploy/postgres/init/03-create-service-dbs.sql`) and restarts services whose
database or tables are missing so they can reconnect and migrate.

Most services fall back to in-memory stores when their `*_DATABASE_URL` variable
is unset — state written in that mode is not persisted across restarts.
`social-service` is different: it requires `SOCIAL_DATABASE_URL` and exits at
startup when it is missing, so stars, issues, profiles, sponsorships and
commissions always use PostgreSQL.

## Files

| File | Purpose |
|------|---------|
| `seed.mjs` | Idempotent API seeding + verification |
| `seed-data.mjs` | Default VEDO Hub ontology, demo project definitions, members, comments, merge requests, issues, saved queries, agent proposals |
| `../vedo-demos/` | Demo ontology sources: `envo.obo`, `uo.obo`, `po.obo`, `qudt.json`, `brick.json` and the RDF converter |
| `ensure-dbs.sh` | Creates missing per-service PostgreSQL databases on existing dev volumes and runs the idempotent comment alias cleanup |
| `cleanup-comment-aliases.sql` | Idempotent KI-048 cleanup: moves legacy comments from `project.id` to the paired `ontology_id` and removes duplicate threads |

## Notes

- `project.id` and `project.ontology_id` are distinct UUIDs. Comments are seeded
  once under the canonical `project.ontology_id`; the API Gateway resolves both
  `project.id` and `ontology_id` comment queries to that canonical scope.
  `ensure-dbs.sh` runs an idempotent cleanup that moves legacy comment rows off
  `project.id` and removes duplicate threads (KI-048).
- `versioning-service` must have `ONTOLOGY_SERVICE_URL` set (it is configured in
  `deploy/docker-compose.yml`) so checkout materializes into Neo4j.
- The seed uses the dev JWT private key `tests/e2e/scripts/test-jwt-key.pem` to
  mint short-lived Owner/Maintainer/Developer tokens for users `user-123`,
  `alice` and `bob`.
- Demo ontology attribution: ENVO (CC0 1.0), UO (CC BY 4.0), PO (CC BY 4.0),
  QUDT (CC BY 4.0), Brick Schema (BSD-3-Clause). See
  `deploy/seeds/vedo-demos/README.md` for source URLs and pinned releases.
