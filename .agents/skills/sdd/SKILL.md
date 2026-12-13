---
name: sdd
description: >-
  Control SDD artifacts in specs/ through the sdd-mcp server: create, update,
  hard-delete, soft-delete, lint, find, show, impact, gaps, link, status,
  reindex, verify.
  Use when adding or changing a requirement, business rule, user story, ADR,
  domain artifact, traceability link, TBD/KI, or when fixing spec/index drift.
argument-hint: "[add|update|delete|lint|find|show|impact|gaps|link|status|reindex|verify] <id|path|term> [--soft|--write]"
allowed-tools: Read Grep Glob Bash(git *) mcp__sdd_specs_*
disable-model-invocation: false
---

# sdd — контроллер артефактов `specs/`

Один вход ко всем мутациям и чтениям корпуса. Работает только инструментами
MCP-сервера `sdd-mcp`; состав инструментов, аргументы и коды ошибок взяты из
`crates/sdd-mcp/manifest.json` и `crates/sdd-mcp/src/server`. Ничего вне этого
интерфейса не изобретается: чего сервер не умеет, то названо отсутствующим, а
не имитируется.

В тексте инструменты пишутся коротко (`specs_upsert`). Полное имя зависит от
харнесса: `mcp__sdd_specs_specs_upsert` при сервере `sdd-specs`,
`mcp__sdd-specs__specs_upsert` в харнессах, где имя сервера не санитизируется
в подчёркивания (см. [references/TOOLS.md](references/TOOLS.md)).

## Маршрутизация

Первый токен `$ARGUMENTS` — подкоманда. Нормализация: `add`, `:add`, `sdd:add`
эквивалентны; так же для остальных одиннадцати. Всё после подкоманды — её
аргументы.

`/sdd add REQ-FR-…` ≡ `sdd:add REQ-FR-…` ≡ `:add REQ-FR-…`.

Неизвестная подкоманда → перечислить двенадцать допустимых и остановиться, не
подбирая «похожую». Пустой `$ARGUMENTS` → та же таблица подкоманд.

## Подкоманды

| Команда | Тулы | Ключевые аргументы | Гейт |
|---|---|---|---|
| `add <id>` | `specs_meta`, `specs_search{mode:id}`, `specs_authoring`, `specs_upsert`, `specs_link`, `specs_meta` | `type`, `dir`, `content`, `dry_run` | `--allow-write` |
| `update <id>` | `specs_artifact`, `specs_upsert`, `specs_status_transition` | `replace:true`, `expected_sha256`, `content` | `--allow-write` |
| `delete <id>` | `specs_artifact`, `specs_delete`, `specs_status_transition` | `expected_sha256`, `cascade`, `dry_run`; `--soft` → `status:"deleted"` | `--allow-write` |
| `lint [paths…]` | `specs_validate`, `specs_status_transition`, `specs_link`, `specs_gap_register`, `specs_reindex`, `specs_meta`, `specs_gaps` | `paths`, `changed_only`, `check`, `write` | фикс — `--allow-write` |
| `find <term\|id>` | `specs_search`, `specs_meta` | `mode` (navigate/answer/id/index), `filters{type,domain,subdomain,capability,topic,status,kind}`, `terms[]`, `budget` | read-only |
| `show <id>` | `specs_artifact`, `specs_fragment`, `specs_slice`, `specs_contract` | `full`, `range`, `fragment`, `offset`; `--uc` → slice; `--api` → contract | read-only |
| `impact <id>` | `specs_graph`, `specs_gaps` | `nodes:true`, `depth` 1–2, `direction` in/out/both, `types[]`, `max_nodes`, `cursor`; `gaps{affects:id}` | read-only |
| `gaps` | `specs_gaps`; `--register` → `specs_gap_register` | `type` tbd/ki/stale/unverified, `affects`, `limit`, `path`, `lines` | register — `--allow-write` |
| `link <from> <to>` | `specs_link` | `type` derives/refines/constrained-by/decided-by/implemented-by/verified-by, `status` | `--allow-write` |
| `status <id> <status>` | `specs_status_transition` | `status` из `enums.status` | `--allow-write` |
| `reindex` | `specs_reindex`, `specs_meta` | `check` (default), `write` | `write` — `--allow-write` |
| `verify "<claim>" <artifact#fragment\|ID>` | `specs_verify_claim` | `claim`, `source`, `anchor` | read-only |

