# OpenAPI Reference

> Source: https://spec.openapis.org/oas/v3.1.0.html ; `specs/contracts/README.md`, `specs/contracts/VERSIONING.md`, `specs/contracts/schemas/README.md` (knowledge-base); EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

OpenAPI Specification (OAS) определяет стандартное, независимое от языка описание HTTP API. Документ позволяет людям и машинам понимать возможности сервиса без доступа к исходному коду, документации или сетевому трафику. OpenAPI используется для генерации документации, серверных интерфейсов, клиентов, типов и тестов.

В SDD OpenAPI 3.1 — обязательный формат REST-контрактов: `specs/contracts/rest/<name>.openapi.yaml`. Контракт проходит review и CI-проверки; генерация кода выполняется из утверждённой версии. EKAS: контракт не описывает всю бизнес-семантику API; расхождения с реализацией фиксируются.

## Основные концепции

### Документ

OpenAPI-документ — JSON-объект, представленный в JSON или YAML. Все имена полей case-sensitive. В YAML рекомендуется версия 1.2 с ограничениями: теги только из JSON Schema ruleset, ключи mapping — scalar string.

Документ должен содержать хотя бы одно из: `paths`, `components`, `webhooks`.

### Версионирование

Поле `openapi` задаёт версию спецификации (`3.1.0`). `info.version` — версия API, не спецификации. Patch-версии OAS не должны различаться инструментами; `major.minor` определяет набор возможностей.

### Path templating

Шаблоны в пути: `/pets/{petId}`. Каждое выражение `{...}` должно соответствовать path-параметру. Значения path-параметров не могут содержать `/`, `?`, `#` без экранирования.

### Media types

`content` использует media type или диапазон (`application/json`, `text/*`). Для совпадающих ключей применяется более специфичный.

## API / Интерфейс

### Корневой объект

| Поле | Тип | Обязательность | Назначение |
|---|---|---|---|
| `openapi` | string | да | Версия OAS |
| `info` | Info Object | да | Метаданные API |
| `jsonSchemaDialect` | string (URI) | нет | Диалект JSON Schema по умолчанию |
| `servers` | Server[] | нет | Подключение к серверам; по умолчанию `/` |
| `paths` | Paths Object | нет | Пути и операции |
| `webhooks` | Map[string, PathItem] | нет | Входящие webhooks |
| `components` | Components Object | нет | Переиспользуемые объекты |
| `security` | SecurityRequirement[] | нет | Глобальные требования безопасности |
| `tags` | Tag[] | нет | Метаданные тегов |
| `externalDocs` | ExternalDocs | нет | Внешняя документация |

### Info Object

Обязательны `title` и `version`. `summary`, `description`, `termsOfService`, `contact`, `license` — опциональны. `description` поддерживает CommonMark.

### Path Item и Operation

Path Item: `$ref`, `summary`, `description`, `get`, `put`, `post`, `delete`, `options`, `head`, `patch`, `trace`, `servers`, `parameters`.

Operation:

| Поле | Назначение |
|---|---|
| `tags` | Группировка |
| `summary` / `description` | Краткое и подробное описание |
| `externalDocs` | Внешняя документация |
| `operationId` | Уникальный ID операции |
| `parameters` | Параметры операции |
| `requestBody` | Тело запроса |
| `responses` | Ответы |
| `callbacks` | Out-of-band callback |
| `deprecated` | Признак устаревания |
| `security` | Переопределение безопасности |
| `servers` | Переопределение серверов |

`operationId` уникален среди всех операций и case-sensitive.

### Параметры

`in`: `path`, `query`, `header`, `cookie`. Для `path` параметр обязателен и `required: true`. Уникальность параметра — комбинация `name` + `in`.

Сериализация: `style` (`matrix`, `label`, `form`, `simple`, `spaceDelimited`, `pipeDelimited`, `deepObject`), `explode`, `allowReserved`, `schema` или `content` (взаимоисключающие).

### Request Body

```yaml
requestBody:
  required: true
  content:
    application/json:
      schema:
        $ref: '#/components/schemas/InvoiceCreate'
```

`content` обязателен; ключ — media type. `required` по умолчанию `false`.

### Responses

`responses` должен содержать хотя бы один код. `description` обязателен для Response Object. Коды можно задавать явно (`"200"`) или диапазоном (`2XX`). `default` покрывает неописанные коды. Явный код имеет приоритет над диапазоном.

### Components

| Поле | Содержимое |
|---|---|
| `schemas` | Schema Object |
| `responses` | Response Object |
| `parameters` | Parameter Object |
| `examples` | Example Object |
| `requestBodies` | Request Body Object |
| `headers` | Header Object |
| `securitySchemes` | Security Scheme Object |
| `links` | Link Object |
| `callbacks` | Callback Object |
| `pathItems` | Path Item Object (3.1) |

Ссылки — через `$ref`, например `#/components/schemas/Invoice`.

### Schema Object

В 3.1 Schema Object — надмножество JSON Schema Draft 2020-12. Поддерживаются `$schema`, `$id`, `$ref`, `$defs`, `allOf`, `anyOf`, `oneOf`, `not`, `if/then/else`, `prefixItems`, `items`, `contains`, `properties`, `patternProperties`, `additionalProperties`, `unevaluatedProperties` и др.

`format` — открытая строка; OAS определяет `int32`, `int64`, `float`, `double`, `password`, но инструменты могут поддерживать больше.

