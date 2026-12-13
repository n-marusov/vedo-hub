# JSON Schema Reference

> Source: https://json-schema.org/draft/2020-12/json-schema-core ; https://json-schema.org/draft/2020-12/json-schema-validation ; `specs/contracts/README.md`, `specs/contracts/schemas/README.md` (knowledge-base); EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

JSON Schema описывает структуру JSON-документов: типы, обязательность полей, ограничения, композицию и переиспользование схем. Схема сама является JSON-документом (media type `application/schema+json`) и может быть объектом или булевым значением.

В SDD JSON Schema 2020-12 — формат самостоятельных JSON-контрактов и общих схем. `specs/contracts/schemas/README.md` предусматривает `common.json` для общих определений; в текущей копии knowledge-base присутствует только README, поэтому файл создаётся при первом переиспользовании. OpenAPI 3.1 использует Schema Object как надмножество JSON Schema 2020-12; AsyncAPI — свой Schema Object на основе JSON Schema Draft 07 с расширениями.

## Основные концепции

### Диалекты и словари

- **Vocabulary** — набор ключевых слов с синтаксисом и семантикой.
- **Dialect** — набор словарей, обязательных для обработки, зафиксированный в meta-schema.
- `$schema` в корне ресурса задаёт диалект; например `https://json-schema.org/draft/2020-12/schema`.
- Неизвестные ключевые слова собираются как аннотации; неизвестный словарь может управляться через `$vocabulary`.

### Идентификаторы и ссылки

| Ключевое слово | Назначение |
|---|---|
| `$id` | Канонический URI ресурса схемы; задаёт base URI |
| `$anchor` | Именованный фрагмент (`#name`) |
| `$ref` | Ссылка на схему; JSON Pointer или URI |
| `$dynamicRef` / `$dynamicAnchor` | Динамическая ссылка (продвинутый сценарий) |
| `$defs` | Переиспользуемые подсхемы; не влияет на валидацию напрямую |

`$ref` — аппликатор: соседние ключевые слова в 2020-12 применяются вместе с ним. В более старых драфтах соседи `$ref` игнорировались.

### Булевы схемы

- `true` — всегда валидно, эквивалент `{}`.
- `false` — всегда невалидно, эквивалент `{"not": {}}`.

### Модель данных

Шесть примитивных типов: `null`, `boolean`, `object`, `array`, `number`, `string`. `integer` — number с нулевой дробной частью. Объект — неупорядоченный набор свойств; массив — упорядоченный список.

## API / Интерфейс

### Валидация: общие ключевые слова

```json
{
  "type": ["string", "null"],
  "enum": ["issued", "paid", "cancelled"],
  "const": "issued"
}
```

- `type` — строка или массив уникальных строк.
- `enum` — массив значений; сравнение по модели данных.
- `const` — одно значение.

### Числа

| Ключевое слово | Смысл |
|---|---|
| `multipleOf` | Кратность; > 0 |
| `maximum` | Включительная верхняя граница |
| `exclusiveMaximum` | Исключительная верхняя граница |
| `minimum` | Включительная нижняя граница |
| `exclusiveMinimum` | Исключительная нижняя граница |

### Строки

| Ключевое слово | Смысл |
|---|---|
| `maxLength` / `minLength` | Длина в символах RFC 8259 |
| `pattern` | ECMA-262 regex; **не** якорится неявно |
| `format` | Аннотация (по умолчанию), опционально assertion |

`format` по умолчанию — аннотация. Реализация MAY валидировать его как assertion, но должна предоставлять опцию включения/выключения, выключенную по умолчанию. Форматный словарь-assertion (`format-assertion`) — отдельный, опциональный.

Стандартные форматы: `date-time`, `date`, `time`, `duration`, `email`, `idn-email`, `hostname`, `idn-hostname`, `ipv4`, `ipv6`, `uri`, `uri-reference`, `iri`, `iri-reference`, `uuid`, `uri-template`, `json-pointer`, `relative-json-pointer`, `regex`.

