# Коды ошибок `sdd-mcp` и следующее действие

Ошибка тула: `isError: true`, `structuredContent.error{code, hint}` плюс
опционально `path`, `line`, `message`. `specs_meta` ошибок не выставляет —
причину читать из `index_state`/`freshness_reason`/`warnings`.

## Запись и артефакты

| Код | Причина | Одно следующее действие |
|---|---|---|
| `CONFLICT` | `specs_upsert`: артефакт существует без `replace:true`, файл существует без `replace`, или `expected_sha256` не совпал; `specs_delete`: `expected_sha256` не передан или не совпал | `specs_artifact {id}` заново → новый `file_sha` → повторить с `replace:true` (upsert) или `expected_sha256` (delete) |
| `PROTECTED_ARTIFACT` | `specs_delete` вызван для `VISION`/`GLOSSARY`/`KI`/`TBD` — корневые документы и реестры | Править через `update`, а не удалять; удалять имеет смысл только авторские артефакты каталогов |
| `HAS_DEPENDENTS` | `specs_delete`: есть связи при `cascade:false`, либо после каскада остались ссылки в прозе (`related`, `source.*`, Gherkin-теги, ADR, glossary) | При `cascade:false` — повторить с `cascade:true`; при ссылках в прозе — убрать их через `update` по списку из `hint` и повторить |
| `ALLOW_WRITE_REQUIRED` | Сервер запущен без `--allow-write` (`specs_reindex {write:true}`); write-тулы при этом не объявлены | Подключить `sdd-specs-write` с `--allow-write` (`docs/sdd-skill.adoc`) и не писать файлы руками |
| `UNKNOWN_TOOL` | Write-тул вызван на read-only сервере (не декларирован) | То же: включить `--allow-write`; сверить имена по `tools/list` |
| `INVALID_ID` | `id_pattern` каталога не совпал (`specs_upsert`), либо gap-ID не `TBD-*`/`KI-NNN` | Взять `id_pattern` из `specs_authoring {include:["contract"]}` и исправить ID; gap-ID — по формату реестра |
| `INVALID_PARAMS` | Лишний/неизвестный аргумент, конфликт режимов (`full`+`range`, `nodes`+`types`), `check:false`, `depth` вне 1–2, `max_nodes=0`, нет `type`/`dir`/`id` | Свести аргументы к одному режиму из `references/TOOLS.md`; `check` только `true` |
| `INVALID_STATUS` | `status` не из `specs/_contract.yaml#enums.status` (в т.ч. статусы ADR) | Взять `enums.status` из `specs_authoring`; для ADR — `update` вместо `status` |
| `INVALID_CONTENT` | Нет обязательного поля, значение вне `enums`, `id` в `content` ≠ аргумент, BOM, нет строки `status:`, статус для `.puml`/`.dsl`, битый YAML, нет таблицы `\| ID \|` в реестре | Исправить `content` по контракту каталога; для `.puml`/`.dsl` статус через `update`; BOM убрать |
| `INVALID_PATH` | Каталог вне `specs/` или отсутствует (кроме известных `contracts/rest\|events\|grpc`, `qa/security`), путь выходит за `--root`, у артефакта нет `path` (`specs_delete` для записи реестра без файла) | Передать `dir` существующего каталога; проверить путь внутри корня; запись реестра без файла удаляется вручную |
| `VALIDATION_FAILED` | Валидатор отверг изменённый файл до commit (запись откатана) | Прочитать `hint`/`message`: какой валидатор и строка; исправить `content` и повторить `dry_run` |
| `WRITE_FAILED` | Не удалось записать/восстановить файл, битый `traceability.yaml`, нет реестра | Проверить права и существование файла; не обходить сервер |
| `BAD_CONTRACT` | Битый `_contract.yaml` (`id_pattern` не компилируется), `traceability.yaml` не mapping, битый `INDEX.yaml` | Исправить контракт/реестр; `id_pattern` — валидная regex |

## Корпус и индекс

| Код | Причина | Одно следующее действие |
|---|---|---|
| `INDEX_MISSING` | Нет `specs/index/` | `specs_reindex {check:true, write:true}` или `npx sdd-mcp --root . --reindex` |
| `INCONSISTENT_INDEX` | Индекс не соответствует схеме (`scripts/ci/schemas/index.schema.json`); `specs_meta` → `index_state=inconsistent` | Пересобрать: `specs_reindex {write:true}` или `python scripts/ci/build_index.py`; не читать индекс как истину |
| `STALE_INDEX` | Не удалось удалить устаревший файл индекса при пересборке | Повторить `specs_reindex {write:true}`; проверить права на `specs/index/` |
| `MANIFEST_MISSING` | Нет `specs/manifest.json` | `specs_reindex {write:true}` или `python scripts/ci/build_manifest.py` |
| `INCOMPATIBLE_SCHEMA` | Индекс собран несовместимой версией генератора | Пересобрать индекс текущим сервером; `index_state=inconsistent` |
| `INCOMPATIBLE_CONFIG` | Контракт/конфиг несовместим с сервером | Прочитать `hint`; привести `specs/_contract.yaml` к схеме контракта |
| `CONTRACT_INVALID` | `specs/_contract.yaml` не проходит схему | Исправить контракт; затронуты бюджеты и `impact_policy` |
| `BAD_ROOT` | `--root` не содержит `specs/` | В репозитории шаблона корпус — в `template/`: `--root template`. В проекте-потребителе — корень с `specs/`. Указывать, а не править сервер: внутри `lint` это отчёт и стоп |

