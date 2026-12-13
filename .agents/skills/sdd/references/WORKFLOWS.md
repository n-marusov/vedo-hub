# Сценарии: add, update, delete, lint, find, show, impact, gaps, link, status, reindex, verify

Каждый сценарий — последовательность вызовов `sdd-mcp`. Запись начинается с
`dry_run:true`; `dry_run:false` — только после подтверждения человеком.

## Предусловие: индекс свежий

`specs_meta` → `index_state`. Не `fresh`:

1. Сначала отличить дрейф от дефекта корня: `index_state=inconsistent` с
   `freshness_reason` про `BAD_ROOT`/`INVALID_PATH` переиндексацией не
   лечится — это неверный `--root` (в репозитории шаблона `--root template`).
2. `specs_reindex {check:true, write:true}` (нужен write-сервер).
3. Если `ALLOW_WRITE_REQUIRED` — назвать команду
   `npx sdd-mcp --root <корень со specs/> --reindex` (или `cargo run --quiet
   --target-dir target/mcp-server -p sdd-mcp -- --root <корень> --reindex`) и
   остановиться.
4. `stale` без права записи: читать `grep` с пометкой `index: stale`, писать
   нельзя.

## `add <id>`

1. `specs_meta` → `index_state=fresh`.
2. `specs_search {mode:"id", query:"<id>"}`. Артефакт найден → перейти к
   `update`; найден фрагмент — это тот же ID, не дублировать.
3. `specs_authoring {type:"<FR|NFR|US|UC|BR|ADR|TC|…>", include:["contract",
   "template","fields","enums"]}` — каталог, расширение файла, `id_pattern`,
   обязательные поля, допустимые значения.
4. Собрать `content` по шаблону. Плейсхолдеры `<…>` и `*` в записанном
   артефакте запрещены валидаторами: неизвестное становится `TBD` и
   регистрируется через `specs_gap_register`. ID в `content` = аргумент `id`.
   YAML-обязательные поля — все; значения — из `enums`.
5. `specs_upsert {id, type|dir, content, dry_run:true}` → показать `diff`,
   `path`, `sha256`. Пользователь подтвердил → `dry_run:false`. Внутри уже
   выполнены валидация файла и переиндексация с rollback.
6. Обязательные связи — `specs_link` (по одному на связь, `dry_run` сначала).
   Оба конца обязаны существовать, иначе `UNKNOWN_KEY`.
7. `specs_meta` → `index_state=fresh`. Для YAML — проверить, что
   `specs_validate {paths:["<path>"]}` чист, если валидатор каталога строже
   записи.

Новый каталог/тип, которого нет в `dir_for_type`, — `INVALID_PARAMS`; сначала
создаётся каталог с `README.md`, `_contract.yaml`, `_template.*` (вне этого
скилла), затем `add`.

## `update <id>`

1. `specs_artifact {id}` → текст, `artifact.file_sha`, `artifact.path`.
   Большой артефакт — дочитать по `artifact.next_offset`; не собирать `content`
   по неполной странице.
2. Пересобрать `content` целиком (upsert — полная замена, не патч). Только
   смена статуса → сразу `specs_status_transition` (шаг 4).
3. `specs_upsert {id, content, replace:true, expected_sha256:<file_sha>,
   dry_run:true}` → `diff` → подтверждение → `dry_run:false`.
4. `CONFLICT` → артефакт изменился после чтения: `specs_artifact {id}` заново,
   новый `file_sha`, повторить. Правку не терять и не перезаписывать вслепую.
5. `specs_meta` → `fresh`. Ссылки не менялись — `specs_link` не нужен.

## `delete <id>`

Два режима; по умолчанию — жёсткое удаление файла.

`--soft` (сохранить историю, файл остаётся):

1. `specs_status_transition {id, status:"deleted", dry_run:true}` → `diff` →
   запись. Тул сам валидирует изменённый файл и переиндексирует с rollback.
2. `.puml`/`.dsl` (UC, C4, domain) → `INVALID_CONTENT`: статус для формата не
   поддерживается; для них доступно только жёсткое удаление.

Жёсткое удаление (`specs_delete`):

1. `specs_artifact {id}` → получить `artifact.file_sha` и `path`. Заодно
   посмотреть масштаб: сколько ссылок ведёт на ID (`specs_graph
   {id, direction:"both"}`).
