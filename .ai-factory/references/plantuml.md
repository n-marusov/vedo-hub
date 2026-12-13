# PlantUML Reference

> Source: https://plantuml.com/ ; https://plantuml.com/sequence-diagram ; https://plantuml.com/state-diagram ; https://plantuml.com/class-diagram ; https://plantuml.com/command-line ; EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Назначение в SDD

PlantUML — основной текстовый формат UML-моделей в EKAS:

- `specs/use-cases/*.puml` — sequence-диаграммы прецедентов;
- `specs/domain/domain-model.puml` — классы, агрегаты, объекты-значения;
- `specs/domain/behavior.puml` — состояния/переходы и взаимодействия.

PlantUML — язык диаграмм, а не формальная модель всей системы. Структурная
истина домена — в `.puml`-модели; пояснения — в README каталога.

## Базовый синтаксис

```plantuml
@startuml example
title Пример
participant "Клиент" as C
participant "Система" as S
C -> S: запрос
S --> C: ответ
@enduml
```

Правила:

1. Файл начинается с `@startuml <id>` и заканчивается `@enduml`.
2. `title` — человекочитаемое название; ID диаграммы — стабильный.
3. Участники/классы с пробелами получают alias: `participant "Имя" as ID`,
   `class "Имя" as Alias`.
4. Связи и сообщения подписываются предметным смыслом; технические протоколы —
   в подписи или `note`.

## Sequence

```plantuml
@startuml uc-sequence
autonumber
participant "Актор" as A
participant "Система" as S
participant "Внешняя система" as E

== 1. Основной поток ==
A -> S: команда
S -> E: вызов по контракту
E --> S: ответ
S --> A: результат

alt A1: отклонение
    S --> A: ошибка
else A1: альтернатива
    S --> A: результат ветки
end

note over S
    Класс UC: as is
end note
@enduml
```

- `->` — запрос, `-->` — ответ.
- `alt`/`else` — ветки, `opt` — необязательный фрагмент.
- `autonumber` — нумерация сообщений; шаги основного потока должны совпадать
  с сообщениями 1:1.
- `note over X` — постусловия, инварианты, class/roadmap.

## State

```plantuml
@startuml behavior
state "Черновик" as Draft
state "Активен" as Active
[*] --> Draft: создание
Draft --> Active: подтверждение
Active --> [*]: завершение
@enduml
```

## Class / domain

```plantuml
@startuml domain-model
package "Контекст" as ctx {
    class "Агрегат" as Aggregate <<Aggregate Root>> {
        + id : UUID
        + operation() : void
    }
    class "Сущность" as Entity <<Entity>>
}
Aggregate *-- Entity
@enduml
```

- `*--` — композиция внутри агрегата; `-->` — ссылка между агрегатами по ID.
- Стереотипы `<<Aggregate Root>>`, `<<Entity>>`, `<<Value Object>>` — для
  навигации; инварианты — в `note`.
- `hide empty members`, `skinparam classAttributeIconSize 0` — читаемость.

## Валидация

```bash
# Синтаксис без рендеринга; ненулевой код возврата при ошибке
java -jar plantuml.jar -checkonly -failfast2 specs/domain/*.puml specs/use-cases/*.puml
```

В CI используется образ `plantuml/plantuml` (см. `.gitlab-ci.yml`).

## Лучшие практики

1. Один файл — одна диаграмма; ID в `@startuml` стабилен.
2. Не дублируйте модели в Markdown; README объясняет, `.puml` моделирует.
3. Не создавайте диаграмму для каждого метода — только для значимого поведения.
4. Связывайте элементы с `UC-*`/`REQ-*` в `note`.
5. Проверяйте синтаксис в CI до merge.
