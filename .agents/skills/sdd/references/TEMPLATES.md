# Шаблон артефакта, контракт каталога, поля и enums

Источник — `specs/<dir>/_contract.yaml`, `_template.*` и `README.md` каталога,
которые отдаёт `specs_authoring`. Ничего не выдумывается: если поля нет в
контракте, сервер его не увидит и валидатор не проверит.

## Получение

```
specs_authoring {type:"FR"}                    # всё: contract, template, readme, fields, enums
specs_authoring {dir:"fun-req", include:["contract","fields","enums"]}
specs_authoring {type:"CONTRACT", include:["template"]}
```

Ответ: `structuredContent.authoring{dir, contract, template, readme, fields,
enums}`. `template=null` — у каталога нет `_template.*` (C4, Domain: правится
модель). `include` пуст = все пять. Нужен `type` или `dir`, иначе
`INVALID_PARAMS`; отсутствующий каталог → `INVALID_PATH`.

## Тип → каталог → расширение

`dir_for_type` из `crates/sdd-mcp/src/server/write/mod.rs`; расширение — из
`file_pattern` контракта, иначе `default_extension`.

| type | dir | `file_pattern` | Расширение |
|---|---|---|---|
| `FR` | `fun-req` | `REQ-FR-<domain>.<qualifier>.<action>.yaml` | `.yaml` |
| `NFR` | `nonfun-req` | `REQ-NFR-<area>.<qualifier>.<attribute>.yaml` | `.yaml` |
| `US` | `user-stories` | `US-<domain>.<subdomain>.<action>.feature` | `.feature` |
| `UC` | `use-cases` | `UC-<domain>.<subdomain>.<action>.puml` | `.puml` |
| `BR` | `business-rules` | `BR-<type>.<semantic-tag>.yaml` | `.yaml` |
| `ADR` | `adr` | `ADR-<LEVEL>.<AREA>.<semantic-tag>.md` | `.md` |
| `TC` \| `GATES` | `qa` | `TC-<domain>.<subdomain>.<action>.feature` | `.feature` |
| `CONTRACT` | `contracts` | `<name>.openapi.yaml` \| `.asyncapi.yaml` \| `.proto` \| `.schema.json` | `.yaml` (default) |
| `DOMAIN` | `domain` | `*.puml` \| `*.ttl` \| `*.dbml` \| `domain-events.yaml` | `.yaml` |
| `C4` | `c4` | `workspace.dsl` | `.dsl` |
| `THREAT` | `qa/security` | — | `.yaml` |

Имя файла = `<id>.<ext>` (`artifact_relative`). Для `contracts/rest`,
`contracts/events`, `contracts/grpc` каталог считается известным даже без
`_contract.yaml` на диске.

Без `type`/`dir` каталог угадывается по префиксу ID: `REQ-FR-` → `fun-req`,
`REQ-NFR-` → `nonfun-req`, `US-` → `user-stories`, `UC-` → `use-cases`,
`BR-` → `business-rules`, `ADR-` → `adr`, `TC-` → `qa`. Иначе
`INVALID_PARAMS: нужен type или dir`.

## Обязательные поля и enums

`required_fields` — проверяются для YAML до записи (`validate_yaml_fields`);
для остальных форматов — валидатором каталога после записи.

| Каталог | `required_fields` | `enums` |
|---|---|---|
| `fun-req` | `id`, `title`, `status`, `class`, `priority` | `status`: proposed/approved/implemented/verified/deleted; `class`: `as is`/`to be`; `priority`: P0/P1/P2; `channel`: GUI/API/CLI/Schedule/Mixed |
| `nonfun-req` | `id`, `title`, `status`, `class`, `priority`, `area` | то же + `area`: api/security/data/infra/ui/ops/integration/process/doc |
| `business-rules` | `id`, `type`, `status`, `priority` | `type`: fact/action/integrity/auth/derivation; `priority`: High/Medium/Low; `status` lifecycle |
| `adr` | `status`, `date`, `domain`, `subdomain`, `requirements` | `status`: ЧЕРНОВИК/ПРЕДЛОЖЕНО/ПРИНЯТО/УСТАРЕЛО/ЗАМЕНЕНО |
| `contracts` | `id`, `name`, `type`, `format`, `version`, `from`, `to` | `status`: implemented/planned; `format`: proto/openapi-3.1/asyncapi-3.0/json-schema-2020-12/custom-yaml |
| `user-stories` | — | `class`, `priority` |
| `use-cases` | — | `priority`, `class` |
| `qa` | — | `class`, `priority` |
| `domain`, `c4` | — | `{}` |