2. `specs_delete {id, expected_sha256:<file_sha>, cascade:true, dry_run:true}` —
   пройти весь путь без записи: `diff`, `removed[]`, коды проблем
   (`PROTECTED_ARTIFACT`, `INVALID_PATH`, `HAS_DEPENDENTS`).
3. Показать пользователю, что исчезнет: файл, `removed[]`, оставшиеся ссылки из
   `HAS_DEPENDENTS`. Потребовать прямое «да» — восстановления нет.
4. `specs_delete {…, dry_run:false}` → `specs_meta` → `index_state=fresh`.
5. `HAS_DEPENDENTS` после каскада — убрать `related`/`source.*`/Gherkin-теги/
   прозу ADR и glossary вручную (`update`), затем повторить удаление. Каскад их
   не трогает намеренно: текстовая правка теряет смысл и комментарии.
6. `CONFLICT` — файл изменился после чтения: `specs_artifact {id}` заново, новый
   `file_sha`, повторить.
7. `cascade:false` — только когда связи снимаются отдельно (`specs_link` не
   умеет unlink; правка `traceability.yaml` вручную). При наличии связей такой
   вызов даёт `HAS_DEPENDENTS` до записи.

Никогда не удалять файлы и связи без прямого подтверждения.

## `lint [paths…]`

`lint` — семантика артефактов; `reindex` — только дрейф индекса/манифеста.
Не смешивать. Правка генератора/сервера — не `lint`.

