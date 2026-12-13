# prek: подключение к существующему репозиторию

> Source: https://prek.j178.dev/ ; https://prek.j178.dev/installation ; https://prek.j178.dev/quickstart ; https://prek.j178.dev/configuration ; https://prek.j178.dev/reference/cli ; https://prek.j178.dev/ci ; https://prek.j178.dev/migration ; https://prek.j178.dev/compatibility ; https://prek.j178.dev/diff ; https://prek.j178.dev/built-in-hooks ; https://prek.j178.dev/reference/language-support ; https://prek.j178.dev/reference/environment-variables ; https://github.com/j178/prek ; https://github.com/j178/prek-action ; https://pypi.org/project/prek/ ; https://github.com/home-assistant/core/pull/160427
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

`prek` — менеджер Git-хуков, переписанный на Rust как drop-in замена `pre-commit`. Распространяется одним бинарником без runtime-зависимостей: Python для запуска самого `prek` не нужен. Полностью совместим с существующими `.pre-commit-config.yaml`, репозиториями хуков и манифестами `.pre-commit-hooks.yaml`, поэтому типовой переход сводится к замене команд `pre-commit` на `prek` и однократной переустановке Git-шимов.

Ключевые отличия, важные при миграции:

- собственный формат `prek.toml` наряду с YAML;
- встроенные Rust-хуки (`repo: builtin`) и автоматический fast path для `pre-commit-hooks`;
- параллельное выполнение хуков и workspace-режим для монорепозиториев;
- управление Python-окружениями через `uv` с автоустановкой `uv` и нужной версии Python;
- команды, которых нет в `pre-commit`: `prek run --last-commit`, `prek list`, `prek cache`, `prek util`.

