# VEDO Demos — Seed Data

This directory contains the ontology definitions for the `VEDO Demos` group — 5 demo
projects that users can fork to get started with VEDO Core.

> **Dev seed:** use `make seed-dev` (see [`deploy/seeds/dev/README.md`](../dev/README.md)).
> It creates the default ontology, the `VEDO Demos` group, these 5 projects with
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
| `bootstrap.sh` | Bootstrap script | Creates group + projects + applies sequences |

## Usage

```bash
make seed-dev
```

The dev seed reads these JSON files, converts the operations into ontology
commits and materializes them through versioning-service checkout.

## Architecture

Each demo project is a regular `Project` with a 1:1 paired `Ontology`. The dev seed:
1. Creates the `VEDO Demos` group
2. Creates 5 projects, each with a paired ontology
3. Records classes, properties and sample individuals as commits on `main`
4. Materializes Neo4j via versioning-service checkout (and the paired ontology id)
5. Sets visibility to `public`, adds comments and a release

Per `ADR-DES.PROCESS.templates-via-forks`, demo projects replace the former `Ontology Template` concept.
There is no separate semver, catalog, metadata.json, or lifecycle review — those mechanisms were
premature automation for 5 projects. Users fork demo projects via `POST /api/v1/projects/{id}/fork`.
