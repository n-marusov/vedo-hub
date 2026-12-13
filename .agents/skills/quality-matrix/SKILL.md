---
name: quality-matrix
description: Аудит артефактов требований IT-систем на полноту и измеримость по матрице программирования качества 5×4. Выявляет лакуны (незакрытые ячейки), метрологически несостоятельные формулировки и нарушения иерархии факторов, затем формирует перечень открытых вопросов стейкхолдерам. Use when auditing requirements, specs, PRD/SRS, asking "проверь требования", "полнота требований", "качество требований", "матрица качества".
argument-hint: "[artifact path | directory] [more artifacts ...]"
allowed-tools: Read Glob Grep WebSearch
disable-model-invocation: true
metadata:
  author: Nikolay Marusov
  version: "2.2"
  category: quality
---

# Многофакторный аудит качества и полноты требований IT-систем (матрица программирования качества)

## Shared project skill-context

Before mode routing or work, read existing files relative to the current project root in this order (reuse them if already loaded):

1. `.ai-factory/skill-context/global-skill-context.md` — all bundled skills.
2. `.ai-factory/skill-context/quality-matrix/SKILL.md` — this skill.

Missing files are skipped; an existing unreadable file stops dependent work with its path.
Precedence: individual > build (when applicable) > global > skill defaults; retain non-conflicting instructions and check all outputs against the effective rules.
These layers customize workflow; they do not replace the project's rules/architecture hierarchy or relax explicit requirements, ownership, scope, safety/privacy, validation, or approval boundaries. Report conflicts with those boundaries instead of overriding them.
`global` is a project-local layer, not home-directory configuration. Custom/extension skills do not automatically use it.

## Runtime-aware questions

Apply this contract whenever the workflow asks the user to decide:

- `AskUserQuestion` and `Questions` below describe the intended interaction, not a required tool name. Use only a question tool actually exposed and permitted in the current session/mode, with its advertised schema. Do not guess aliases, probe unavailable tools, or assume `questionnaire` exists. A frontmatter entry alone does not make a tool available.
- Ask one focused question at a time with clearly labelled options. Batch independent questions only if the actual tool schema supports it; respect its field names, limits, and selection semantics. For open-ended input, use native free-text support or plain text if the schema cannot represent the question. Use the resolved UI language.
- If no usable question tool exists (or it reports unavailable in this mode), ask the same question in plain text with numbered options and allow a free-text answer. Pause work that depends on that answer; independent read-only investigation may continue. Missing UI does not make the session autonomous.
- An empty/cancelled response, a preselected option, or elapsed time is not an answer or approval. Reuse an answer already given in the session instead of asking again.
- In a subagent/background run or explicit non-interactive mode (including `HANDOFF_MODE=1`), do not prompt the user directly. Use declared defaults only for optional preferences within the authorized scope and report assumptions. If a required decision, approval, or material scope/behavior choice remains unresolved, stop dependent work and return the missing decision and options to the parent/caller using its existing blocked/failure contract. Never invent consent or select a new scope to avoid blocking.

## Назначение

**Первичная цель:** обнаружить все структурные пробелы (лакуны) в покрытии матрицы программирования качества требованиями.
**Вторичная цель:** выявить и пометить все метрологически несостоятельные требования (пустые, неизмеримые формулировки).

**Базовая аксиома:** качество — объективная мера соответствия характеристик IT-системы задачам пользователя на всех этапах жизненного цикла (ЖЦ). Любая ячейка матрицы, не закрытая хотя бы одним измеримым требованием, порождает «свободный параметр» и неконтролируемый риск.

Скилл только анализирует артефакты и формирует отчёт. Он не переписывает требования, не додумывает значения за стейкхолдеров и не изменяет проверяемые файлы.

## Быстрый старт

```text
/quality-matrix specs/vision.md specs/nonfun-req/   # аудит указанных артефактов
/quality-matrix                                     # найти артефакты требований в проекте
```

## Входные артефакты

`$ARGUMENTS` — один или несколько путей к файлам или каталогам с требованиями.

Если аргументы не указаны, найди кандидатов в таком порядке и покажи пользователю список перед анализом:

1. `.ai-factory/DESCRIPTION.md`, `.ai-factory/ARCHITECTURE.md`
2. `specs/**/*.md`, `specs/**/*.yaml`, `specs/manifest.json`
3. `docs/**/*.md`, `README.md`
4. артефакты контрактов: OpenAPI, AsyncAPI, JSON Schema, Gherkin, DMN, C4