## Поиск и чтение

| Код | Причина | Одно следующее действие |
|---|---|---|
| `UNKNOWN_KEY` | ID или ключ фрагмента не найден | Сначала `specs_search {mode:"id", query:"<id>"}`; при промахе взять кандидатов из `hint` (до пяти) — не выдумывать |
| `BUDGET_TOO_LARGE` | `budget`/`limit`/`max_nodes` больше режимного | Сузить: `specs_meta.limits` для списков, `specs/_contract.yaml#impact_nodes` (50) для change set; сменить режим `answer`→`navigate`; не расширять |
| `STALE_CURSOR` | `cursor` построен для другого `corpus_sha256` | Начать change set заново без `cursor` |
| `IO_ERROR` | Ошибка чтения файла корпуса | Проверить `path` и права; повторить |
| `INTERNAL_ERROR` | Внутренняя ошибка сервера | Повторить; при повторе — сообщить `hint` и включить `SDD_LOG=debug` |
| `GIT_UNAVAILABLE` | `specs_validate {changed_only:true}` без git | Передать `paths[]` явно |
| `TIMEOUT` | Legacy-валидатор (`--python-validators`) не уложился | Сузить `paths[]`; default-путь на Rust таймаута не даёт |

## Legacy Python (`--python-validators`)

`PYTHON_MISSING`, `PYTHON_SCRIPTS_MISSING`, `PYTHON_DEPS_MISSING` — только в
legacy-ветке. Действие: убрать `--python-validators` (default-путь Rust) либо
поставить Python и зависимости `scripts/ci/requirements.txt`. В default-пути
Python не нужен.

## Не ошибки, но не «нет данных»

| Сигнал | Значение | Действие |
|---|---|---|
| `complete:false` | Ответ усечён (счётный/токенный бюджет, страница, `artifact.partial`) | Дочитать: `artifact.next_offset`, `fragment=<key>` или сузить фильтр |
| `artifact.partial=true` | Показаны не все фрагменты артефакта | `full:true` или `fragment=<key>` |
| `verified:false` / `artifact.file_verified:false` | Файл изменился после сборки индекса | Перечитать фрагмент; при систематике — `reindex` |
| `no_match` | Совпадений в корпусе нет | Сказать «в спецификациях не определено», проверить `grep` |
| `terms_oov` | Часть терминов нет в словаре индекса | Не равно «нет в корпусе»: проверить исходные артефакты `grep`; словоформа могла не совпасть |
| `no_cards`, `no_gaps`, `no_contracts`, `no_slice`, `no_edges`, `no_fragments` | Пустой список конкретного маршрута | Проверить фильтры/ID; это не общий `no_match` |
| `index.stale`, `index.missing`, `index.inconsistent`, `index.dirty` | Предупреждения свежести | `stale`/`missing`/`inconsistent` → `reindex` до записи; `dirty` — незакоммиченные правки, не ошибка |
| `index.drift` | `specs_reindex`: диск разошёлся с генератором | `specs_reindex {write:true}`, если правки вне MCP закончены |

## Что не лечится инструментом

| Ситуация | Почему | Что делать |
|---|---|---|
| Нужно удалить файл | `specs_delete` необратим для файла | `specs_artifact` → `specs_delete {expected_sha256, cascade:true, dry_run:true}` → прямое «да» → запись; `--soft` оставляет файл со `status: deleted` |
| Нужно сохранить историю удаления | Удаление файла убирает артефакт из корпуса | `specs_status_transition {status:"deleted"}` вместо `specs_delete`; `.puml`/`.dsl` статус не поддерживают |
| Нужно разорвать одну связь | unlink-тула нет; каскад снимает связи только вместе с артефактом | Ручная правка `specs/traceability.yaml` по запросу → `specs_reindex {write:true}` |
| Ссылки на удаляемый ID в прозе | Каскад не правит `related`/`source.*`/теги/ADR/glossary | `HAS_DEPENDENTS` перечисляет `path: message`; убрать через `update` и повторить `specs_delete` |
| Статус ADR | Корневой `enums.status` читается первым | `update` с полным `content` |
| Статус `.puml`/`.dsl` | Формат без поля статуса | `update` артефакта или принять отсутствие статуса |
| Индекс `stale`, записи нет | Запись запрещена в негодном состоянии | `grep` с пометкой `index: stale`; записи — после `reindex {write:true}` |
