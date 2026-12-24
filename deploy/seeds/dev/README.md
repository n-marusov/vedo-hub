# Dev Seed — Default Ontology & Demo Content

Seeds the dev stack with a realistic world you can explore through the UI and
APIs:

- group hierarchy `VEDO Dev / Platform` and public `VEDO Demos`
- default project `VEDO Hub Domain` with the VEDO Hub domain ontology
  (`specs/domain/ontology.ttl`) plus sample individuals
- five public demo projects (`Organization`, `Product`, `Process`, `Glossary`,
  `Event`) built from `deploy/seeds/vedo-demos/*.json` with sample ABox
- three commits per ontology (`main`), plus a `feature/review-notes` branch on
  the default project
- threaded comments on classes, properties and individuals
- a `v1.0.0` release on each project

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

## Files

| File | Purpose |
|------|---------|
| `seed.mjs` | Idempotent API seeding + verification |
| `seed-data.mjs` | Default ontology, demo projects, members, comments, feature branch |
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
