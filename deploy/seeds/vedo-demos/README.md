# VEDO Demos — Seed Data

This directory contains the ontology definitions for the `VEDO Demos` group — 6 demo
projects that users can fork to get started with VEDO Core.

> **Dev seed:** use `make seed-dev` (see [`deploy/seeds/dev/README.md`](../dev/README.md)).
> It creates the default ontology, the `VEDO Demos` group, these 6 projects with
> classes/properties/individuals, commits, comments and releases through the API.
> `bootstrap.sh` is kept as a compatibility wrapper that calls `make seed-dev`.

## Contents

| File | Demo Project | Key Classes |
|------|-------------|-------------|
| `organization.json` | Organization | Organization, Department, Employee, Position |
| `product.json` | Product | Product, Category, Manufacturer, Review |
| `process.json` | Process | Process, Step, Input, Output, Agent |
| `glossary.json` | Glossary | Term, Definition, RelatedTerm, Source |
| `event.json` | Event | Event, Participant, Location, DateTime |
| `envo.obo` | ENVO | Environment Ontology (real ontology, parsed by `deploy/seeds/dev/seed.mjs`) |
| `bootstrap.sh` | Bootstrap script | Creates group + projects + applies sequences |

## Usage

```bash
make seed-dev
```

The dev seed reads these JSON files, converts the operations into ontology
commits and materializes them through versioning-service checkout. ENVO is
parsed from `envo.obo` by `deploy/seeds/dev/seed.mjs`.

## ENVO

`envo.obo` is the Environment Ontology release `2026-10-23` downloaded from
<https://purl.obolibrary.org/obo/envo.obo> (CC0 1.0). `seed.mjs` parses the
bundled OBO at seed time and seeds the full live content rather than an
ENVO-prefix subset:

- all 6,612 non-obsolete terms in the file (ENVO plus terms from imported
  ontologies included in the OBO) as classes, with the `is_a` hierarchy and
  definitions kept in `comment`;
- OBO literals preserved as class annotations: synonyms, xrefs, alternate IDs,
  subsets, OBO comments, `property_value`, `created_by` / `creation_date`,
  `replaced_by` / `consider`, `intersection_of` / `union_of` / `disjoint_from`;
- `relationship` statements preserved as class annotations (`property_iri` is
  the relation IRI, value is the target class ID) because VEDO's class model has
  no dedicated TBox relation edge; the relation itself is also seeded as a
  property;
- all 165 non-obsolete `[Typedef]` properties with definitions, domains/ranges,
  characteristics (`transitive`, `symmetric`, `functional`,
  `inverse_functional`) and typedef annotations, plus synthetic annotation
  properties for the literal annotations (209 properties total).

Obsolete terms/typedefs are still filtered out. The seed commit step chunks
large ENVO deltas and tags them with the revision plus a content digest, so an
updated OBO refreshes an already-seeded dev project as well as seeding a fresh
one.

## Architecture

Each demo project is a regular `Project` with a 1:1 paired `Ontology`. The dev seed:
1. Creates the `VEDO Demos` group
2. Creates 6 projects, each with a paired ontology
3. Records classes, properties and sample individuals as commits on `main`
4. Materializes Neo4j via versioning-service checkout (and the paired ontology id)
5. Sets visibility to `public`, adds comments and a release

Per `ADR-DES.PROCESS.templates-via-forks`, demo projects replace the former `Ontology Template` concept.
There is no separate semver, catalog, metadata.json, or lifecycle review — those mechanisms were
premature automation for a handful of demo projects. Users fork demo projects via `POST /api/v1/projects/{id}/fork`.