Пошаговые сценарии — [references/WORKFLOWS.md](references/WORKFLOWS.md).
Схемы инструментов и соответствие «команда → тул» — [references/TOOLS.md](references/TOOLS.md).
Шаблоны, контракты каталогов и enums — [references/TEMPLATES.md](references/TEMPLATES.md).
Коды ошибок и точное следующее действие — [references/ERRORS.md](references/ERRORS.md).

`verify` принимает `source` только как `artifact#fragment` или ID артефакта:
`path:lines` сервер не разбирает (`UNKNOWN_KEY`), это адрес цитаты в ответе.

## `lint`: предохранитель

`lint` проверяет артефакты; дефекты `--root` в него не входят.

1. `specs_meta`. Если `index_state != fresh` — **одна** команда
   `sdd-mcp --root <candidate> --check-index` (кандидаты: `.`, затем каталог с
   `specs/`, в репозитории шаблона — `template`).
2. `BAD_ROOT` / `INVALID_PATH` / `inconsistent` на живом индексе — это дефект
   корня, а не артефакта. Отчёт + стоп: `crates/` не читать, сервер не править.
   Причина — одна строка `freshness_reason`, не поиск по исходникам.
3. Читать `references/WORKFLOWS.md` только секцию `## lint`; `TOOLS.md` для
   `lint` не нужен — аргументы уже в таблице выше.
4. Фиксы — только `specs_status_transition` / `specs_link` /
   `specs_gap_register`. Структура YAML/Gherkin/DBML/PlantUML — в отчёт.
5. Проверки один раз в конце: `specs_reindex {check:true, write:true}` →
   `specs_meta` → `specs_gaps`. Между фиксами проверки не запускать.

Бюджет: до первого фикса — не больше 5 вызовов. Правка файлов вне `specs/`
(docs, `crates/`, конфиги) — отдельная задача, не `lint`.

## Контракт безопасности записи

Перед первой записью проверить, объявлены ли write-тулы в текущей сессии. В
`.mcp.json` есть обе записи (`sdd-specs` и `sdd-specs-write` с `--allow-write`),
но сессия могла подключиться только к read-only `sdd-specs`: тогда
`specs_upsert`, `specs_link`, `specs_gap_register`, `specs_status_transition`,
`specs_delete` не видны (вызов → `UNKNOWN_TOOL`), а `specs_reindex {write:true}`
— `ALLOW_WRITE_REQUIRED`.

- Сообщить пользователю, что нужен сервер `sdd-specs-write` с `--allow-write`
  (конфигурация — в `docs/sdd-skill.adoc`), и не обходить это правкой файлов
  руками.
- `dry_run` по умолчанию `true` у всех write-тулов: первый вызов — всегда
  превью. Показать `diff`, `path`, `sha256`, дождаться подтверждения, только
  потом `dry_run:false`. У `specs_delete` к этому добавляется `removed[]` —
  список файлов каскада, которые тоже изменятся.
- `specs_delete` необратим: требовать прямое «да» на удаление файла, а не
  согласие на правку. Другие write-тулы перезаписывают и потому обратимы.
- `specs_upsert` — создание ИЛИ полная замена `content`. Существующий артефакт
  без `replace:true` → `CONFLICT`; замена требует `expected_sha256` от текущего
  файла.
- Write-тулы сами валидируют изменённый файл и переиндексируют с rollback
  (`write/mod.rs::apply_inner`). Поэтому `add`/`update` НЕ дублируют
  `specs_validate` → `specs_reindex`; после успешной записи достаточно
  `specs_meta` как подтверждения `index_state=fresh`. Отдельный
  `specs_validate` нужен только для `lint` и для `changed_only:true`.
- «Готово» только при: запись прошла без rollback, `specs_meta.index_state=fresh`,
  для `lint` — ещё `specs_reindex.ok=true`. Иначе сказать, что именно не
  закрыто.
- Все пути внутри `specs/`; `dir` — только существующий каталог `specs/`
  (исключение в коде: известные `contracts/rest|events|grpc`, `qa/security`).
- Никаких правок `specs/` через `Bash`/`Write` в обход сервера: удаление
  выполняет только `specs_delete`, разрыв связей — его каскад.