### Массивы

| Ключевое слово | Смысл |
|---|---|
| `maxItems` / `minItems` | Размер массива |
| `uniqueItems` | Уникальность элементов |
| `prefixItems` | Схемы для первых элементов по позиции |
| `items` | Схема для элементов после `prefixItems` (или для всех, если `prefixItems` нет) |
| `contains` | Минимум один элемент валиден |
| `minContains` / `maxContains` | Количество валидных элементов для `contains` |

```json
{
  "type": "array",
  "prefixItems": [
    { "type": "string" },
    { "type": "integer" }
  ],
  "items": { "type": "boolean" }
}
```

### Объекты

| Ключевое слово | Смысл |
|---|---|
| `maxProperties` / `minProperties` | Количество свойств |
| `required` | Обязательные имена |
| `dependentRequired` | Если свойство присутствует, требуются другие |
| `properties` | Схемы известных свойств |
| `patternProperties` | Схемы для имён по regex |
| `additionalProperties` | Схема для свойств, не покрытых `properties`/`patternProperties` |
| `propertyNames` | Схема для имён свойств |
| `dependentSchemas` | Подсхема при наличии свойства |

`properties` не запрещает дополнительные свойства. Для строгой схемы нужен `additionalProperties: false` или `unevaluatedProperties: false`.

### Аппликаторы

| Ключевое слово | Логика |
|---|---|
| `allOf` | Валидно против **всех** подсхем |
| `anyOf` | Валидно против **хотя бы одной** |
| `oneOf` | Валидно ровно против **одной** |
| `not` | Невалидно против подсхемы |
| `if` / `then` / `else` | Условное применение |

`if` не имеет default-поведения; если `if` отсутствует, `then` и `else` игнорируются. `if`/`then`/`else` не взаимодействуют через границы подсхем.

### Unevaluated

`unevaluatedProperties` и `unevaluatedItems` применяются к местам, которые не были оценены `properties`, `patternProperties`, `additionalProperties`, `prefixItems`, `items`, `contains` и in-place аппликаторами. Они должны вычисляться после остальных аппликаторов.

```json
{
  "allOf": [
    { "$ref": "#/$defs/base" }
  ],
  "unevaluatedProperties": false
}
```

### Аннотации

`title`, `description`, `default`, `deprecated`, `readOnly`, `writeOnly`, `examples`. Они не влияют на валидность, но используются инструментами и генераторами.

## Паттерны использования

