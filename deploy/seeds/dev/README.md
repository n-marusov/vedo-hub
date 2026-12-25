# Dev Seed — Default Ontology & Demo Content

Seeds the dev stack with a realistic world you can explore through the UI and
APIs:

- group hierarchy `VEDO Dev / Platform` and public `VEDO Demos`
- default project `VEDO Hub Domain` with the VEDO Hub domain ontology
  (`specs/domain/ontology.ttl`) plus sample individuals
- five public demo projects (`Organization`, `Product`, `Process`, `Glossary`,
  `Event`) built from `deploy/seeds/vedo-demos/*.json` with sample ABox
- three commits per ontology (`main`), plus feature branches and merge
  requests (open, merged and closed states) with notes and approvals
- threaded comments on classes, properties and individuals
- a `v1.0.0` release on each project
- stars, issues and saved SPARQL/Cypher queries for every project
- an attribute policy (`uri_prefix` read rule) per project
- validation history runs, agent sandboxes with proposals/gate/audit entries,
  and MCP audit records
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

## In-memory and startup seed

Several services keep state in memory and reset on restart:

- API Gateway: inbox (`VEDO_DEV_SEED=true` seeds five dev items at startup),
  validation history, query library, agent sandboxes and audit
- social-service: stars, issues, profiles and commissions (includes the
  `user-123` profile, one available commission and a seeded sponsorship)
- mcp-server: audit records
- publisher-service: releases and deployments

Run `make seed-dev` again after restarting these services to restore the
HTTP-seeded data.

## Files

| File | Purpose |
|------|---------|
| `seed.mjs` | Idempotent API seeding + verification |
| `seed-data.mjs` | Default ontology, demo projects, members, comments, merge requests, issues, saved queries, agent proposals |
| `ensure-dbs.sh` | Creates missing per-service PostgreSQL databases on existing dev volumes |

## Notes

- `project.id` and `project.ontology_id` are distinct UUIDs. The current UI and
  dashboard address them inconsistently; the seed therefore creates the
  project-scoped history under `project.id` and also materializes the same
  ontology graph and comments under `project.ontology_id`.
- `versioning-service` must have `ONTOLOGY_SERVICE_URL` set (it is configured in
  `deploy/docker-compose.yml`) so checkout materializes into Neo4j.
- The seed uses the dev JWT private key `tests/e2e/scripts/test-jwt-key.pem` to
  mint short-lived Owner/Maintainer/Developer tokens for users `user-123`,
  `alice` and `bob`.