- `specs_delete` необратим для файла: перед записью показать `removed[]`,
  `diff` и потребовать прямое «да». Каскад включается по умолчанию
  (`cascade:true`), отключение (`false`) при наличии связей даёт
  `HAS_DEPENDENTS`.

## Гигиена временных файлов

- Скретч агента — только системный temp (`mktemp -d`, `$TMPDIR`) с удалением
  в той же операции. Каталог `.tmp` в рабочем дереве не создаётся.
- `sdd-mcp` сам удаляет `.tmp` после успешной записи артефакта и
  `specs_reindex {write:true}` — в корне проекта (`--root`) и, если корень
  лежит внутри рабочего каталога, в рабочем каталоге. `dry_run`, `find`,
  `show`, `lint` без записи и `reindex {check:true}` каталог не трогают.
- `.tmp` остался (процесс убит, харнесс упал) — удалить `rm -rf .tmp` до
  отчёта «готово», не оставлять на ручное удаление.

## Инварианты

1. `specs_reindex` — отчёт об операции: `operation`, `engine`, `ok`, `changed`,
   `drift{missing,drift,extra,manifest}`, `files`, `corpus_sha256`. `check:false`
   → `INVALID_PARAMS`. Дрейф возникает от правок **вне** MCP, а не от
   `add`/`update`.
2. `specs_status_transition` — точечная замена строки `status:`, комментарии
   сохраняются; `.yaml`/`.md` — ок, `.puml`/`.dsl` → `INVALID_CONTENT`.
   Допустимые значения берутся из `specs/_contract.yaml#enums.status` раньше,
   чем из контракта каталога, — поэтому статусы ADR (`ПРИНЯТО` и др.) тул
   отвергает `INVALID_STATUS`; для ADR статус меняется через `update`.
3. `specs_link` идемпотентен (дубль → пустой `diff`); unlink-тула НЕТ.
4. `specs_delete` — единственный тул, убирающий файл: `expected_sha256`
   обязателен (`CONFLICT` без него), типы `VISION`/`GLOSSARY`/`KI`/`TBD` →
   `PROTECTED_ARTIFACT`, артефакт без `path` или вне `specs/` →
   `INVALID_PATH`. Каскад снимает записи из `traceability.yaml`,
   `contracts/INDEX.yaml` и колонок «Затрагивает»; ссылки в прозе (`related`,
   `source.*`, Gherkin-теги, ADR) не правит и возвращает `HAS_DEPENDENTS` со
   списком `path: line`. Снапшот + rollback вокруг валидаторов и `reindex`;
   `dry_run:true` проходит весь путь и восстанавливает дерево. `removed[]` в
   ответе — снятые каскадом файлы.
5. `specs_gap_register`: `id` = `TBD-*` или `KI-NNN`; `ki` → `specs/known-issues.md`,
   остальные типы → `specs/open-questions.md`; повторная регистрация → no-op.
   `path` и `lines` принимаются схемой, но строку реестра не меняют — строка
   собирается из `affects`.
6. Резолв каталога: `specs/<dir>/_contract.yaml`, `file_pattern` → расширение,
   `id_pattern` → валидация ID. `dir_for_type`: FR→fun-req, NFR→nonfun-req,
   US→user-stories, UC→use-cases, BR→business-rules, ADR→adr, TC|GATES→qa,
   CONTRACT→contracts, DOMAIN→domain, C4→c4, THREAT→qa/security. Без `type`/`dir`
   каталог угадывается по префиксу ID; иначе `INVALID_PARAMS`.
7. Бюджеты — из `specs_meta.limits` и `specs/_contract.yaml#eval_budgets`.
   `BUDGET_TOO_LARGE` → сузить фильтр или сменить режим, не «расширять».
8. `complete:false` / `artifact.next_offset` — не «нет данных»: дочитать
   страницу.
9. `stale`/`missing`/`inconsistent` → чтение через `grep` с пометкой
   `index: stale`; писать в этом состоянии запрещено до
   `specs_reindex {write:true}`. Если причина — `INVALID_PATH`/`BAD_ROOT`,
   переиндексация не поможет: это дефект `--root` (см. «`lint`: предохранитель»).

## Покрытие инструментов

