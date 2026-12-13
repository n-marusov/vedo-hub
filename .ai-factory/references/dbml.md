# DBML Reference

> Source: https://dbml.dbdiagram.io/docs/ ; https://wiki.atol.ru/spaces/ITD/pages/5990455691/ (EKAS); `specs/domain/schema.dbml`, `specs/domain/README.md`; EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

DBML (Database Markup Language) — читаемый текстовый формат описания структуры БД: таблиц, колонок, ключей, индексов, связей и перечислений. DBML удобен для Git, review и генерации ERD/SQL; он позволяет обсуждать изменения схемы до применения к БД.

В SDD DBML — формат логической модели данных. EKAS рекомендует использовать DBML как основной формат описания хранения: концептуальную и физическую модели можно выводить из DBML, не поддерживая цепочку «UML/ER → DBML → SQL» вручную. Ограничение: покрытие возможностей зависит от СУБД и генератора; нельзя предполагать полную эквивалентность DBML и промышленной схемы.

## Основные концепции

### Project

```dbml
Project billing {
  database_type: 'PostgreSQL'
  Note: 'Схема хранения счетов'
}
```

`database_type` подсказывает генератору SQL; `Note` — описание проекта.

### Schema

Схема создаётся при наличии таблицы или enum с квалифицированным именем:

```dbml
Table core.users {
  id integer [pk]
}
```

Без префикса объект относится к `public`.

### Table

```dbml
Table schema_name.table_name {
  column_name column_type [column_settings]
}
```

- Имя таблицы — без пробелов; для спецсимволов используйте кавычки.
- Тип с пробелом (`double precision`) — в двойных кавычках.
- Типы с параметрами (`varchar(255)`, `decimal(1,2)`) — как есть.
- Alias: `Table very_long_user_table as U { ... }`; далее можно ссылаться `U.id`.

### Column settings

| Setting | Смысл |
|---|---|
| `pk` / `primary key` | Первичный ключ |
| `not null` / `null` | Обязательность; по умолчанию nullable |
| `unique` | Уникальность |
| `default: <value>` | Значение по умолчанию |
| `increment` | Auto-increment |
| `check: \`expr\`` | Проверка на колонке |
| `note: 'text'` | Комментарий (enrichment/visualization) |

Default:

- число — `default: 123`;
- строка — `default: 'text'`;
- выражение — в backticks: ``default: `now()` ``;
- boolean/null — `default: false`, `default: null`.

### Indexes

```dbml
Table bookings {
  id integer
  country varchar
  booking_date date

  indexes {
    (id, country) [pk]
    created_at [name: 'created_at_index', note: 'Date']
    booking_date
    (country, booking_date) [unique]
    booking_date [type: hash]
    (`id*3`)
    (`lower(country)` [desc])
  }
}
```

Типы индексов: одиночный, составной, выражение, составной с выражением. `[desc]`/`[asc]` задают порядок; `[pk]`, `[unique]`, `[name]`, `[type: btree|hash]`, `[note]` — настройки.

### Relationships

Операторы:

| Оператор | Связь |
|---|---|
| `<` | one-to-many |
| `>` | many-to-one |
| `-` | one-to-one |
| `<>` | many-to-many |

`?` на стороне оператора делает сторону опциональной: `>?`, `?>`.

Короткая форма:

```dbml
Ref: posts.user_id > users.id
```

Длинная форма:

```dbml
Ref {
  posts.user_id > users.id [delete: cascade, update: no action]
}
```

Inline:

```dbml
Table posts {
  id integer [pk]
  user_id integer [ref: > users.id]
}
```

Составной ключ:

```dbml
Ref: merchant_periods.(merchant_id, country_code) > merchants.(id, country_code)
```

Referential actions: `cascade`, `restrict`, `set null`, `set default`, `no action`.

Особенности one-to-one:

- в длинной/короткой форме вторая колонка считается FK;
- в inline-форме FK — колонка с `ref`.

### Enums

```dbml
enum job_status {
  created [note: 'Ожидает обработки']
  running
  done
  failure
}

Table jobs {
  id integer
  status job_status
}
```

Schema-qualified: `enum v2.job_status`; alias: `enum v2.job_status as JobStatus`; в SQL экспортируется исходное имя.

### TablePartial

```dbml
TablePartial base_template {
  id int [pk, not null]
  created_at timestamp [default: `now()`]
}

Table users {
  ~base_template
  name varchar
}
```

Приоритет при конфликтах: локальное определение таблицы > последний инжектированный partial.

### Records

```dbml
Table users {
  id int [pk]
  name varchar
  email varchar

  records (id, name, email) {
    1, 'Alice', 'alice@example.com'
    2, 'Bob', 'bob@example.com'
  }
}
```

`records [example]` — примерные данные, исключаются из `INSERT` при экспорте. Внутри таблицы можно опустить список колонок — используются все колонки в порядке определения.