0. `specs_meta`. Если `index_state != fresh` — **одна** команда
   `sdd-mcp --root <candidate> --check-index`. `BAD_ROOT`/`INVALID_PATH`/
   `inconsistent` при живом индексе — дефект корня: отчёт и стоп (подробнее —
   [`SKILL.md`](../SKILL.md#lint-предохранитель)). Исходники сервера не читать.
1. `specs_validate {paths:[…]}` или `specs_validate {changed_only:true}`; без
   аргументов — весь корпус. **Не** перечитывать `references/TOOLS.md`: набор
   аргументов уже в таблице подкоманд.
2. Классифицировать `errors[]`:
   - статус/значение статуса → `specs_status_transition`;
   - висячая связь или необъявленный ID в `traceability.yaml` → `specs_link`
     (добавить корректную связь; разорвать нельзя);
   - незакрытое место → `specs_gap_register`;
   - что тулом не исправить (структура YAML, Gherkin, JSON Schema, DMN, DBML,
     PlantUML) → в отчёт человеку, не «руками по памяти».
3. Каждый фикс — `dry_run:true` → подтверждение → запись.
4. Один финальный проход: `specs_reindex {check:true, write:true}` → `ok=true`
   → `specs_meta` (`fresh`) → `specs_gaps`. Между фиксами проверки не
   запускать; `fmt`/`clippy`/тесты — не часть `lint`.

`lint` без `--allow-write` — только чтение: отдать список находок и
предлагаемые вызовы, запись не выполнять. Бюджет до первого фикса — ≤5
вызовов.

## `find <term|id>`

1. `specs_meta` — если не `fresh`, предупредить и читать `grep`.
2. Выбрать режим:
   - `navigate` — «где лежит» (≤5 фрагментов, один на артефакт);
   - `answer` — «объясни и свяжи» (≤8, до двух на артефакт, интенты `goal` и
     `definition`);
   - `id` — точный ID (`budget` 3);
   - `index` — фильтры каталога (`budget` 20, без пагинации).
3. `specs_search {query, mode, filters, terms, budget}`. Точечная навигация —
   `specs_search {key:"artifact#fragment"}`.
4. Ответ заканчивается блоком `Источники: artifact#fragment (path:start-end);
   Корпус: <corpus_sha256>`. `preview` не цитируется.
5. `no_match` / `terms_oov` — «в спецификациях не определено», проверить
   артефакты `grep`-ом; не додумывать и не цитировать индекс как
   доказательство отсутствия.

## `show <id>`

Префикс ID решает ветку:

| Вход | Тул |
|---|---|
| `UC-*` или `--uc` | `specs_slice {id}` |
| `--api` / операция или route контракта | `specs_contract {operation, route, contract, query}` |
| `artifact#fragment` | `specs_fragment {key}` |
| иначе | `specs_artifact {id}` |

Большие артефакты: `specs_artifact {id, full:true, offset:<next_offset>}` до
`artifact.next_offset=null`. `artifact.partial=true` — показаны не все
фрагменты; уточнить `fragment=<key>`. `artifact.file_verified=false` —
перечитать, файл изменился после сборки индекса.

## `impact <id>`

1. `specs_graph {id, nodes:true, depth:2}` — change set по `impact_policy`.
2. `next_cursor` не пуст → следующая страница тем же `cursor`.
   `STALE_CURSOR` → начать заново без курсора.
3. `specs_gaps {affects:"<id>"}` — пробелы, привязанные к ID.
4. Классифицировать `nodes[]` по `severity`: `must` — обновить обязательно,
   `review` — просмотреть; `distance=0` — сам артефакт.
5. Ответ: список узлов `id`, `type`, `path`, `via{edge,from,to}`, что меняется
   и что не трогать. Код вне `specs/` не покрыт — сказать это.

## `gaps`

1. `specs_gaps` без аргументов — все открытые пробелы (бюджет 10).
2. Фильтры: `type` (`tbd`|`ki`|`stale`|`unverified`), `affects`, `status`,
   `limit`.
3. `--register`: `specs_gap_register {id, type, affects, dry_run:true}` →
   `diff` → запись. `id` = `TBD-*` или `KI-NNN`; `ki` идёт в
   `specs/known-issues.md`, остальные — в `specs/open-questions.md`. Повторная
   регистрация — no-op с пустым `diff`.
4. Перед «готово» — всегда `specs_gaps`: открытый `tbd`/`ki` означает, что
   артефакт не готов.

## `link <from> <to>`

1. `type` из `RELATION_TYPES`: `derives`, `refines`, `constrained-by`,
   `decided-by`, `implemented-by`, `verified-by`. Иной тип проходит
   `specs_link`, но `validate_traceability` его отвергнет — не использовать.
2. `status` — `proposed` (default), `approved`, `verified`, `stale`.
3. `specs_link {from, to, type, status, dry_run:true}` → `diff` → запись.
4. Оба конца обязаны существовать в корпусе, иначе `UNKNOWN_KEY` — сначала
   `specs_search`, не выдумывать ID.
5. Дубль → пустой `diff`, ничего не записано.
6. Разорвать связь нельзя: правка `specs/traceability.yaml` вручную — только
   по явному запросу, затем `specs_reindex {write:true}`.

## `status <id> <status>`

1. Допустимые значения: `specs/_contract.yaml#enums.status` (`proposed`,
   `approved`, `implemented`, `verified`, `deleted`); иначе — контракт
   каталога; иначе — тот же lifecycle.
2. `specs_status_transition {id, status, dry_run:true}` → `diff` → запись.
3. `INVALID_STATUS` → показать допустимый список. Для ADR (`ЧЕРНОВИК`,
   `ПРЕДЛОЖЕНО`, `ПРИНЯТО`, `УСТАРЕЛО`, `ЗАМЕНЕНО`) тул вернёт
   `INVALID_STATUS`, потому что корневой контракт читается первым — менять
   статус через `update` с `content`.
4. `.puml`/`.dsl`/`.ttl`/`.proto` → `INVALID_CONTENT`, статус не меняется.
5. `specs_meta` → `fresh`.

## `reindex`

1. `specs_reindex {check:true}` по умолчанию — read-only отчёт: `ok`,
   `changed`, `drift{missing,drift,extra,manifest}`, `files`, `corpus_sha256`.
   Доступен без `--allow-write`.
2. `drift` непуст → отчёт о расхождении с диском. Источник дрейфа — правки
   **вне** MCP; `add`/`update` переиндексируют сами.
3. `--write`: `specs_reindex {check:true, write:true}` (нужен `--allow-write`) →
   `ok=true` и пустой `drift`.
4. `check:false` запрещён: `INVALID_PARAMS`.
5. `specs_meta` → `index_state=fresh`.

## `verify "<claim>" <source>`

1. `specs_verify_claim {claim, source, anchor?}`. `source` — `artifact#fragment`
   или ID; `anchor` — ожидаемые слова.
2. `status=supported` — можно цитировать; `missing` — смотреть `reason`:
   `tbd` (источник — TBD), `number-mismatch` (число не совпало),
   `no-evidence` (термов claim в источнике нет), `anchor-not-found`.
3. `contradictions[]` непуст → перепроверить вручную: лексическая проверка
   ловит отрицания, но не смысл.
4. Это обязательный барьер перед цитированием числа или факта в ответе по
   спекам. `supported` не делает утверждение истинным — только подтверждает,
   что источник его содержит.
