# C4 Model + Structurizr DSL Reference

> Source: https://c4model.com/ ; https://c4model.com/abstractions ; https://c4model.com/diagrams ; https://docs.structurizr.com/dsl ; https://docs.structurizr.com/dsl/language ; https://docs.structurizr.com/dsl/example ; `specs/c4/workspace.dsl`, `specs/c4/README.md`; EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

C4 model — подход к визуализации архитектуры ПО через иерархию абстракций: software system → container → component → code. C4 не зависит от нотации и инструментов; он задаёт, **что** показывать на разных уровнях, а не **чем** рисовать.

Structurizr DSL — текстовый язык описания модели на основе C4. Модель хранится в Git, проходит review и порождает представления (system context, container, component, deployment и др.). EKAS рекомендует **C4 + Structurizr DSL (`*.dsl`)** как основной формат архитектурного описания: начать с System Context, Container и Deployment, Component добавлять там, где он управляет сложностью.

## Основные концепции

### Абстракции

- **Person** — пользователь, роль, персона.
- **Software System** — система, поставляющая ценность; граница модели.
- **Container** — приложение или хранилище данных внутри системы; отдельно развёртываемая единица.
- **Component** — логическая группа внутри контейнера.
- **Code** — классы, интерфейсы, функции; уровень кода.

### Диаграммы

Статические:

1. System Context
2. Container
3. Component
4. Code

Поддерживающие:

- System Landscape
- Dynamic
- Deployment

Не все четыре уровня обязательны: для большинства команд достаточно System Context и Container. Code-диаграммы быстро устаревают и нужны редко.

### Нотация

C4 нотация-независима: цвет, форма, подписи и легенда должны быть согласованы, но конкретный инструмент выбирается отдельно. Structurizr DSL задаёт модель и представления; рендеринг выполняет Structurizr или экспорт.

## API / Интерфейс

### Каркас workspace

```text
workspace "Billing" "Система выставления счетов" {

    model {
        user = person "Бухгалтер" "Выставляет счета"
        system = softwareSystem "Billing System" "Выставление и учёт счетов" {
            api = container "Billing API" "REST API" "Kotlin/Ktor"
            db = container "Billing DB" "Хранилище счетов" "PostgreSQL"

            user -> api "Вызывает API" "HTTPS/JSON"
            api -> db "Читает и пишет" "JDBC"
        }

        user -> system "Выставляет счёт" "HTTPS"
    }

    views {
        systemContext system {
            include *
            autoLayout
        }

        container system {
            include *
            autoLayout
        }
    }
}
```

### Элементы модели

```text
person <name> [description] [tags] { ... }
softwareSystem <name> [description] [tags] { ... }
container <name> [description] [technology] [tags] { ... }
component <name> [description] [technology] [tags] { ... }
```

Дочерние элементы вкладываются в родительский блок. Идентификаторы (`user`, `system`, `api`) используются в связях и представлениях.

### Связи

```text
<source> -> <destination> [description] [technology] [tags]
```

Внутри блока элемента источником считается сам элемент:

```text
person user {
    -> system "Использует"
}
```

### Группы

```text
system = softwareSystem "Billing System" {
    group "Backend" {
        api = container "Billing API" "REST API" "Kotlin/Ktor"
    }
}
```

Группы визуально ограничивают элементы; группировать можно только элементы одного уровня.

### Deployment

```text
deploymentEnvironment "Production" {
    deploymentNode "Kubernetes" {
        containerInstance api
    }
}
```

`deploymentNode`, `infrastructureNode`, `softwareSystemInstance`, `containerInstance`, `instanceOf`, `healthCheck` описывают физическое развёртывание и инфраструктуру.

### Представления

```text
views {
    systemLandscape
    systemContext system
    container system
    component api   # требует компонентов, описанных внутри контейнера api
    dynamic system {
        user -> api "Выставляет счёт"
        api -> db "Сохраняет счёт"
    }
    deployment system "Production"
    filtered * include "Element,Relationship"
}
```

- `include *` включает элементы и связи по правилам типа диаграммы.
- `include *?` — «reluctant» wildcard: только связи со scoped-элементом.
- `exclude` исключает элементы или связи.
- `autoLayout [tb|bt|lr|rl] [rankSeparation] [nodeSeparation]`.
- `animation` задаёт порядок появления элементов.
- `styles`/`theme` управляют рендерингом.
- `!docs` и `!adrs` прикрепляют Markdown/AsciiDoc документацию и ADR к workspace, системе или контейнеру.

### Директивы

