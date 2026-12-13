# Индекс референсов

Доступные базы знаний для AI-агентов проекта.

| Референс | Тема | Источники | Обновлён |
|----------|------|-----------|----------|
| [markdown](markdown.md) | CommonMark и GFM: блоки, inline, таблицы, экранирование, конвенции SDD | spec.commonmark.org, github.github.com/gfm | 2026-11-21 |
| [yaml](yaml.md) | YAML 1.2.2: стили, скаляры, якоря, теги, `INDEX.yaml`, трассируемость | yaml.org, spec.openapis.org | 2026-11-21 |
| [gherkin](gherkin.md) | Gherkin: Feature/Rule/Scenario, шаги, Outline, Doc Strings, Data Tables, локализация | cucumber.io, github.com/cucumber | 2026-11-21 |
| [iso-iec-ieee-29148](iso-iec-ieee-29148.md) | Инженерия требований: BRS/StRS/SyRS/SRS, характеристики требования и набора, атрибуты, верификация, трассируемость | iso.org, ISO/IEC/IEEE 29148:2018 | 2026-11-21 |
| [iso-iec-25010](iso-iec-25010.md) | Модель качества продукта: 9 характеристик, подхарактеристики, изменения редакции 2023, метрики NFR | iso.org, quality.arc42.org, blog.spree.de | 2026-11-21 |
| [dmn](dmn.md) | DMN: DRG/DRD, decision table, FEEL, hit policies, агрегаторы, XML-структура | omg.org/spec/DMN, docs.camunda.io | 2026-11-21 |
| [owl-2-turtle](owl-2-turtle.md) | OWL 2 и Turtle (W3C): RDF-тройки, префиксы, blank nodes, классы, ограничения, свойства, профили | w3.org/TR/owl2-overview, w3.org/TR/owl2-primer, w3.org/TR/turtle | 2026-11-21 |
| [plantuml](plantuml.md) | PlantUML: sequence/state/class, участники, альтернативы, notes, валидация `-checkonly` | plantuml.com | 2026-11-21 |
| [c4-structurizr-dsl](c4-structurizr-dsl.md) | C4 model и Structurizr DSL: абстракции, представления, deployment, директивы | c4model.com, docs.structurizr.com | 2026-11-21 |
| [adr](adr.md) | ADR: архитектурно значимые решения, формат Nygard, шаблон SDD, статусы, supersede | adr.github.io, cognitect.com | 2026-11-21 |
| [openapi](openapi.md) | OpenAPI 3.1: документ, paths/operations, parameters, requestBody, responses, components, security, Schema Object | spec.openapis.org | 2026-11-21 |
| [asyncapi](asyncapi.md) | AsyncAPI 3.0: каналы, операции, сообщения, correlationId, bindings, security schemes | asyncapi.com | 2026-11-21 |
| [protocol-buffers](protocol-buffers.md) | Protocol Buffers proto3: сообщения, поля, enums, oneof, maps, services, эволюция, JSON mapping | protobuf.dev | 2026-11-21 |
| [json-schema](json-schema.md) | JSON Schema 2020-12: `$id`/`$ref`/`$defs`, валидация, аппликаторы, unevaluated, форматы | json-schema.org | 2026-11-21 |
| [dbml](dbml.md) | DBML: project/schema/table/column, indexes, refs, enums, TablePartial, records | dbml.dbdiagram.io | 2026-11-21 |
| [prek](prek.md) | prek: установка, конфигурация YAML/TOML, Git-хуки, GitHub Actions, миграция с pre-commit | prek.j178.dev, github.com/j178/prek, github.com/j178/prek-action | 2026-11-21 |

## Проектные референсы

