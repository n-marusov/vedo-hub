# `sdd-mcp`: точные схемы инструментов

Источник — `crates/sdd-mcp/manifest.json` (schema 1, сервер `sdd-mcp` 0.1.0).
Схемы ниже дословны по аргументам; `additionalProperties: false` у всех
инструментов, то есть лишний аргумент даёт `INVALID_PARAMS`.

## Имена инструментов в харнессе

| Харнесс | Префикс | Пример |
|---|---|---|
| Текущий (`sdd-specs`) | `mcp__sdd_specs_` | `mcp__sdd_specs_specs_upsert` |
| Харнессы без санитизации имени | `mcp__<server>__` | `mcp__sdd-specs__specs_upsert` |

Сервер объявляет 12 read-only инструментов без флагов и 17 с `--allow-write`.
Без флага write-тулы не декларируются вовсе: вызов → `UNKNOWN_TOOL`.

## Конверт ответа

Каждый успешный ответ несёт `structuredContent` с обязательными
`index_state`, `corpus`, `citations`, `tokens`, `warnings`
(`manifest.json#envelopeSchema`):

- `index_state`: `fresh` | `stale` | `missing` | `inconsistent`;
- `corpus`: `sha256`, `schema`, `generator`, `artifacts`, `fragments`,
  `counts`/`meta_counts`, `coverage`/`meta_coverage`, `tokens`/`meta_tokens`,
  `format_version`, `min_reader`;
- `citations[]`: `key`, `artifact`, `kind`, `path`, `lines`, `sha`, `verified`,
  `tokens`, опционально `index_tokens`, `truncated`;
- `tokens`: `returned`, `budget`, `unit` (`model_tokens_estimate` |
  `index_tokens`), `method` (`utf8_bytes_div_4`), `index{returned,unit}`;
- `warnings[]`: `{code, message}`;
- опционально: `limits`, `mode`, `intents`, `terms_used`, `terms_oov`, `gaps`,
  `items`, `complete`, `artifact`, `hint`, `authoring`, `validators`, `engine`,
  `checked`, `errors`, `ok`, `operation`, `drift`, `files`, `corpus_sha256`,
  `dry_run`, `path`, `sha256`, `diff`, `removed`, `changed`, `coverage`, `counts`, `cards`,
  `slice`, `graph`, `contracts`, `rebuild_hint`, `freshness_method`,
  `freshness_reason`, `status`, `reason`, `matches`, `contradictions`, `source`,
  `lines`, `verified`, `nodes`, `truncated`, `next_cursor`, `policy`.

Ошибка — `isError: true` и `structuredContent.error{code, hint}` плюс
опционально `path`, `line`, `message` (`manifest.json#errorSchema`).

## Read-only инструменты

### `specs_search` — поиск

| Аргумент | Тип | Примечание |
|---|---|---|
| `query` | string | сервер не требует непустого значения; без него нужен `key` или `filters` |
| `terms` | string[] | максимум 32, иначе `INVALID_PARAMS` |
| `mode` | enum `navigate`\|`answer`\|`id`\|`index` | по умолчанию `navigate` |
| `budget` | integer ≥ 1 | больше режимного → `BUDGET_TOO_LARGE` |
| `key` | string | `artifact#fragment`; приоритетнее `query` |
| `filters` | object | `type`, `domain`, `subdomain`, `capability`, `topic`, `status`, `kind` (все string) |

Маршрутизация в `router.rs::search`: `key` → фрагмент; `query`, совпавший с
ключом фрагмента, → фрагмент; `query` = существующий ID → `id`-маршрут;
`slices` → slice; `filters` непусты или `mode:index` → индекс; иначе —
терм-маршрут. Бюджеты по умолчанию: `navigate` 5, `answer` 8, `id` 3,
`index` 20 (`specs/_contract.yaml#eval_budgets`).

### `specs_fragment` — фрагмент по ключу