Типы значений: строки в одинарных кавычках, числа, booleans (`true/false`, `Y/N`, `1/0`), `null`, timestamps, enum values, выражения в backticks.

## API / Интерфейс

### Полная схема

```dbml
Project billing {
  database_type: 'PostgreSQL'
  Note: 'Хранение счетов'
}

enum invoice_status {
  issued
  paid
  cancelled
}

Table billing.invoices {
  id uuid [pk, default: `gen_random_uuid()`]
  order_id uuid [not null, ref: > sales.orders.id]
  status invoice_status [not null, default: 'issued']
  total_amount bigint [not null, check: `total_amount >= 0`]
  created_at timestamptz [not null, default: `now()`]

  indexes {
    order_id [name: 'ix_invoices_order']
    (status, created_at) [name: 'ix_invoices_status_created']
  }

  Note: 'Счёт на оплату заказа'
}

Table billing.invoice_lines {
  id uuid [pk]
  invoice_id uuid [not null, ref: > billing.invoices.id]
  description varchar(255) [not null]
  amount bigint [not null]

  indexes {
    invoice_id
  }
}
```

### Комментарии

DBML использует `//` для комментариев; `Note:` и `note:` — данные для документации/ERD.

## Паттерны использования

### Логическая модель

Описывайте таблицы, PK/FK, обязательность, индексы и enum. Не переносите в DBML всё, что специфично для СУБД (партиционирование, триггеры, расширения) без явной проверки покрытия.

### Словарь данных

`specs/domain/schema.dbml` — формальная схема хранения (таблицы, ключи, индексы, refs). Семантика атрибутов и владение фиксируются в `note:`/комментариях DBML; отдельный Markdown-словарь не дублируется.

### Связь с доменной моделью

Агрегаты и сущности из `domain-model.puml` отображаются в таблицы; границы транзакционности агрегата помогают выбрать PK/FK и каскады.

### Генерация ERD/SQL

DBML → dbdiagram/ERD для review; DBML → SQL для миграций. Перед применением проверьте диалект и обратную совместимость.

## Конфигурация

| Аспект | Правило |
|---|---|
| Файл | `*.dbml`, UTF-8 |
| Схемы | явно квалифицируйте (`core.users`) |
| Имена | snake_case |
| PK | явный `[pk]` |
| FK | `ref` с оператором направления |
| Индексы | под частые запросы и FK |
| Default | выражения в backticks |
| Notes | для неочевидной семантики |
| Версионирование | в Git вместе со спецификациями |
| Валидация | синтаксис + покрытие целевой СУБД |

## Применение в SDD

- EKAS: DBML — основной формат описания БД; концептуальную и физическую модели можно выводить из DBML.
- `specs/domain/schema.dbml` — структура хранения и `note:` с семантикой/владением.
- `specs/domain/domain-model.puml` — агрегаты и границы транзакций; влияют на ключи и каскады.
- Модель данных ведётся в `specs/domain/schema.dbml`; отдельный каталог для DBML не создаётся.
- Неподдерживаемые СУБД конструкции должны иметь явный источник и автоматическую проверку соответствия реальной БД.

## Лучшие практики

1. **DBML — источник правды для логической схемы** — не поддерживайте ERD и SQL вручную.
2. **Явные PK и FK** — иначе генератор не восстановит связи.
3. **Индексы под реальные запросы** — не индексируйте всё.
4. **Enum вместо магических строк** — статусы и типы.
5. **Notes для семантики** — единицы, ограничения, владельцы.
6. **Проверяйте диалект** — DBML не покрывает все возможности PostgreSQL/Oracle.
7. **Версионируйте изменения** — review до миграции.
8. **Генерируйте SQL и проверяйте diff** — обратное преобразование может терять детали.
9. **Не дублируйте модель в Markdown** — семантику атрибутов фиксируйте в `note:`/комментариях DBML.
10. **Осторожно с many-to-many** — `<>` и две one-to-many дают разный физический дизайн.

## Типичные ошибки

- Нет `[pk]` — генератор не знает первичный ключ.
- Неверное направление `-` в one-to-one: FK считается вторая колонка.
- `ref` в inline-форме без оператора — неоднозначная связь.
- Тип с пробелом без кавычек — ошибка парсинга.
- `default` выражение без backticks — трактуется как строка/число.
- Ожидание полной эквивалентности DBML и реальной схемы БД.
- Дублирование структуры в ERD и DBML.
- Many-to-many `<>` используется там, где нужна явная junction-таблица с атрибутами.
- Схема `public` подразумевается, но не указана — объект попадает не туда.
- `records` без `[example]` попадают в SQL `INSERT` при экспорте.

## Заметки о версиях

- DBML развивается проектом dbdiagram; синтаксис `TablePartial`, `records`, schema-qualified enum — относительно новые возможности.
- Набор поддерживаемых типов и настроек зависит от версии парсера и целевого генератора.
- EKAS фиксирует DBML как рекомендуемый формат, но требует проверки покрытия применяемого диалекта СУБД.