| Референс | Тема | Источники | Обновлён |
|----------|------|-----------|----------|
| [neo4j-cypher](neo4j-cypher.md) | Neo4j Cypher: графовые паттерны, клаузы, синтаксис, приёмы использования | neo4j.com/docs/cypher-manual, github.com/neo4j/docs-cypher | 2026-07-13 |
| [w3c-turtle](w3c-turtle.md) | W3C Turtle — компактный синтаксис RDF 1.1: грамматика, парсинг | w3.org/TR/turtle | 2026-07-12 |
| [w3c-sparql-query](w3c-sparql-query.md) | SPARQL 1.0: графовые паттерны, фильтры, формы запросов, именованные графы | w3.org/TR/rdf-sparql-query | 2026-07-13 |
| [uv](uv.md) | uv — менеджер пакетов и проектов Python | docs.astral.sh/uv | 2026-07-16 |
| [ruff](ruff.md) | Ruff — линтер и форматтер Python | docs.astral.sh/ruff | 2026-07-16 |
| [biome](biome.md) | Biome — форматтер и линтер веб-стека | biomejs.dev | 2026-07-16 |
| [lefthook](lefthook.md) | Lefthook — менеджер Git-хуков: установка, конфигурация, команды, скрипты, параллельность | lefthook.dev, github.com/evilmartians/lefthook | 2026-07-25 |
| [gitlab-projects-groups-api](gitlab-projects-groups-api.md) | GitLab REST API v4 — Projects & Groups: CRUD, видимость, sharing, архивирование, перенос, пагинация, access levels | docs.gitlab.com/api/groups, docs.gitlab.com/api/projects | 2026-07-21 |
| [gitlab-commits-branches-mrs-api](gitlab-commits-branches-mrs-api.md) | GitLab REST API v4 — Commits, branches, merge requests: CRUD, diff, pipelines, rebase, merge statuses | docs.gitlab.com/api/commits, docs.gitlab.com/api/branches, docs.gitlab.com/api/merge_requests | 2026-08-01 |
| [pnpm-v11-settings](pnpm-v11-settings.md) | Миграция настроек pnpm v11: overrides в pnpm-workspace.yaml, устаревшее поле pnpm, формат конфигурации | pnpm.io/settings, pnpm.io/package_json | 2026-07-29 |

## Соответствие форматов артефактам SDD

| Формат | Артефакты `specs/` | Референс |
|---|---|---|
| Markdown | `vision.md`, `glossary.md`, `open-questions.md`, `known-issues.md`, `adr/`, README каталогов | [markdown](markdown.md) |
| YAML | `fun-req/*.yaml`, `nonfun-req/*.yaml`, `business-rules/*.yaml`, `domain/domain-events.yaml`, `qa/gates.yaml`, `qa/security/*.yaml`, `traceability.yaml`, `contracts/INDEX.yaml` | [yaml](yaml.md) |
| Gherkin | `user-stories/*.feature`, `qa/*.feature` | [gherkin](gherkin.md) |
| ISO/IEC/IEEE 29148 | `fun-req/`, `nonfun-req/` | [iso-iec-ieee-29148](iso-iec-ieee-29148.md) |
| ISO/IEC 25010 | `nonfun-req/`, `qa/gates.yaml` | [iso-iec-25010](iso-iec-25010.md) |
| DMN | `business-rules/*.dmn` | [dmn](dmn.md) |
| OWL 2 + Turtle | `domain/ontology.ttl` | [owl-2-turtle](owl-2-turtle.md) |
| UML + PlantUML | `domain/*.puml`, `use-cases/*.puml` | [plantuml](plantuml.md) |
| C4 + Structurizr DSL | `c4/workspace.dsl` | [c4-structurizr-dsl](c4-structurizr-dsl.md) |
| ADR | `adr/` | [adr](adr.md) |
| OpenAPI | `contracts/rest/*.openapi.yaml` | [openapi](openapi.md) |
| AsyncAPI | `contracts/events/*.asyncapi.yaml` | [asyncapi](asyncapi.md) |
| Protocol Buffers | `contracts/grpc/` (источник — внешний репозиторий) | [protocol-buffers](protocol-buffers.md) |
| JSON Schema | `contracts/schemas/` (`common.json` предусмотрен) | [json-schema](json-schema.md) |
| DBML | `domain/schema.dbml` | [dbml](dbml.md) |

## Использование

- `/aif-plan` и `/aif-implement` читают референсы как доменный контекст.
- `/aif-grounded` использует их как источники доказательств.
- `/aif-explore` ссылается на них при исследовании.
- Чтобы сделать референс обязательным для skill, добавьте ссылку в `.ai-factory/RULES.md`.