| Аргумент | Обязателен | Тип |
|---|---|---|
| `key` | да | string, полный `artifact#slug` |

Короткий slug здесь не принимается — `UNKNOWN_KEY` с формой ключа и до пяти
кандидатов в `hint`.

### `specs_artifact` — артефакт по ID

| Аргумент | Обязателен | Тип | Примечание |
|---|---|---|---|
| `id` | да | string | ID артефакта |
| `fragment` | нет | string | полный ключ или slug в контексте `id` |
| `range` | нет | integer[2] ≥ 1 | `[start, end]` |
| `full` | нет | boolean | страница 400 строк / 4000 токенов |
| `offset` | нет | integer ≥ 1 | только с `full` |

Взаимоисключающие режимы: `full` + `range`, `full` + `fragment`,
`range` + `fragment`, `offset` без `full` → `INVALID_PARAMS`. Ключ чужого
артефакта при заданном `id` → `INVALID_PARAMS`. `offset` вне файла →
`INVALID_PARAMS`.

### `specs_gaps` — TBD/KI/stale/unverified

| Аргумент | Тип | Примечание |
|---|---|---|
| `type` | enum `tbd`\|`ki`\|`stale`\|`unverified` | иное → `INVALID_PARAMS` |
| `affects` | string | точное совпадение ID |
| `status` | string | `open` и др. статусы реестра |
| `limit` | integer ≥ 1 | бюджет `gaps` = 10 |

### `specs_slice` — срез UC (≤12)

| Аргумент | Тип |
|---|---|
| `id` | string (приоритетнее `topic`) |
| `topic` | string |
| `limit` | integer ≥ 1 |

Нужен `id` или `topic`, иначе `INVALID_PARAMS`.

### `specs_graph` — связи и change set

| Аргумент | Тип | Примечание |
|---|---|---|
| `id` | да, string | стартовый ID |
| `types` | string[] | только без `nodes` |
| `direction` | enum `in`\|`out`\|`both` | только без `nodes` |
| `limit` | integer ≥ 1 | только без `nodes`; бюджет `impact` = 20 |
| `nodes` | boolean | `true` — change set |
| `depth` | integer 1–2 | только с `nodes` |
| `max_nodes` | integer ≥ 1 | только с `nodes`; > `impact_nodes` (50) → `BUDGET_TOO_LARGE` |
| `cursor` | string base64 | только с `nodes`; чужой `corpus_sha256` → `STALE_CURSOR` |

С `nodes=true` аргументы `types`/`direction`/`limit` → `INVALID_PARAMS`.
Без `nodes` аргументы `depth`/`max_nodes`/`cursor` → `INVALID_PARAMS`.

### `specs_contract` — операции контрактов (≤5)

| Аргумент | Тип |
|---|---|
| `operation` | string |
| `route` | string |
| `contract` | string |
| `query` | string |
| `limit` | integer ≥ 1 |

### `specs_meta` — состояние индекса

Аргументов нет. Отвечает без `isError`, чтобы причина была видна. Несёт
`limits` (режим → максимум), `freshness_method`, `freshness_reason`,
`rebuild_hint`.

### `specs_authoring` — контракт каталога

| Аргумент | Тип | Примечание |
|---|---|---|
| `type` | string | FR/NFR/US/UC/BR/ADR/TC/GATES/CONTRACT/DOMAIN/C4/THREAT или имя каталога |
| `dir` | string | приоритетнее `type` |
| `include` | enum[] `contract`\|`template`\|`readme`\|`fields`\|`enums` | пусто = всё |

Нужен `type` или `dir`, иначе `INVALID_PARAMS`. Каталог вне `specs/` или
отсутствующий → `INVALID_PATH`. Поля ответа: `authoring{dir, contract?,
template?, readme?, fields?, enums?}`.

### `specs_validate` — валидаторы