Анализируй переданный набор как единый корпус требований. Для каждого требования сохраняй источник: файл, раздел и цитату или точный пересказ. Если артефакты противоречат друг другу, зафиксируй противоречие в отчёте; не выбирай «правильную» версию молча.

## Шаг 0: Конфигурация и контекст

**Сначала** прочитай `.ai-factory/config.yaml`, если он существует, и разреши:

- `language.ui` — язык вопросов и пояснений пользователю.
- `language.artifacts` — язык сохраняемого отчёта; при отсутствии используй `language.ui`.
- `language.technical_terms` — `keep` / `translate` / `mixed`; при отсутствии — `keep`.

Если `config.yaml` отсутствует: для общения используй язык запроса пользователя, для отчёта — язык анализируемых артефактов. Идентификаторы ячеек (`2.2`), статусы (`🔴 🟠 🟡 🟢 ⬆️`), имена файлов, пути, команды и технические идентификаторы не переводятся.

Затем прочитай `.ai-factory/skill-context/quality-matrix/SKILL.md`, если он существует, и примени его правила как project-level overrides.

## Selective reference loading

Читай reference целиком только когда применимо его условие, непосредственно перед зависимым шагом. Не загружай все references заранее. Если выбранный reference отсутствует или нечитаем — останови зависимый шаг и сообщи путь.

| Reference | Когда читать | Что задаёт |
|---|---|---|
| `references/MATRIX.md` | Перед шагом 2 | Определения 5 строк, 4 колонок, ID ячеек, правило закрытия и иерархии |
| `references/CHECK-QUESTIONS.md` | Перед шагом 2 | 20 проверочных вопросов и правило обратного вывода |
| `references/METROLOGY.md` | Перед шагами 1 и 3 | Метки измеримости, три условия состоятельности, допустимые классы |
| `references/ANALYSIS.md` | Перед шагом 4 | Картирование, поиск лакун, нарушений иерархии, перекоса 3.2, типологии пользователей |
| `references/BENCHMARK.md` | Перед шагом 5 | Процедура веб-поиска опыта других проектов и формат фиксации |
| `references/REPORT.md` | Перед шагом 6 | Статусы ячеек, форматы матрицы, сводки дефектов, детализации и вердикта |
| `references/OPEN-QUESTIONS.md` | Перед шагом 7 | Правила, шаблон и блоки открытых вопросов |

## Workflow

### Шаг 1: Идентификация и подготовка требований

Прочитай все артефакты полностью. Извлеки каждую формулировку, претендующую на роль требования, и присвой ей метку:

- **Измеримое** — допускает метрологическую проверку по шагу 3.
- **Неизмеримое (метрологически несостоятельное)** — нарушает критерии шага 3; фиксируется, но не закрывает ячейку.

Читай `references/METROLOGY.md`. Веди запись требований с ID, источником и причиной метки.

### Шаг 2: Картирование на матрицу

Классифицируй каждое **измеримое** требование ровно в одну ячейку `<Строка>.<Колонка>` (например, `2.2` — эргономика на этапе эксплуатации). Используй определения строк и колонок и проверочные вопросы.

Читай `references/MATRIX.md` и `references/CHECK-QUESTIONS.md`.

- Требование, которое не удаётся отнести ни к одной ячейке, — кандидат в метрологически несостоятельные (🟠) либо в расширение уже закрытой ячейки; реши по `references/METROLOGY.md`.
- Ячейка закрыта только при наличии минимум одного измеримого требования.

### Шаг 3: Верификация метрологической состоятельности

Для каждого требования проверь три условия: однозначность, измеримость, принадлежность к допустимому классу. Требование, не прошедшее хотя бы одно условие, переводится в статус «метрологически несостоятельное» и не участвует в закрытии ячеек.

Читай `references/METROLOGY.md`; фиксируй, какое именно условие нарушено.

### Шаг 4: Поиск критических дефектов

Последовательно проверь:

1. **Лакуны** — каждая ячейка без измеримых требований объявляется лакуной (свободным параметром).
2. **Иерархию строк** — закрытая ячейка строк 3–5 при пустой или несостоятельной соответствующей ячейке строк 1–2 для того же этапа ЖЦ помечается `⬆️` (нарушение иерархии).
3. **Ловушку 3.2** — концентрация всех измеримых требований в колонке «Эксплуатация / Потребности» и строке «Функции» фиксируется как критический перекос.
4. **Типологию пользователей** — отсутствие дифференциации ролей, прав, подготовки, языковых групп, доступности и культурных особенностей фиксируется как лакуна в строке 2 и/или строке 1.