| Директива | Назначение |
|---|---|
| `!include <file\|dir\|url>` | Включить фрагмент DSL |
| `!identifiers hierarchical\|flat` | Правило формирования идентификаторов |
| `!impliedRelationships true\|false\|fqcn` | Управление неявными связями |
| `!docs <path>` | Документация |
| `!adrs <path>` | ADR |
| `!script` | Скрипт на JVM-языке |
| `!plugin` | Java-плагин |

## Паттерны использования

### Context → Container → Component

1. System Context: люди, система в фокусе, внешние системы.
2. Container: приложения, БД, очереди, внешние хранилища.
3. Component: только для контейнера, где сложность оправдывает декомпозицию.
4. Code: не поддерживайте вручную; генерируйте из кода при необходимости.

### Несколько представлений одной модели

Модель одна; представления — проекции. Не дублируйте элементы в разных DSL-файлах: используйте `!include` и `workspace extends`.

### Deployment view

Для каждого значимого окружения (`Development`, `Staging`, `Production`) опишите deployment environment и узлы. Не смешивайте логическую и физическую декомпозицию в одном представлении.

### ADR рядом с моделью

```text
workspace {
    !adrs docs/adr
    model { ... }
}
```

ADR остаются Markdown-файлами; Structurizr показывает их в контексте системы/контейнера.

## Конфигурация

| Аспект | Правило |
|---|---|
| Файл | `*.dsl`, UTF-8 |
| Идентификаторы | стабильные, лаконичные (`api`, `db`) |
| Имена | человекочитаемые, на языке домена |
| Технология | указывать для контейнеров и компонентов |
| Связи | описание + технология/протокол |
| Views | явные ключи, если важна стабильность layout |
| Auto-layout | включать для новых views; ручной layout — для публикуемых диаграмм |
| Секреты | не хранить в DSL; использовать переменные/внешнюю конфигурацию |
| Версионирование | DSL в Git рядом с кодом |

## Применение в SDD

- `specs/c4/workspace.dsl` — источник истины C4-модели; PNG/SVG/UI — производный экспорт CI.
- Один `workspace.dsl` на проект: `model` (context/container/component) и `views` (systemContext/container/component/deployment).
- EKAS выбирает C4 + Structurizr DSL как основной формат архитектурного описания; экспорт PNG/SVG/UI — производный слой CI, не источник истины.
- `specs/adr/` — решения, влияющие на архитектуру; связываются с элементами C4.
- `specs/contracts/` — интерфейсы между контейнерами/компонентами; C4 показывает связи, контракты фиксируют их формально.
- `specs/domain/` — DDD-модель; C4 показывает техническую декомпозицию, DDD — предметные границы.

## Лучшие практики

1. **Начинайте с System Context** — одна система в фокусе и внешние участники.
2. **Не рисуйте все уровни** — добавляйте Component/Code только при реальной сложности.
3. **Одна модель — много представлений** — не дублируйте элементы.
4. **Указывайте технологию и протокол** — «API» без технологии бесполезен.
5. **Держите DSL в Git** — review, diff, история.
6. **Явные ключи представлений** — автогенерируемые ключи нестабильны, layout теряется.
7. **Связывайте с ADR и контрактами** — диаграмма без решений и интерфейсов неполна.
8. **Проверяйте соответствие коду** — расхождения помечайте `planned`/`target`.
9. **Не превращайте C4 в UML** — не описывайте каждый класс.
10. **Обновляйте при изменении архитектуры** — устаревшая диаграмма хуже отсутствующей.

## Типичные ошибки

- Смешение уровней: контейнеры и компоненты на одной диаграмме.
- Дублирование элементов в разных DSL-файлах.
- Автоматически сгенерированные view keys и потерянный ручной layout.
- Отсутствие описания связей («uses» без протокола).
- Code-диаграммы, поддерживаемые вручную и устаревшие.
- Deployment view без привязки к environment.
- Секреты (пароли, токены) в DSL.
- C4-модель не связана с ADR/контрактами.
- Группы смешивают элементы разных уровней.
- Модель описывает целевую архитектуру без пометки `target`.

## Заметки о версиях

- **C4 model** — развивается Simon Brown; официальный сайт `c4model.com` — источник определений абстракций и диаграмм.
- **Structurizr DSL** — язык и парсер развиваются в проекте Structurizr; синтаксис и поддерживаемые директивы зависят от версии.
- `workspace extends` и `!include` позволяют собирать модель из фрагментов; проверяйте поддержку в используемой версии парсера.