| Аргумент | Тип | Примечание |
|---|---|---|
| `paths` | string[] | пусто = весь корпус |
| `changed_only` | boolean | git-изменённые файлы |

Rust по умолчанию; `--python-validators` — legacy. Ответ: `engine`, `ok`,
`checked`, `validators[]`, `errors[]{path,message}`.

### `specs_reindex` — пересборка индекса

| Аргумент | Значение | Примечание |
|---|---|---|
| `check` | `true` (default) | `false` → `INVALID_PARAMS` |
| `write` | `false` (default) | `true` без `--allow-write` → `ALLOW_WRITE_REQUIRED` |

Ответ: `operation` (`check`|`write`), `engine`, `ok`, `changed`, `drift`,
`files`, `corpus_sha256`.

### `specs_verify_claim` — проверка утверждения

| Аргумент | Обязателен | Тип |
|---|---|---|
| `claim` | да | string, непустая |
| `source` | да | `artifact#fragment` или ID артефакта |
| `anchor` | нет | string |

Форма `path:lines` в `source` не принимается: сервер ищет фрагмент по `#` или
артефакт по ID, иначе `UNKNOWN_KEY`. `path:lines` в подсказке команды — это
адрес цитаты в ответе, а не допустимый `source`.

Ответ: `status` (`supported`|`missing`), `reason` (`tbd`, `number-mismatch`,
`no-evidence`, `anchor-not-found`, `null`), `matches[]`, `contradictions[]`,
`source`, `lines[]`, `verified`.

## Write-инструменты (`--allow-write`)

Все четыре принимают `dry_run` (по умолчанию `true`) и пишут под validator +
reindex с rollback. Ответ: `dry_run`, `path`, `sha256`, `diff`.

### `specs_upsert`

| Аргумент | Обязателен | Тип | Примечание |
|---|---|---|---|
| `id` | да | string | проверяется `id_pattern` каталога |
| `content` | да | string | полный текст; UTF-8 без BOM, LF |
| `type` | нет | string | каталог по типу |
| `dir` | нет | string | приоритетнее `type` |
| `replace` | нет | boolean | обязателен для существующего |
| `expected_sha256` | нет | string | сверяется с текущим файлом |
| `dry_run` | нет | boolean | default `true` |

`replace` не нужен при `type`/`dir` с новым ID. Для существующего артефакта
`replace` без `expected_sha256` не защищает от гонки — передавайте оба.
YAML: обязательные поля и `enums` контракта проверяются до записи; `id` в
`content` обязан совпасть с аргументом, иначе `INVALID_CONTENT`.

### `specs_link`

| Аргумент | Обязателен | Тип | Примечание |
|---|---|---|---|
| `from` | да | string | должен существовать |
| `to` | да | string | должен существовать |
| `type` | да | string | `derives`, `refines`, `constrained-by`, `decided-by`, `implemented-by`, `verified-by` |
| `status` | нет | string | default `proposed` (`proposed`\|`approved`\|`verified`\|`stale`) |
| `dry_run` | нет | boolean | default `true` |

Несуществующий конец → `UNKNOWN_KEY`. Дубль `(type, from, to)` → пустой `diff`.

### `specs_gap_register`

| Аргумент | Обязателен | Тип | Примечание |
|---|---|---|---|
| `id` | да | string | `TBD-[A-Za-z0-9-]+` или `KI-[0-9]{3}`, иначе `INVALID_ID` |
| `type` | да | enum `tbd`\|`ki`\|`stale`\|`unverified` | `ki` → `known-issues.md`, иначе `open-questions.md` |
| `affects` | нет | string[] | попадает в колонку реестра |
| `path` | нет | string | принимается, строку не меняет |
| `lines` | нет | integer[2] ≥ 1 | принимается, строку не меняет |
| `dry_run` | нет | boolean | default `true` |

Нет таблицы `| ID |` или разделителя → `INVALID_CONTENT`.

### `specs_status_transition`

