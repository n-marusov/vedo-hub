# VEDO Demos — Seed Data

This directory contains the ontology sources for the `VEDO Demos` group — 5 public
demo projects that users can fork to get started with VEDO Core.

> **Dev seed:** use `make seed-dev` (see [`deploy/seeds/dev/README.md`](../dev/README.md)).
> It creates the default VEDO Hub ontology, the `VEDO Demos` group, these 5 projects
> with classes/properties/individuals, commits and releases through the API.
> `bootstrap.sh` is kept as a compatibility wrapper that calls `make seed-dev`.

## Contents

| File | Demo Project | Loader | Seeded content (live) | License |
|------|--------------|--------|-----------------------|---------|
| `envo.obo` | ENVO | OBO parser (`seed.mjs`) | 6,612 classes, 209 properties | CC0 1.0 |
| `uo.obo` | UO | OBO parser (`seed.mjs`) | 573 classes, 3 properties | CC BY 4.0 |
| `po.obo` | PO | OBO parser (`seed.mjs`) | 1,659 classes, 26 properties | CC BY 4.0 |
| `qudt.json` | QUDT | normalized JSON (`seed.mjs`) | 228 classes, 283 properties, 4,958 individuals | CC BY 4.0 |
| `brick.json` | Brick | normalized JSON (`seed.mjs`) | 1,284 classes, 93 properties, 673 individuals | BSD-3-Clause |
| `convert_rdf_ontologies.py` | — | regeneration tool | Converts Brick/QUDT RDF to `*.json` | — |
| `bootstrap.sh` | — | compatibility wrapper | Calls `make seed-dev` | — |

Counts are after filtering obsolete/deprecated terms and include only content
present in the bundled release files. ENVO, UO and PO are parsed at seed time:
`is_a` becomes the class hierarchy, `def` becomes the class comment, and OBO
literals (synonyms, xrefs, alternate IDs, subsets, `property_value`,
`created_by` / `creation_date`, `relationship`, `intersection_of` / `union_of` /
`disjoint_from`) are preserved as annotations. `[Typedef]` entries become
properties with definitions, domains/ranges, characteristics and annotations;
synthetic annotation properties describe the literal annotations.

QUDT and Brick are stored as normalized JSON because the seed container has no
RDF parser. `convert_rdf_ontologies.py` downloads the pinned upstream releases,
extracts classes/properties/annotations and individuals, validates references and
writes `qudt.json` / `brick.json`:

```bash
uv run --with rdflib python deploy/seeds/vedo-demos/convert_rdf_ontologies.py
```

- **QUDT 3.5.5**: schema classes/properties plus units, quantity kinds,
  dimension vectors, constants and prefixes as individuals; cross-references
  (`hasQuantityKind`, `hasDimensionVector`, `unitForQuantityKind`,
  `quantityValue`, etc.) are preserved.
- **Brick 1.5.0**: classes/properties with `skos:definition` comments and
  `brick:hasAssociatedTag` / `brick:hasQuantity` / `brick:hasSubstance`
  annotations; tags, substances and quantities are seeded as individuals.

## Provenance and attribution

| Ontology | Pinned source | License |
|----------|---------------|---------|
| ENVO | <https://purl.obolibrary.org/obo/envo.obo> release `2026-10-23` | CC0 1.0 |
| UO | <https://purl.obolibrary.org/obo/uo.obo> release `2026-10-12` | CC BY 4.0 |
| PO | <https://purl.obolibrary.org/obo/po.obo> release `2026-01-09` | CC BY 4.0 |
| QUDT | <https://github.com/qudt/qudt-public-repo/releases/tag/v3.5.5> | CC BY 4.0 |
| Brick | <https://github.com/BrickSchema/Brick/releases/tag/v1.5.0> (`Brick-only.ttl`) | BSD-3-Clause |

The dev seed commit messages include the source revision and a content digest,
so an updated OBO/JSON file refreshes an already-seeded dev project instead of
being skipped as a duplicate.

## Architecture

Each demo project is a regular `Project` with a 1:1 paired `Ontology`. The dev seed:
1. Creates the `VEDO Demos` group
2. Creates 5 projects, each with a paired ontology
3. Records classes, properties and individuals as commits on `main`
4. Materializes Neo4j via versioning-service checkout (and the paired ontology id)
5. Sets visibility to `public`, adds a release and author links

Per `ADR-DES.PROCESS.templates-via-forks`, demo projects replace the former `Ontology Template` concept.
There is no separate semver, catalog, metadata.json, or lifecycle review — those mechanisms were
premature automation for a handful of demo projects. Users fork demo projects via `POST /api/v1/projects/{id}/fork`.