### Безопасность

`securitySchemes` типы:

- `apiKey` (`name`, `in`: query/header/cookie);
- `http` (`scheme`: basic/bearer/...; `bearerFormat`);
- `mutualTLS`;
- `oauth2` (`flows`: implicit/password/clientCredentials/authorizationCode);
- `openIdConnect` (`openIdConnectUrl`).

Семантика `security`:

- внутри одного Security Requirement Object все схемы должны быть удовлетворены (AND);
- между объектами массива достаточно одной (OR);
- пустой объект `{}` делает безопасность опциональной.

## Паттерны использования

### Минимальный контракт

```yaml
openapi: 3.1.0
info:
  title: Billing API
  version: 1.0.0
servers:
  - url: https://api.example.com/v1
paths:
  /invoices:
    post:
      operationId: createInvoice
      requestBody:
        required: true
        content:
          application/json:
            schema:
              $ref: '#/components/schemas/InvoiceCreate'
      responses:
        '201':
          description: Счёт создан
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Invoice'
        '409':
          description: Счёт уже существует
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Error'
components:
  schemas:
    InvoiceCreate:
      type: object
      required: [orderId]
      properties:
        orderId:
          type: string
    Invoice:
      type: object
      required: [id, status]
      properties:
        id:
          type: string
        status:
          type: string
          enum: [issued, paid, cancelled]
    Error:
      type: object
      required: [code, message]
      properties:
        code:
          type: string
        message:
          type: string
```

### Ошибки

Описывайте успешный ответ и известные ошибки. Используйте единый `Error`-контракт; не возвращайте разные формы ошибок для разных операций без причины.

### Пагинация

Параметры `limit`/`offset` или `cursor`; ответ содержит `items` и `nextCursor`/`total`. Схема пагинации — в `components/schemas`.

### Полиморфизм

`oneOf` + `discriminator.propertyName`; все варианты перечислены явно. Inline-схемы не участвуют в discriminator mapping.

## Конфигурация

| Аспект | Правило проекта |
|---|---|
| Версия | OpenAPI 3.1 |
| Файл | `<name>.openapi.yaml` |
| Каталог | `specs/contracts/rest/` |
| `info.version` | SemVer |
| `operationId` | camelCase, стабильный |
| Схемы | `components/schemas`; общие — `$ref` на `schemas/common.json` (файл предусмотрен README, в текущей копии отсутствует) |
| Ошибки | единый `Error` |
| Безопасность | явные `securitySchemes` |
| Версионирование | additive-only, SemVer |
| Валидация | CI: синтаксис, `$ref`, breaking changes |

## Применение в SDD

- `specs/contracts/rest/<name>.openapi.yaml` — REST-контракт.
- `specs/contracts/INDEX.yaml` — запись `format: openapi-3.1`, `version`, `status`, `spec_path`, `source_paths`, `traceability`.
- `specs/contracts/VERSIONING.md` — SemVer и additive-only; удаление/переименование полей — breaking change.
- `specs/contracts/schemas/` — переиспользуемые JSON Schema 2020-12 (`common.json` предусмотрен README; в текущей копии файла нет).
- EKAS: OpenAPI — обязательный формат для REST API; контракт должен проходить review и CI-проверки; генерация кода — из утверждённой версии.

## Лучшие практики

1. **Contract-first** — сначала контракт, потом реализация.
2. **Стабильный `operationId`** — генерация клиентов и трассировка.
3. **Явные ошибки** — 4xx/5xx с единой схемой.
4. **Переиспользуйте components** — меньше дублирования и расхождений.
5. **Указывайте `required`** — иначе поля необязательны.
6. **Описывайте примеры** — `example`/`examples` ускоряют интеграцию.
7. **Валидируйте в CI** — синтаксис, ссылки, breaking changes.
8. **Версионируйте API** — `info.version` + стратегия URL/заголовка.
9. **Не смешивайте 3.0 и 3.1** — `nullable` и `$ref`-соседи ведут себя по-разному.
10. **Связывайте с требованиями** — `traceability` в реестре контрактов.

## Типичные ошибки

- `nullable: true` в 3.1 — используйте `type: [string, "null"]`.
- `$ref` с соседними полями в 3.0 игнорировал их; в 3.1 соседи применяются.
- Path-параметр без `required: true`.
- Шаблон пути не совпадает с именем параметра.
- Дублирование шаблонов `/pets/{id}` и `/pets/{petId}`.
- Response без `description`.
- YAML 1.1: `on`/`off`/`yes`/`no` как булевы; коды ответов и версии — в кавычках.
- `oneOf` без явного `discriminator` и с пересекающимися схемами.
- Отсутствие `additionalProperties: false` там, где нужна строгая схема.
- `format` воспринимается как валидация; по умолчанию это аннотация.

## Заметки о версиях

- **OpenAPI 3.1.0** — опубликован 2021-02-15; Schema Object выровнен с JSON Schema Draft 2020-12; добавлены `webhooks`, `jsonSchemaDialect`, `pathItems` в components.
- **OpenAPI 3.1.1 / 3.1.2** — patch-версии, не меняющие feature set.
- **OpenAPI 3.2.x** — более новая minor-линейка; проект фиксирует 3.1, поэтому не используйте 3.2-конструкции без изменения контракта.
- **OpenAPI 3.0.x** — предыдущая линейка; `nullable`, иная семантика `$ref`, нет `webhooks`.