| Аргумент | Обязателен | Тип |
|---|---|---|
| `id` | да | string, должен существовать |
| `status` | да | string из `specs/_contract.yaml#enums.status`, иначе контракта каталога, иначе lifecycle |
| `dry_run` | нет | boolean, default `true` |

`.yaml`/`.yml` и `.md` — точечная замена первой строки `status:`.
Прочие расширения → `INVALID_CONTENT`. Значение не из списка →
`INVALID_STATUS`.

### `specs_delete`

| Аргумент | Обязателен | Тип | Примечание |
|---|---|---|---|
| `id` | да | string | должен существовать в каталоге, иначе `UNKNOWN_KEY` (+ до 5 ближайших в `hint`) |
| `expected_sha256` | да | string | сырые байты файла; отсутствие или расхождение → `CONFLICT` |
| `cascade` | нет | boolean | default `true`: снять связи из `traceability.yaml`, `INDEX.yaml`, колонок «Затрагивает» |
| `dry_run` | нет | boolean | default `true`: полный путь, включая валидаторы и `reindex`, затем снапшот восстанавливается |

Коды: `PROTECTED_ARTIFACT` (`VISION`/`GLOSSARY`/`KI`/`TBD`), `INVALID_PATH`
(нет `path`, путь вне `specs/` или `specs/index/`), `HAS_DEPENDENTS` (связи при
`cascade:false`; ссылки в прозе после каскада — `hint` перечисляет до пяти
`path: message`).

Транзакция: снапшот удаляемого файла и всех файлов каскада → правки → удаление
файла → `validate_traceability` + `validate_references` +
`validate_contracts` (полный корпус) → `session.reindex()`. Любой FAIL или сбой
переиндексации восстанавливает всё. Ответ: `path` (удалённый файл), `sha256`
(его прежний sha), `removed[]` (файлы каскада), `diff`, `dry_run`.

`annotations`: `destructiveHint:true`, `idempotentHint:false` — повторный вызов
даёт `UNKNOWN_KEY`, а не пустой `diff`.

## Соответствие «команда → тулы»

| Команда | Порядок вызовов |
|---|---|
| `add` | `specs_meta` → `specs_search{mode:id}` → `specs_authoring` → `specs_upsert{dry_run:true}` → (подтверждение) → `specs_upsert{dry_run:false}` → `specs_link` → `specs_meta` |
| `update` | `specs_artifact{id}` → `specs_upsert{replace:true, expected_sha256, dry_run:true}` → запись → `specs_meta`; только статус → `specs_status_transition` |
| `delete` | `specs_artifact{id}` (взять `artifact.file_sha`) → `specs_delete{expected_sha256, cascade:true, dry_run:true}` → подтверждение → `specs_delete{dry_run:false}` → `specs_meta` |
| `delete --soft` | `specs_status_transition{status:"deleted"}` → `specs_meta`; `.puml`/`.dsl` → `INVALID_CONTENT` |
| `lint` | `specs_validate` → (фиксы `specs_status_transition`/`specs_link`/`specs_gap_register`) → `specs_reindex{check:true, write:true}` → `specs_meta` → `specs_gaps`; остаточные `HAS_DEPENDENTS` — в отчёт человеку |
| `find` | `specs_search` (+`specs_meta` при `stale`) |
| `show` | `specs_artifact`; `UC-*` → `specs_slice`; контрактная операция → `specs_contract`; `#fragment` → `specs_fragment` |
| `impact` | `specs_graph{nodes:true, depth:2}` → `specs_gaps{affects:id}` |
| `gaps` | `specs_gaps`; `--register` → `specs_gap_register` |
| `link` | `specs_link` |
| `status` | `specs_status_transition` |
| `reindex` | `specs_reindex{check:true}`; `--write` → `specs_reindex{check:true, write:true}` → `specs_meta` |
| `verify` | `specs_verify_claim` |