Читай `references/ANALYSIS.md`.

### Шаг 5: Выявление неучтённых требований из опыта других проектов

Для каждой из 20 ячеек, независимо от её статуса, выполни веб-поиск реальных инцидентов, отказов и извлечённых уроков. По каждому релевантному источнику сформулируй одно конкретное требование, которое могло бы предотвратить проблему; укажи источник, класс и измеримый критерий, если он возможен.

Требования, отсутствие которых уже приводило к авариям, инцидентам безопасности или остановке эксплуатации в аналогичных системах, помечай как **КРИТИЧЕСКИ УПУЩЕННЫЕ**.

Читай `references/BENCHMARK.md`. Если веб-поиск недоступен или не дал релевантных источников, зафиксируй ограничение и не присваивай ячейке статус 🟢.

### Шаг 6: Формирование вердикта

Сформируй матрицу 5×4 с итоговыми статусами, сводку дефектов, детализацию каждой не-🟢 ячейки и итоговый вердикт. Статус каждой ячейки должен опираться на конкретные требования артефакта и результаты шага 5.

Читай `references/REPORT.md`.

### Шаг 7: Формирование открытых вопросов

Для каждой лакуны, несостоятельного требования и неучтённого аспекта сформулируй отдельный открытый вопрос стейкхолдеру, предполагающий измеримый ответ. Разложи вопросы по трём блокам приоритета.

Читай `references/OPEN-QUESTIONS.md`.

## Hard rules

1. Ячейка закрыта только минимум одним измеримым требованием; наличие текста само по себе покрытием не является.
2. Не придумывай требования, значения и допуски за стейкхолдеров. Нет ответа в артефакте — это лакуна, а не повод для предположения.
3. Не переноси требование в смежную ячейку только ради её закрытия.
4. Каждый статус должен иметь evidence: источник и цитату или точный пересказ. Нет evidence — статус 🔴.
5. Если в ячейке есть и измеримые, и неизмеримые требования, покрытие определяется измеримыми; неизмеримые перечисляются отдельно с причиной.
6. Шаг 5 обязателен для каждой ячейки. Без выполненного поиска максимальный статус — 🟡 с явно указанным ограничением.
7. Приоритет статусов при конфликте оценок: 🔴 хуже 🟠, 🟠 хуже 🟡, 🟡 хуже 🟢.
8. Не редактируй и не «улучшай» проверяемые артефакты; результат аудита — отчёт и вопросы.
9. Один открытый вопрос — одна лакуна или один неучтённый аспект; составные вопросы запрещены.
10. Отчёт должен быть воспроизводим: указывай пути артефактов, дату анализа и версию/хэш, если она доступна.

## Machine-readable gate result

После человекочитаемого отчёта добавь один финальный fenced-блок `aif-gate-result`:

- `pass` — все 20 ячеек 🟢, нарушений иерархии нет.
- `warn` — есть 🟡, но нет 🔴/🟠 в колонках 2–3 и нет `⬆️`.
- `fail` — есть хотя бы одна 🔴 или 🟠 в колонках 2–3, либо зафиксировано любое нарушение иерархии `⬆️`.

```aif-gate-result
{
  "schema_version": 1,
  "gate": "quality-matrix",
  "status": "warn",
  "blocking": false,
  "blockers": [],
  "affected_files": ["specs/vision.md"],
  "suggested_next": null
}
```

`blockers` содержит ID проблемных ячеек и краткие причины. Никогда не включай в JSON секреты, токены, персональные данные или приватные учётные данные.

## Artifact Ownership and Config Policy

- Primary ownership: отчёт аудита в диалоге.
- Write policy: скилл read-only. Он не создаёт и не изменяет файлы, включая проверяемые артефакты, `config.yaml`, правила проекта и навыки. Если пользователь просит сохранить отчёт, верни готовый Markdown и укажи, что для записи нужно отдельное разрешение на запись; не обходи ограничение `allowed-tools`.
- Config policy: config-aware, read-only. Читает `language.ui`, `language.artifacts`, `language.technical_terms`; никогда не пишет `config.yaml`.