Корневой `specs/_contract.yaml`: `enums.status` = proposed/approved/
implemented/verified/deleted; `id_pattern` покрывает `G*`, `P*`, `D*`, `A*`,
`VF*`, `KI-NNN`, `TBD-*` и kebab-slug. `impact_nodes: 50`;
`eval_budgets`: id 3, term 5, slice 12, gaps 10, codegen 5, navigate 5,
answer 8, index 20, impact 20.

## ID-паттерны каталогов

| Каталог | `id_pattern` | Пример |
|---|---|---|
| `fun-req` | `^REQ-FR-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$` | `REQ-FR-vnc.session.open` |
| `nonfun-req` | `^REQ-NFR-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$` | `REQ-NFR-api.auth.latency` |
| `business-rules` | `^BR-[a-z0-9-]+\.[a-z0-9-]+$` | `BR-integrity.vnc-password-eight-bytes` |
| `user-stories` | `^US-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$` | `US-vnc.session.open` |
| `use-cases` | `^UC-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$` | `UC-vnc.session.open` |
| `qa` | `^TC-[a-z0-9-]+\.[a-z0-9-]+\.[a-z0-9-]+$` | `TC-vnc.session.open` |
| `adr` | `^ADR-[A-Za-z0-9]+(?:\.[A-Za-z0-9-]+)+$` | `ADR-2.security.transport` |
| `contracts` | `^contract-[a-z0-9-]+$` | `contract-session` |
| `c4` | `^workspace$` | `workspace` |
| `domain` | `^[A-Za-z][A-Za-z0-9]*$` | `Domain` |

Несовпадение → `INVALID_ID` до записи; ID в `content` обязан равняться
аргументу `id`, иначе `INVALID_CONTENT`.

## Формы шаблонов

**YAML (FR/NFR/BR).** Верхние поля по контракту, затем ответная поверхность:
`summary`, `keyFacts[]`/`normativeValues[]` с `source`, `topics`, `tbd`.
`keyFacts.source` — ссылка на `BR-…`, `UC-…`, `REQ-FR-…`, `TBD-…`. Для BR —
`statement`, `parameters[]` с `source`.

**Gherkin (US/TC, `.feature`).** `# language: ru`, `@<ID>`, `Функция:`,
`Предыстория:`, `Сценарий:` с `Дано/Когда/Тогда`. ID-тег обязан нести ID
артефакта (`@US-…`, `@TC-…`) — `validate_traceability` ищет его в `.feature`.

**PlantUML (UC, `.puml`).** `@startuml uc-sequence`, комментарии с контрактом и
полями (`Актор:`, `Приоритет:`, `Домен:`, `Поддомен:`), участники и сообщения.
Статус в `.puml` не поддерживается (`INVALID_CONTENT`).

**Markdown (ADR).** H1 `ADR-<LEVEL>.<AREA>.<semantic-tag>: <Название>`, строки
`**Статус:**`, `**Дата:**`, `**Домен:**`, `**Поддомен:**`,
`**Требования-источники:**`. Статус — русское слово из `enums.status`.

**Контракты.** Имя = интерфейс, а не ID требования. Запись через `specs_upsert`
даёт `<id>.<ext>` в `specs/contracts/`; файлы форматов в `rest/`, `events/`,
`grpc/`, `schemas/` ведутся по `specs/contracts/INDEX.yaml` и правятся вне
upsert-пути (ссылки на них проверяет `validate_contracts`).

**C4 / Domain.** `_template.*` нет: C4 — один `workspace.dsl`, Domain — набор
моделей (`domain-model.puml`, `behavior.puml`, `ontology.ttl`, `schema.dbml`,
`domain-events.yaml`). Для C4 `specs_upsert {id:"workspace"}` даёт каноничный
`specs/c4/workspace.dsl`. Для Domain upsert даёт `<id>.yaml`, а канон — файл
модели с другим именем: правку делать `update` существующего артефакта, а новый
файл модели создавать вне upsert-пути.

## Реестры пробелов

`specs/open-questions.md` и `specs/known-issues.md` — Markdown-таблицы с
заголовком `| ID |`. `specs_gap_register` вставляет строку сразу после
разделителя:

- `ki` → `| \`KI-NNN\` | <affects> | — | <affects> | \`open\` | — |`
- остальные → `| \`TBD-…\` | <affects> | — | <affects> | — | \`open\` |`

Нет `| ID |` или разделителя `|--` → `INVALID_CONTENT`.

## Реестр связей

`specs/traceability.yaml`: `version: 1`, `relations[]` с `type`, `from{id,
path}`, `to{id, path}`, `status`, опционально `evidence`. `specs_link`
вставляет блок текстово, сохраняя комментарии; статусы — `proposed`,
`approved`, `verified`, `stale`; типы — из `RELATION_TYPES` валидатора
трассируемости.