### Переиспользование через `$defs`

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://example.com/schemas/invoice.json",
  "$defs": {
    "money": {
      "type": "object",
      "required": ["amountMinor", "currency"],
      "properties": {
        "amountMinor": { "type": "integer", "minimum": 0 },
        "currency": { "type": "string", "pattern": "^[A-Z]{3}$" }
      },
      "additionalProperties": false
    }
  },
  "type": "object",
  "required": ["id", "total"],
  "properties": {
    "id": { "type": "string" },
    "total": { "$ref": "#/$defs/money" }
  },
  "additionalProperties": false
}
```

### Композиция

```json
{
  "allOf": [
    { "$ref": "#/$defs/base" },
    {
      "type": "object",
      "required": ["status"],
      "properties": {
        "status": { "enum": ["issued", "paid"] }
      }
    }
  ]
}
```

### Полиморфизм через `oneOf`

```json
{
  "oneOf": [
    { "$ref": "#/$defs/card" },
    { "$ref": "#/$defs/transfer" }
  ]
}
```

Если варианты пересекаются, `oneOf` может не пройти; используйте `anyOf` или дискриминатор на уровне API-схемы.

### Условная обязательность

```json
{
  "type": "object",
  "properties": {
    "type": { "enum": ["card", "transfer"] },
    "cardNumber": { "type": "string" }
  },
  "if": {
    "properties": { "type": { "const": "card" } },
    "required": ["type"]
  },
  "then": { "required": ["cardNumber"] }
}
```

## Конфигурация

| Аспект | Правило |
|---|---|
| Диалект | `$schema` в корне, 2020-12 |
| `$id` | стабильный абсолютный URI |
| `$defs` | общие типы, а не «свалка» |
| `additionalProperties` | `false` для строгих контрактов |
| `required` | явно перечислять |
| `format` | не считать валидацией по умолчанию |
| Regex | ECMA-262, без неявных якорей |
| Версионирование | через `$id` и версию контракта |
| Валидация | CI: meta-schema + примеры valid/invalid |

## Применение в SDD

- `specs/contracts/schemas/` — переиспользуемые JSON Schema 2020-12: `common.json` (типы, форматы, статусы, SemVer) предусмотрен README; в текущей копии файла нет.
- OpenAPI 3.1 `components/schemas` — Schema Object на основе 2020-12; `$ref` на общие схемы.
- AsyncAPI 3.0 — Schema Object на основе Draft 07; при переносе схем проверяйте различия диалектов.
- EKAS: JSON Schema — основной формат самостоятельных JSON-контрактов; для OpenAPI-схем учитывать версию и совместимость с генераторами.
- Контрактные схемы не описывают бизнес-смысл; он остаётся в требованиях и доменной модели.

## Лучшие практики

1. **Фиксируйте `$schema`** — без него диалект неоднозначен.
2. **Давайте схеме `$id`** — стабильные ссылки и версионирование.
3. **Переиспользуйте `$defs`** — единые типы для всех контрактов.
4. **Явно закрывайте объекты** — `additionalProperties: false` или `unevaluatedProperties`.
5. **Пишите `required` явно** — `properties` сам по себе не делает поля обязательными.
6. **Проверяйте regex** — `pattern` не якорится; для полного совпадения используйте `^...$`.
7. **Не полагайтесь на `format` как на валидацию** — включайте assertion-режим осознанно.
8. **Тестируйте схемы** — валидные и невалидные примеры в CI.
9. **Согласуйте диалект с OpenAPI/AsyncAPI** — 2020-12 vs Draft 07.
10. **Документируйте поля** — `description` и `examples` снижают число ошибок интеграции.

## Типичные ошибки

- `format: email` считается гарантией валидации — по умолчанию это аннотация.
- `pattern: "abc"` совпадает с `"xabcx"` — regex не якорится.
- `properties` без `required` — поля необязательны.
- `properties` без `additionalProperties: false` — лишние поля проходят.
- `oneOf` с пересекающимися схемами — валидация не проходит.
- `$ref` и соседние ключи в старом драфте игнорировались; в 2020-12 применяются.
- `items` массивом (старый драфт) вместо `prefixItems` — несовместимость.
- `$defs` используется как место для бизнес-логики — схема не исполняет правила.
- Смешение Draft 07 и 2020-12 в одном проекте без явного `$schema`.
- Огромные inline-схемы вместо переиспользуемых `$defs`.
- `schemas/README.md` шаблона приводит `$ref` вида `#/definitions/<definition>`; в Draft 2020-12 переиспользуемые схемы размещаются в `$defs`, поэтому при создании `common.json` используйте `#/$defs/<definition>`.

## Заметки о версиях

- **Draft 2020-12** — текущий диалект в источнике; meta-schema `https://json-schema.org/draft/2020-12/schema`.
- **Draft 07** — используется AsyncAPI Schema Object и многими инструментами; отличается `items`/`additionalItems`, отсутствием `unevaluatedProperties`.
- **Draft 2019-09** — промежуточный; `$defs`, `unevaluatedProperties`, `dependentSchemas` появились здесь.
- OpenAPI 3.1 использует 2020-12; OpenAPI 3.0 — собственный Schema Object на основе Draft 4 с `nullable`.