| № | Тул | Режим | Команда |
|---|---|---|---|
| 1 | `specs_search` | read | `find` |
| 2 | `specs_fragment` | read | `show` |
| 3 | `specs_artifact` | read | `show`, `update`, `delete` |
| 4 | `specs_gaps` | read | `gaps`, `impact`, `lint` |
| 5 | `specs_slice` | read | `show --uc` |
| 6 | `specs_graph` | read | `impact` |
| 7 | `specs_contract` | read | `show --api` |
| 8 | `specs_meta` | read | `add`, `update`, `lint`, `reindex`, `find` |
| 9 | `specs_authoring` | read | `add` |
| 10 | `specs_validate` | read | `lint` |
| 11 | `specs_reindex` | read (+write за флагом) | `reindex` |
| 12 | `specs_verify_claim` | read | `verify` |
| 13 | `specs_upsert` | write | `add`, `update` |
| 14 | `specs_link` | write | `link`, `lint` |
| 15 | `specs_gap_register` | write | `gaps --register` |
| 16 | `specs_status_transition` | write | `status`, `delete --soft`, `update` |
| 17 | `specs_delete` | write | `delete` |

17/17 покрыты.

## Границы: чего сервер не умеет

| Ожидание | Факт |
|---|---|
| Удалить артефакт | `specs_delete` убирает файл; `delete --soft` ставит `status: deleted`. Восстановления нет: удаление принимает только прямое «да». |
| Удалить `VISION`/`GLOSSARY`/`KI`/`TBD` | `PROTECTED_ARTIFACT`: это корневые документы и реестры, их правят, а не удаляют. |
| Разорвать одну связь | unlink-тула нет. Каскад `specs_delete` снимает связи только вместе с артефактом; правка `traceability.yaml` — вручную, с `specs_reindex`. |
| Удалить артефакт со ссылками в прозе | `HAS_DEPENDENTS` со списком `path: line`: каскад не правит `related`, `source.*`, Gherkin-теги, ADR и glossary. |
| Сменить статус в `.puml`/`.dsl`/`.ttl`/`.proto` | `INVALID_CONTENT`: `specs_status_transition` поддерживает только `.yaml`/`.md`. |
| Выключить проверку после записи | `check:false` → `INVALID_PARAMS`; `{check:true, write:true}` — единственная запись индекса. |
| Поиск по смыслу, рерайт, синтез | Нет. Лексика, структура и граф; `specs_verify_claim` — лексическая сверка. |
| Постраничный обход `specs_search`/`specs_gaps`/`specs_contract` | Пагинации нет: сужайте фильтр или `budget`/`limit`. Страницы есть у `specs_artifact(full)`, `specs_fragment` и change set (`cursor`). |
| Статус ADR из контракта каталога | `specs_status_transition` читает `specs/_contract.yaml` первым → `ПРИНЯТО` даёт `INVALID_STATUS`. |
| Массовая правка `specs/` скриптом | Обход сервера; допустим только после правок вне MCP — тогда `build_manifest.py` и `build_index.py`. |

## Runtime-aware questions

Apply this contract whenever the workflow asks the user to decide:

- `AskUserQuestion` and `Questions` below describe the intended interaction, not a required tool name. Use only a question tool actually exposed and permitted in the current session/mode, with its advertised schema. Do not guess aliases, probe unavailable tools, or assume `questionnaire` exists. A frontmatter entry alone does not make a tool available.
- Ask one focused question at a time with clearly labelled options. Batch independent questions only if the actual tool schema supports it; respect its field names, limits, and selection semantics. For open-ended input, use native free-text support or plain text if the schema cannot represent the question. Use the resolved UI language.
- If no usable question tool exists (or it reports unavailable in this mode), ask the same question in plain text with numbered options and allow a free-text answer. Pause work that depends on that answer; independent read-only investigation may continue. Missing UI does not make the session autonomous.
- An empty/cancelled response, a preselected option, or elapsed time is not an answer or approval. Reuse an answer already given in the session instead of asking again.
- In a subagent/background run or explicit non-interactive mode (including `HANDOFF_MODE=1`), do not prompt the user directly. Use declared defaults only for optional preferences within the authorized scope and report assumptions. If a required decision, approval, or material scope/behavior choice remains unresolved, stop dependent work and return the missing decision and options to the parent/caller using its existing blocked/failure contract. Never invent consent or select a new scope to avoid blocking.