Актуальная версия на 2026-11-21 — `0.5.11` ([PyPI](https://pypi.org/project/prek/), [GitHub Releases](https://github.com/j178/prek/releases)).

## Основные концепции

**Drop-in совместимость.** Существующие YAML-конфиги, хуки и манифесты работают без изменений. Основные пользовательские команды сохранили имена: `install`, `run`, `uninstall`, `validate-config`, `try-repo`, `sample-config`. Часть служебных команд переехала: `install-hooks` → `prepare-hooks`, `autoupdate` → `update`, `gc`/`clean` → `cache gc`/`cache clean`, `migrate-config` → `util yaml-to-toml` ([Compatibility](https://prek.j178.dev/compatibility)).

**Модель конфигурации.** Один конфиг на проект. Поддерживаются `prek.toml`, `.pre-commit-config.yaml`, `.pre-commit-config.yml`. Модель одна и та же; отличается только синтаксис ([Configuration](https://prek.j178.dev/configuration)).

**Git-шимы.** `prek install` записывает в hooks-каталог небольшие шимы, которые вызывают `prek` при соответствующем Git-событии. Какие именно шимы ставить, определяют `--hook-type` или `default_install_hook_types`; по умолчанию — `pre-commit`. Поле `stages` у хука определяет, где хук *может* выполняться, но не устанавливает шим ([CLI: install](https://prek.j178.dev/reference/cli#prek-install)).

**Окружения хуков.** Для `language: python` prek создаёт venv и ставит зависимости через `uv`; `uv` и нужная версия Python при необходимости скачиваются автоматически. Это снимает необходимость в `setup-python` для самих хуков, но не отменяет установку зависимостей проекта для хуков с `language: system` ([Language support: python](https://prek.j178.dev/reference/language-support#python)).

**Workspace-режим.** В монорепозитории можно хранить отдельный конфиг в каждом проекте; prek находит вложенные проекты и запускает хуки с учётом их областей видимости ([Monorepos](https://prek.j178.dev/monorepos/)).

## 1. Способы установки

### Сводная таблица

| Способ | Команда | Область применения | Обновление |
|---|---|---|---|
| `uv tool` (рекомендуется для Python-разработки) | `uv tool install prek` | Глобальный изолированный CLI на машине разработчика | `uv tool upgrade prek` |
| `uvx` | `uvx prek --version` | Разовый запуск без установки, CI, эксперименты | Не требуется |
| `uv` как dev-зависимость | `uv add --dev prek` | Версия prek фиксируется в проекте; запуск `uv run prek` | `uv sync` / обновление lock-файла |
| `pip` | `pip install prek` | Активное venv, CI-образы, контейнеры | `pip install --upgrade prek` |
| `pipx` | `pipx install prek` | Глобальный изолированный CLI без uv | `pipx upgrade prek` |
| Standalone installer | `curl ... prek-installer.sh \| sh` | Машины без Python; минимальные окружения | `prek self update` |
| Homebrew | `brew install prek` | macOS/Linux | `brew upgrade prek` |
| npm / pnpm / bun | `npm add -D @j178/prek` | Node.js-репозитории | Пакетный менеджер |
| Nix / Conda / Scoop / Winget / MacPorts | См. [Installation](https://prek.j178.dev/installation) | Соответствующие экосистемы | Средствами пакетного менеджера |
| Cargo | `cargo install --locked prek` | Сборка из исходников, Rust 1.97+ | `cargo install` заново |
| Docker | `ghcr.io/j178/prek` | CI и контейнерные сборки | Смена тега образа |

Источник: [Installation](https://prek.j178.dev/installation), [README](https://github.com/j178/prek#installation).

### Что выбрать для типичного Python-репозитория

1. **Машина разработчика** — `uv tool install prek`. Инструмент доступен глобально, не засоряет venv проекта, обновляется отдельно.
2. **Версия, зафиксированная в репозитории** — `uv add --dev prek`. Тогда все разработчики и CI используют одну версию; запуск через `uv run prek`. Для Git-хуков потребуется `--hook-command` (см. раздел 3).
3. **CI без GitHub Action** — `uvx prek` (ничего не устанавливает постоянно) или `pip install prek` в подготовленном образе.
4. **Окружение без Python** — standalone installer. Для временных CI-окружений используйте `PREK_UNMANAGED_INSTALL`, чтобы не менять `PATH` и отключить `prek self update`.
5. **Монорепозиторий с несколькими языками** — тот же `uv tool install prek`: один бинарник обслуживает хуки на Python, Node.js, Go, Rust и других языках.

`pip`-пакет — это бинарный wheel: Rust-тулчейн для установки не нужен. Формально метаданные PyPI требуют Python `>=3.8`, но сам `prek` исполняется как отдельный бинарник ([PyPI](https://pypi.org/project/prek/)).

### Проверка установки

```bash
prek --version
```

Если prek добавлен как зависимость проекта:

```bash
uv run prek --version
# или
npm exec -- @j178/prek --version
```

### Обновление

- `uv tool upgrade prek` — для `uv tool`.
- `pip install --upgrade prek` — для pip.
- `pipx upgrade prek` — для pipx.
- `prek self update` — только для standalone-установки.

## 2. Конфигурация

### Поддерживаемые форматы

| Файл | Формат | Приоритет при наличии нескольких |
|---|---|---|
| `prek.toml` | TOML | 1 (выбирается первым) |
| `.pre-commit-config.yaml` | YAML | 2 |
| `.pre-commit-config.yml` | YAML | 3 |

Если в одном каталоге лежат несколько файлов, prek использует первый по порядку из таблицы. Держите один конфиг на проект, чтобы не получить неочевидное поведение ([Configuration: choose a config file](https://prek.j178.dev/configuration#choose-a-config-file)).

### Нужно ли менять существующий `.pre-commit-config.yaml`

**Нет.** Существующий YAML работает без изменений; это основной сценарий миграции. `prek` читает те же `repos`, `rev`, `hooks`, `args`, `files`, `types`, `stages`, `additional_dependencies` и т. д.

Менять конфиг нужно только в трёх случаях:

1. **Хотите нативный `prek.toml`** — конвертируйте через `prek util yaml-to-toml`.
2. **Хотите `repo: builtin`** — это расширение prek, которое не поймёт upstream `pre-commit`.
3. **Нужны prek-only возможности** — workspace-режим, `priority`, `groups`, `shell`, glob-списки в `files`/`exclude` и т. п.

Если тот же YAML должен работать и в upstream `pre-commit`, оставляйте YAML и избегайте prek-only ключей. Их перечень: `update`, `default_env`, `priorities`, `minimum_prek_version`, `orphan`, glob-формы `files`/`exclude`; на уровне репозитория — `repo: builtin`; на уровне хука — `env`, `shell`, `priority`, `minimum_prek_version`, `groups`, целочисленный `pass_filenames`, `language_version` в виде объекта, glob-формы `files`/`exclude` ([Compatibility: prek-only extensions](https://prek.j178.dev/compatibility#prek-only-configuration-extensions)).

### Рекомендуемый конфиг для Python-проекта

Консервативный вариант: остаёмся на YAML, чтобы конфиг оставался переносимым.

```yaml
default_install_hook_types: [pre-commit, pre-push]

repos:
  - repo: https://github.com/astral-sh/ruff-pre-commit
    rev: v0.16.0
    hooks:
      - id: ruff-check
        args: [--fix]
      - id: ruff-format

  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: v6.0.0
    hooks:
      - id: trailing-whitespace
      - id: end-of-file-fixer
      - id: check-yaml
      - id: check-merge-conflict
```

`rev` и набор хуков подставьте свои; значения выше взяты из документации prek как рабочий пример. Шим `pre-push` нужен только тогда, когда хотя бы один хук объявляет `stages: [pre-push]`; сам по себе `default_install_hook_types` не добавляет проверок на push.

Эквивалент в `prek.toml`:

```toml
default_install_hook_types = ["pre-commit", "pre-push"]

[[repos]]
repo = "https://github.com/astral-sh/ruff-pre-commit"
rev = "v0.16.0"
hooks = [
  { id = "ruff-check", args = ["--fix"] },
  { id = "ruff-format" },
]

[[repos]]
repo = "https://github.com/pre-commit/pre-commit-hooks"
rev = "v6.0.0"
hooks = [
  { id = "trailing-whitespace" },
  { id = "end-of-file-fixer" },
  { id = "check-yaml" },
  { id = "check-merge-conflict" },
]
```

В TOML для больших записей хуков используйте массивы таблиц `[[repos.hooks]]`; inline-таблицы тоже допустимы. В YAML экранируйте обратные слэши в регулярных выражениях (`files: '\.py$'`), якоря и merge keys поддерживаются ([Configuration: TOML and YAML syntax](https://prek.j178.dev/configuration#toml-and-yaml-syntax)).

### Вариант с `repo: builtin`

Если конфиг не должен работать в upstream `pre-commit`, встроенные Rust-хуки можно подключить напрямую:

```yaml
repos:
  - repo: builtin
    hooks:
      - id: trailing-whitespace
      - id: end-of-file-fixer
      - id: check-yaml
      - id: check-merge-conflict
```

Плюсы: не нужно клонировать репозиторий и готовить окружение, работает офлайн. Минус: YAML становится несовместимым с upstream `pre-commit`. Список доступных встроенных хуков:

```bash
prek util list-builtins
prek util list-builtins -v
```

([Built-in Hooks](https://prek.j178.dev/built-in-hooks))

### Автоматический fast path

Для поддерживаемых хуков из `https://github.com/pre-commit/pre-commit-hooks` prek автоматически выполняет Rust-реализацию, даже если в конфиге указан обычный remote-репозиторий. Менять конфиг не нужно. Отключить fast path можно так:

```bash
PREK_NO_FAST_PATH=1 prek run
```

Либо принудительно использовать реализацию из репозитория для конкретного хука, указав `language: python`:

```yaml
- id: check-yaml
  language: python
```

Важно: при включённом fast path prek всё равно клонирует репозиторий и готовит окружение для fallback, но само выполнение идёт через Rust ([Built-in Hooks: automatic fast path](https://prek.j178.dev/built-in-hooks#use-the-automatic-fast-path)).

### Создание, конвертация и валидация

```bash
# Новый конфиг + установка шима (только для репозитория без конфига)
prek init

# Создать именно .pre-commit-config.yaml
prek init --format yaml

# Только конфиг, без установки шимов
prek init --no-install

# Конвертация YAML -> prek.toml
prek util yaml-to-toml

# Указать входной/выходной файл
prek util yaml-to-toml .pre-commit-config.yaml -o prek.toml

# Проверка конфига
prek validate-config prek.toml
prek validate-config .pre-commit-config.yaml
```

Ограничения:

- `prek util yaml-to-toml` **не сохраняет комментарии** YAML.
- Если рядом останется `.pre-commit-config.yaml`, `prek.toml` будет иметь приоритет; старый файл перестанет учитываться.
- `prek init` предназначен для репозитория без существующей конфигурации. Если конфиг уже есть, используйте `prek install`, иначе рискуете создать `prek.toml`, который перекроет YAML.

Для IDE-автодополнения prek публикует JSON Schema через [SchemaStore](https://www.schemastore.org/prek.json).

### Обнаружение конфига

prek ищет конфиг вверх от текущего каталога до корня Git-репозитория. Первый найденный конфиг задаёт корень workspace; вложенные проекты обнаруживаются ниже. Передача `--config` выбирает один конфиг и отключает workspace-режим ([Configuration: config location and scope](https://prek.j178.dev/configuration#config-location-and-scope)).

### Обновление версий хуков

```bash
prek update
prek update --check   # только проверить, не менять конфиг
```

`prek update` — замена `pre-commit autoupdate`. Поддерживаются `--dry-run`, `--cooldown-days`, фильтрация тегов и заморозка ревизий на SHA ([CLI: update](https://prek.j178.dev/reference/cli#prek-update)).

## 3. Установка Git-хуков

### Команды

| Задача | Команда |
|---|---|
| Установить шимы | `prek install` |
| Принудительно перезаписать существующие шимы | `prek install --force` (`-f`, `--overwrite`) |
| Установить конкретный тип шима | `prek install --hook-type pre-push` |
| Установить шимы и подготовить окружения | `prek install --prepare-hooks` |
| Удалить шимы prek | `prek uninstall` |
| Удалить все шимы, управляемые prek | `prek uninstall --all` |
| Запустить хуки для staged-файлов | `prek run` |
| Запустить для всех отслеживаемых файлов | `prek run --all-files` |
| Запустить для последнего коммита | `prek run --last-commit` |
| Запустить для диапазона | `prek run --from-ref origin/main --to-ref HEAD` |
| Показать, что будет запущено | `prek run --dry-run` |
| Список настроенных хуков | `prek list` |

Источник: [CLI Reference](https://prek.j178.dev/reference/cli), [Running Hooks](https://prek.j178.dev/running-hooks).

### `prek install`

- Устанавливает шимы в `.git/hooks/` (или в каталог, заданный repo-local/worktree-local `core.hooksPath`).
- Типы шимов берёт из `--hook-type` или `default_install_hook_types`; если не задано — только `pre-commit`.
- Автоматически заменяет шимы, сгенерированные `pre-commit`.
- Не устанавливает хуки, если `core.hooksPath` указывает за пределы репозитория; для такого случая есть `--force` и `--git-dir`.

```bash
prek install
prek install --hook-type pre-commit --hook-type pre-push
prek install --prepare-hooks
```

### `prek install -f` / `--force`

Форсирует установку и перезаписывает существующие Git-шимы. Дополнительно: если `core.hooksPath` настроен вне репозитория, устанавливает шимы в стандартный hooks-каталог репозитория. Важно: Git при этом продолжит использовать `core.hooksPath`, пока вы не измените настройку; `--force` не переключает Git на `.git/hooks`.

```bash
prek install --force
```

Когда нужен `-f`:

- завершили миграцию с другого инструмента и хотите заменить legacy-хук;
- нужно перезаписать повреждённый или чужой шим;
- `core.hooksPath` указывает наружу, но шимы нужны в `.git/hooks`.

**Риск:** `--force` перезаписывает существующий хук без сохранения. Перед запуском проверьте содержимое `.git/hooks/<hook>`; если там пользовательская логика, сначала сохраните её.

### `prek uninstall`

```bash
prek uninstall
prek uninstall --hook-type pre-push
prek uninstall --all
```

Если prek был установлен в migration mode (см. ниже), `prek uninstall` восстанавливает исходный legacy-хук на прежнее место ([Migration: keep the existing hook](https://prek.j178.dev/migration#keep-the-existing-hook-during-rollout)).

### Migration mode: сосуществование с другим хуком

Если `.git/hooks/<hook>` уже занят пользовательским хуком или хуком другого инструмента (не prek и не pre-commit), обычный `prek install`:

1. Перемещает старый хук в `<hook>.legacy`.
2. Устанавливает шим prek в migration mode.
3. Шим запускает обе реализации.

После проверки, что старый хук больше не нужен:

```bash
prek install --force
```

Это заменяет legacy-хук окончательно. Если передумали — `prek uninstall` вернёт legacy-хук на место.

### `--hook-command`

Если prek установлен не глобально, а как зависимость проекта, Git-хук должен уметь его запустить. Укажите команду запуска при установке:

```bash
prek install --hook-command 'uv run prek'
prek install --hook-command 'uv tool run prek'
prek install --hook-command 'mise exec -- prek'
```

Без этого шим будет искать `prek` в `PATH` и может не найти его в окружении Git-хука ([CLI: install --hook-command](https://prek.j178.dev/reference/cli#prek-install--hook-command)).

### Проверка после установки

```bash
prek --version
prek list
prek run --all-files
git commit --allow-empty -m "chore: verify prek hooks"
```

Если коммит не создаётся, читайте вывод хука: prek возвращает ненулевой код, когда хук упал **или** изменил файлы.

## 4. Интеграция с CI

### GitHub Actions: минимальный рабочий процесс

Официальный пример из документации:

```yaml
name: Prek checks
on: [push, pull_request]

jobs:
  prek:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: j178/prek-action@44924fe9ef4a6f88253c4b6b1bf11c689d3ce53d # v3.1.0
```

Action устанавливает prek и по умолчанию выполняет:

```text
prek run --show-diff-on-failure --color=always --all-files
```

`actions/checkout` и `j178/prek-action` в примере прибиты к полным SHA. Для читаемости можно использовать теги, но для supply-chain-защиты лучше оставить SHA ([CI](https://prek.j178.dev/ci), [prek-action README](https://github.com/j178/prek-action)).

### Замена `setup-python` + `pip install pre-commit`

Было:

```yaml
steps:
  - uses: actions/checkout@v4
  - uses: actions/setup-python@v5
    with:
      python-version: "3.12"
  - run: pip install pre-commit
  - run: pre-commit run --all-files
```

Стало:

```yaml
steps:
  - uses: actions/checkout@v7
  - uses: j178/prek-action@v3.1.0
```

`setup-python` больше не нужен для самих хуков: prek сам скачивает `uv` и требуемую версию Python, если их нет. Он остаётся нужен, если в конфиге есть хуки с `language: system`, которые вызывают инструменты из venv проекта, или если вы собираете проект перед запуском хуков.

### Важно: версии action

Начиная с v3 у `j178/prek-action` **не публикуются** плавающие major/minor-теги. Используйте точную версию (`@v3.1.0`) или полный SHA. Тег `@v3` не сработает. В v2 и раньше теги `v2`/`v2.0` были плавающими ([prek-action README: version tags](https://github.com/j178/prek-action#version-tags)).

### Inputs `j178/prek-action`

| Input | По умолчанию | Назначение |
|---|---|---|
| `extra-args` | `--all-files` | Аргументы, добавляемые к `prek run --show-diff-on-failure --color=always` |
| `prek-version` | `latest` | Версия или semver-диапазон: `0.5.11`, `0.3.x`, `latest-known` |
| `sha256` | — | Контрольная сумма архива; переопределяет встроенную |
| `install-only` | `false` | Установить prek, но не запускать `prek run` |
| `working-directory` | `.` | Каталог запуска |
| `show-verbose-logs` | `true` | Печатать verbose-лог prek после запуска |
| `cache` | `true` | Кэшировать окружение prek между запусками |

Пример с выбором версии и каталога:

```yaml
- uses: j178/prek-action@v3.1.0
  with:
    prek-version: "0.5.11"
    extra-args: "--all-files --directory packages/"
```

### Другие CI-системы

Установите зафиксированную версию prek любым способом из раздела 1, затем:

```bash
prek run --all-files
```

Например, в контейнере:

```bash
pip install prek==0.5.11
prek run --all-files
```

Или без постоянной установки:

```bash
uvx prek run --all-files
```

`prek run --all-files` возвращает ненулевой код, если хук упал или изменил файлы, поэтому дополнительная обёртка не нужна ([CI: other CI systems](https://prek.j178.dev/ci#other-ci-systems)).

### Проверка только изменённого диапазона

Для больших репозиториев:

```bash
prek run --from-ref origin/main --to-ref HEAD
```

Нужны оба ref и достаточная история. В shallow clone увеличьте `fetch-depth` или явно подтяните базовую ветку; иначе используйте `--all-files` ([CI: check only a revision range](https://prek.j178.dev/ci#check-only-a-revision-range)).

### Кэширование

`PREK_HOME` содержит клоны репозиториев хуков, подготовленные окружения, тулчейны и логи. По умолчанию:

- Linux/macOS: `~/.cache/prek`
- Windows: `%LOCALAPPDATA%\prek`

Кэш корректен только при совпадении версии prek, платформы, конфига и ревизий хуков. Начинайте без кэша; добавляйте узкий ключ, только если подготовка окружений заметно замедляет job. `prek-action` кэширует по умолчанию (`cache: true`) ([CI: cache and credentials](https://prek.j178.dev/ci#cache-and-credentials), [Environment variables: PREK_HOME](https://prek.j178.dev/reference/environment-variables#prek_home)).

Приватные репозитории хуков требуют неинтерактивных Git-credentials; настройте credential helper или токен до запуска prek и не печатайте токены в логах.

### Проверенный пример: Home Assistant

Home Assistant использует prek в основном CI-пайплайне. В `.github/workflows/ci.yaml` job `prek` вызывает `j178/prek-action@v3.1.0`, передаёт `PREK_SKIP` для отключения части хуков и `RUFF_OUTPUT_FORMAT: github` для аннотаций Ruff:

```yaml
- name: Run prek
  uses: j178/prek-action@v3.1.0
  env:
    PREK_SKIP: no-commit-to-branch,mypy,pylint,gen_requirements_all,hassfest,hassfest-metadata,hassfest-mypy-config,zizmor
    RUFF_OUTPUT_FORMAT: github
```

Ссылки: [PR перехода](https://github.com/home-assistant/core/pull/160427), [текущий workflow](https://github.com/home-assistant/core/blob/dev/.github/workflows/ci.yaml).

### Автоисправление PR через autofix.ci

Если форматирующие хуки должны коммитить изменения обратно в PR, используйте схему с `install-only: true` и повторным запуском:

```yaml
- uses: actions/checkout@v7
- uses: j178/prek-action@v3.1.0
  with:
    install-only: true

- name: Run prek
  id: prek
  continue-on-error: true
  run: prek run --all-files

- name: Verify fixes
  if: steps.prek.outcome == 'failure'
  run: prek run --all-files

- name: Commit fixes
  if: always() && !cancelled()
  uses: autofix-ci/action@v1.3.4
```

Имя workflow должно быть ровно `autofix.ci`: сервис использует его для идентификации доверенного workflow. Первый запуск может упасть после изменения файлов, поэтому шаг помечен `continue-on-error`, а второй запуск проверяет уже исправленное дерево ([CI: autofix.ci](https://prek.j178.dev/ci#automatically-fix-pull-requests-with-autofixci)).

## 5. Чек-лист миграции с pre-commit

### До начала

- [ ] Зафиксируйте текущее состояние: `pre-commit run --all-files` должен проходить (или известные падения записаны).
- [ ] Проверьте, какие Git-хуки установлены: `ls .git/hooks/`, `git config core.hooksPath`.
- [ ] Найдите все упоминания `pre-commit` в репозитории: README, `CONTRIBUTING.md`, Makefile, `tox.ini`, CI, скрипты.
- [ ] Решите, остаётся ли конфиг общим с upstream `pre-commit` (если да — не используйте `repo: builtin` и prek-only ключи).

### Шаги

1. **Установите prek** одним из способов раздела 1. Для локальной разработки:

   ```bash
   uv tool install prek
   prek --version
   ```

2. **Проверьте существующий конфиг без изменений**:

   ```bash
   prek run --all-files
   ```

   Сравните результат с `pre-commit run --all-files`. Если расхождений нет, конфиг совместим.

3. **Выберите формат конфига**:
   - **Консервативно (рекомендуется на первом этапе):** оставить `.pre-commit-config.yaml` как есть.
   - **Полная миграция:** `prek util yaml-to-toml`, затем `prek validate-config prek.toml`. Помните: комментарии теряются, а `prek.toml` перекрывает YAML. Удаляйте YAML только после успешной проверки.

4. **Переустановите Git-хуки**:

   ```bash
   prek install
   ```

   Для шимов, сгенерированных `pre-commit`, этого достаточно: prek заменит их автоматически. Если в `.git/hooks/<hook>` лежит пользовательский хук, prek перейдёт в migration mode и сохранит старый хук как `<hook>.legacy`.

5. **Проверьте migration mode**. Убедитесь, что старый и новый хуки отрабатывают:

   ```bash
   git commit --allow-empty -m "chore: verify hooks"
   ```

   Когда старый хук больше не нужен:

   ```bash
   prek install --force
   ```

6. **Обновите CI**. Замените `setup-python` + `pip install pre-commit` + `pre-commit run --all-files` на `j178/prek-action` с точной версией. Если action недоступен, используйте `pip install prek==<version>` или `uvx prek` и `prek run --all-files`.

7. **Обновите документацию и скрипты**. Замените команды:

   | Было | Стало |
   |---|---|
   | `pre-commit install` | `prek install` |
   | `pre-commit uninstall` | `prek uninstall` |
   | `pre-commit run --all-files` | `prek run --all-files` |
   | `pre-commit autoupdate` | `prek update` |
   | `pre-commit install-hooks` | `prek prepare-hooks` |
   | `pre-commit gc` | `prek cache gc` |
   | `pre-commit clean` | `prek cache clean` |
   | `pre-commit migrate-config` | `prek util yaml-to-toml` |

8. **Удалите старые зависимости и кэш** после того, как локальные и CI-прогоны совпали:

   ```bash
   prek cache gc
   # удалите pre-commit из dev-зависимостей и CI-шагов
   ```

9. **Проверьте итог**:

   ```bash
   prek --version
   prek validate-config .pre-commit-config.yaml   # или prek.toml
   prek run --all-files
   prek run --last-commit
   prek list
   ```

### Откат

```bash
prek uninstall
pre-commit install
```

Если конфиг был сконвертирован в `prek.toml`, верните `.pre-commit-config.yaml` из Git и удалите `prek.toml`; иначе `prek.toml` продолжит перекрывать YAML. Если prek был установлен в migration mode, `prek uninstall` восстановит legacy-хук.

## Лучшие практики

1. **Начинайте с неизменённого YAML.** Это самый дешёвый способ проверить совместимость: `prek run --all-files` на существующем конфиге.
2. **Не запускайте `prek init` в репозитории с конфигом.** Он создаст `prek.toml`, который получит приоритет над YAML. Для существующего конфига нужен `prek install`.
3. **Фиксируйте версию prek в репозитории.** `uv add --dev prek` или явная версия в CI. Иначе поведение хуков меняется вместе с глобальным обновлением.
4. **Прибивайте `j178/prek-action` к точной версии или SHA.** В v3 плавающих major-тегов нет.
5. **Сначала `prek run --all-files`, потом `prek install`.** Так вы не включаете хуки до проверки конфига.
6. **Используйте migration mode для чужих хуков.** `prek install --force` — только после того, как убедились, что legacy-хук больше не нужен.
7. **Кэшируйте `PREK_HOME` узко.** Ключ должен включать ОС, версию prek, хэш конфига и ревизии хуков.
8. **В CI запускайте `--all-files`, локально — `prek run` или `--last-commit`.** В CI staging area пуст, поэтому `prek run` без `--all-files` может не проверить нужные файлы.
9. **Валидируйте конфиг в CI.** `prek validate-config` ловит ошибки раньше, чем хук упадёт на коммите.
10. **Проверяйте хуки, которые меняют одни и те же файлы.** prek может выполнять хуки параллельно по `priority`; при конфликтах настройте приоритеты или сериализуйте шаги.

## Частые ошибки

| Симптом | Причина | Решение |
|---|---|---|
| `prek-action@v3` не находится | В v3 не публикуются плавающие major-теги | Укажите `@v3.1.0` или полный SHA |
| prek использует старый конфиг | В каталоге остался `prek.toml`, и он приоритетнее YAML | Удалите лишний файл или явно передайте `--config` |
| Пропали комментарии в конфиге | `prek util yaml-to-toml` не сохраняет комментарии | Храните комментарии отдельно или оставайтесь на YAML |
| `pre-commit` в другом проекте ломается на `repo: builtin` | `builtin` — расширение prek | Уберите `builtin` из общего YAML |
| Хук не установился | `stages` не устанавливает шимы | Используйте `default_install_hook_types` или `prek install --hook-type` |
| Git-хук не находит prek | prek установлен только в venv проекта | `prek install --hook-command 'uv run prek'` |
| В CI падают хуки `language: system` | Не установлены зависимости проекта | Добавьте `setup-python`/`uv sync`/`npm ci` перед prek |
| `--from-ref` падает в CI | Shallow clone без базовой истории | Увеличьте `fetch-depth` или используйте `--all-files` |
| Git не запускает хуки prek | `core.hooksPath` указывает в другой каталог | Проверьте `git config core.hooksPath`; установите шимы в этот каталог или измените настройку. `--force`/`--git-dir` пишут в hooks-каталог Git, а не в `core.hooksPath` |
| Python-хуки не ставятся | В окружении заданы несовместимые `UV_*` переменные | Проверьте `UV_RESOLUTION` и другие `UV_*`; см. предупреждение в docs |
| `pre-commit hazmat` не работает | Команда не реализована в prek | Используйте `pre-commit`, если она действительно нужна |

Источники: [Compatibility](https://prek.j178.dev/compatibility), [Differences](https://prek.j178.dev/diff), [CLI](https://prek.j178.dev/reference/cli), [Language support](https://prek.j178.dev/reference/language-support), [CI](https://prek.j178.dev/ci).

## Примечания к версиям

- **prek `0.5.11`** — актуальная версия на 2026-11-21. Пакет на PyPI — бинарный wheel; Python `>=3.8` указан в метаданных, но runtime Python не требуется.
- **pre-commit** — конфиги и репозитории хуков совместимы; не реализована только команда `pre-commit hazmat` (появилась в pre-commit 4.5.0).
- **`j178/prek-action` v3** — точные версии обязательны; в v2 и ранее major/minor-теги были плавающими.
- **`prek.toml`** — нативный формат; upstream `pre-commit` его не читает. Для общей конфигурации оставайтесь на YAML.
- **`--last-commit`** — уникальная для prek команда, эквивалент `--from-ref HEAD~1 --to-ref HEAD`.
- **Кэш** — `~/.cache/prek` на Linux/macOS, `%LOCALAPPDATA%\prek` на Windows; переопределяется через `PREK_HOME`.

## Источники

- [prek: Introduction](https://prek.j178.dev/)
- [Installation](https://prek.j178.dev/installation)
- [Quickstart](https://prek.j178.dev/quickstart)
- [Configuration](https://prek.j178.dev/configuration)
- [Configuration reference](https://prek.j178.dev/reference/configuration)
- [CLI reference](https://prek.j178.dev/reference/cli)
- [Running Hooks](https://prek.j178.dev/running-hooks)
- [Continuous Integration](https://prek.j178.dev/ci)
- [Migrating from Other Hook Tools](https://prek.j178.dev/migration)
- [Compatibility with pre-commit](https://prek.j178.dev/compatibility)
- [Differences from pre-commit](https://prek.j178.dev/diff)
- [Built-in Hooks](https://prek.j178.dev/built-in-hooks)
- [Language support: Python](https://prek.j178.dev/reference/language-support#python)
- [Environment variables](https://prek.j178.dev/reference/environment-variables)
- [GitHub: j178/prek](https://github.com/j178/prek)
- [GitHub: j178/prek-action](https://github.com/j178/prek-action)
- [PyPI: prek](https://pypi.org/project/prek/)
- [GitHub Releases](https://github.com/j178/prek/releases)
- [Home Assistant: переход на prek (PR #160427)](https://github.com/home-assistant/core/pull/160427)
- [Home Assistant: текущий CI workflow](https://github.com/home-assistant/core/blob/dev/.github/workflows/ci.yaml)
