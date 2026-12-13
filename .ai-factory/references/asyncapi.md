# AsyncAPI Reference

> Source: https://www.asyncapi.com/docs/reference/specification/v3.0.0 ; `specs/contracts/README.md` (knowledge-base); EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

AsyncAPI — спецификация для машиночитаемого описания message-driven API. Она protocol-agnostic: подходит для AMQP, MQTT, WebSockets, Kafka, STOMP, HTTP, Mercure и других протоколов. Документ описывает приложение, его каналы, операции отправки/получения, сообщения и protocol-specific bindings.

В SDD AsyncAPI — формат контрактов событий: EKAS указывает его как основной формат там, где есть событийное взаимодействие. Текущий шаблон `specs/contracts/` фиксирует `grpc/` и `rest/`; отдельный каталог для событий не задан, поэтому размещение (`events/` или `<protocol>/`) определяется при появлении первого контракта.

## Основные концепции

### Приложение и стороны

- **Application** — программа или группа программ; должна быть sender, receiver или обеими.
- **Sender** — отправляет сообщения в каналы.
- **Receiver** — получает сообщения из каналов.
- **Server** — брокер, веб-сервер или иная программа, принимающая/передающая сообщения.
- **Channel** — адресуемый компонент для организации сообщений (topic, routing key, event type, path).
- **Message** — payload + headers; может быть event, command, request или response.
- **Protocol** — AMQP, MQTT, Kafka, WebSocket и т.п.
- **Binding** — protocol-specific информация; не должна описывать общую семантику.

### Документ

AsyncAPI-документ — JSON-объект, представленный в JSON или YAML. Все имена полей case-sensitive. YAML 1.2 рекомендуется с ограничениями JSON Schema ruleset и scalar string keys. По конвенции файл называется `asyncapi.json` или `asyncapi.yaml`.

Документ описывает операции, которые приложение **должно** выполнить. Всё, что определено вне `components`, должно использоваться приложением; содержимое `components` может не использоваться.

### Sender и receiver не выводятся друг из друга

Не рекомендуется получать receiver-документ из sender-документа заменой `action: send` на `receive`: каналы, summary, description и ID операции могут перестать иметь смысл. Sender и receiver описываются отдельно.

## API / Интерфейс

### Корневой объект

| Поле | Тип | Обязательность | Назначение |
|---|---|---|---|
| `asyncapi` | string | да | Версия спецификации |
| `id` | URI | нет | Идентификатор приложения (рекомендуется URN) |
| `info` | Info Object | да | Метаданные |
| `servers` | Servers Object | нет | Подключение к серверам |
| `defaultContentType` | string | нет | Content type по умолчанию |
| `channels` | Channels Object | нет | Каналы приложения |
| `operations` | Operations Object | нет | Операции, которые приложение должно выполнить |
| `components` | Components Object | нет | Переиспользуемые объекты |

### Info Object

Обязательны `title` и `version`. `description` поддерживает CommonMark; `termsOfService`, `contact`, `license`, `tags`, `externalDocs` — опциональны.

### Servers Object

Map серверов; ключ соответствует `^[A-Za-z0-9_\-]+$`.

Server Object:

| Поле | Обязательность | Назначение |
|---|---|---|
| `host` | да | Host, может включать порт; поддерживает `{variables}` |
| `protocol` | да | Протокол подключения |
| `protocolVersion` | нет | Версия протокола |
| `pathname` | нет | Путь к ресурсу |
| `description` | нет | Описание |
| `title`, `summary` | нет | Человекочитаемые метаданные |
| `variables` | нет | Переменные host/pathname |
| `security` | нет | Схемы безопасности сервера |
| `tags`, `externalDocs` | нет | Метаданные |
| `bindings` | нет | Protocol-specific настройки |

### Channels Object

Map каналов; ключ — `channelId` (case-sensitive). Channel Object:

| Поле | Назначение |
|---|---|
| `address` | Адрес канала; `null`/отсутствие — неизвестен; поддерживает `{expression}` |
| `messages` | Map сообщений; каждое отправленное сообщение должно валидироваться ровно против одного Message Object |
| `title`, `summary`, `description` | Метаданные |
| `servers` | `$ref` на серверы, где доступен канал |
| `parameters` | Параметры address-выражений |
| `tags`, `externalDocs` | Метаданные |
| `bindings` | Channel bindings |

Адрес не должен содержать query/fragments; для них используются bindings.

### Operations Object

Map операций; ключ — `operationId` (case-sensitive). Operation Object:

| Поле | Обязательность | Назначение |
|---|---|---|
| `action` | да | `send` или `receive` |
| `channel` | да | `$ref` на канал |
| `title`, `summary`, `description` | нет | Метаданные |
| `security` | нет | Схемы безопасности |
| `tags`, `externalDocs` | нет | Метаданные |
| `bindings` | нет | Operation bindings |
| `traits` | нет | Переиспользуемые trait-объекты |
| `messages` | нет | Подмножество сообщений канала, которые обрабатывает операция |
| `reply` | нет | Ответ в request/reply |

`messages` — только `$ref` на сообщения канала; каждое обработанное сообщение должно валидироваться ровно против одного Message Object.

### Message Object

| Поле | Назначение |
|---|---|
| `headers` | Схема application headers; не должна описывать protocol headers |
| `payload` | Схема payload (Schema Object или Multi Format Schema Object) |
| `correlationId` | Correlation ID для трассировки/сопоставления |
| `contentType` | Media type payload; по умолчанию `defaultContentType` |
| `name`, `title`, `summary`, `description` | Метаданные |
| `tags`, `externalDocs` | Метаданные |
| `bindings` | Message bindings |
| `examples` | Примеры сообщений |
| `traits` | Переиспользуемые traits |

`correlationId.location` — runtime expression вида `$message.header#/correlationId` или `$message.payload#/messageId`.

### Multi Format Schema Object

```yaml
payload:
  schemaFormat: application/vnd.apache.avro;version=1.9.0
  schema:
    type: record
    name: User
```

Обязательны `schemaFormat` и `schema`. Без `schemaFormat` используется AsyncAPI Schema Object. Обязательно поддерживаются AsyncAPI 3.0.0 Schema Object и JSON Schema Draft 07; рекомендуется Avro 1.9.0, OpenAPI 3.0.0, RAML 1.0, Protocol Buffers.

### Components Object

Map с ключами `^[a-zA-Z0-9\.\-_]+$`: `schemas`, `servers`, `channels`, `operations`, `messages`, `securitySchemes`, `serverVariables`, `parameters`, `correlationIds`, `replies`, `replyAddresses`, `externalDocs`, `tags`, `operationTraits`, `messageTraits`, `serverBindings`, `channelBindings`, `operationBindings`, `messageBindings`.

### Безопасность

Типы `securitySchemes`: `userPassword`, `apiKey`, `X509`, `symmetricEncryption`, `asymmetricEncryption`, `httpApiKey`, `http`, `oauth2`, `openIdConnect`, `plain`, `scramSha256`, `scramSha512`, `gssapi`.

Для `oauth2`/`openIdConnect` поле `scopes` — список необходимых scope. `flows` поддерживает implicit, password, clientCredentials, authorizationCode; `availableScopes` — map scope → описание.

### Bindings

Bindings задаются на уровне server, channel, operation и message. Ключ — имя протокола (`kafka`, `amqp`, `mqtt`, `ws`, `http`, ...). Binding должен содержать только protocol-specific информацию.

## Паттерны использования

### Минимальный контракт события

```yaml
asyncapi: 3.0.0
info:
  title: Billing Events
  version: 1.0.0
servers:
  production:
    host: kafka.example.com:9092
    protocol: kafka
    protocolVersion: "3.2"
channels:
  invoiceIssued:
    address: billing.invoice.issued
    messages:
      invoiceIssued:
        $ref: '#/components/messages/InvoiceIssued'
operations:
  onInvoiceIssued:
    action: receive
    channel:
      $ref: '#/channels/invoiceIssued'
    messages:
      - $ref: '#/channels/invoiceIssued/messages/invoiceIssued'
components:
  messages:
    InvoiceIssued:
      name: InvoiceIssued
      title: Счёт выставлен
      contentType: application/json
      correlationId:
        location: $message.header#/correlationId
      payload:
        type: object
        required: [invoiceId, orderId, amount]
        properties:
          invoiceId:
            type: string
          orderId:
            type: string
          amount:
            type: number
```

### Request/reply

```yaml
operations:
  requestInvoice:
    action: send
    channel:
      $ref: '#/channels/invoiceRequests'
    reply:
      channel:
        $ref: '#/channels/invoiceReplies'
      messages:
        - $ref: '#/channels/invoiceReplies/messages/InvoiceReply'
```

### Correlation ID

```yaml
correlationId:
  description: ID корреляции запроса и ответа
  location: $message.header#/correlationId
```

### Protocol bindings

```yaml
channels:
  invoiceIssued:
    address: billing.invoice.issued
    bindings:
      kafka:
        topic: billing.invoice.issued
        partitions: 6
```

Точный набор полей binding определяется отдельной спецификацией протокола.

## Конфигурация

| Аспект | Правило |
|---|---|
| Версия | AsyncAPI 3.0.0 |
| Файл | `asyncapi.yaml` или `<name>.asyncapi.yaml` |
| Каталог | определяется при появлении событийного контракта; в текущем шаблоне не зафиксирован |
| `action` | явно `send`/`receive` для каждой операции |
| `channel.address` | topic/routing key/path без query/fragment |
| `contentType` | явно для каждого сообщения или через `defaultContentType` |
| `correlationId` | для трассировки request/reply и цепочек событий |
| `schemaFormat` | указывать при не-JSON Schema payload |
| Bindings | только protocol-specific поля |
| Версионирование | SemVer, additive-only |

## Применение в SDD

- EKAS: AsyncAPI — основной формат событийного взаимодействия; согласовывать общие схемы данных и идентификаторы событий с OpenAPI.
- `specs/contracts/` — реестр `INDEX.yaml`; для событий используйте `type: <protocol>`, `format: asyncapi-3.0`.
- `specs/domain/domain-events.yaml` — каталог доменных событий; AsyncAPI формализует внешние представления и каналы.
- Трассируемость: событие → `REQ-FR-*`/`UC-*`/`BR-*`; контракт не дублирует бизнес-семантику, а ссылается на неё.

## Лучшие практики

1. **Описывайте sender и receiver отдельно** — не выводите один из другого.
2. **Явный `action`** — иначе неясно, что приложение должно делать.
3. **Correlation ID** — для request/reply и распределённых цепочек.
4. **Переиспользуйте components** — сообщения, схемы, traits.
5. **Указывайте bindings** — delivery semantics, partitions, ack, queue.
6. **Документируйте гарантии доставки** — at-least-once/at-most-once/exactly-once в description, если протокол их не выражает.
7. **Согласуйте схемы с OpenAPI** — общие типы и идентификаторы.
8. **Версионируйте сообщения** — additive-only, явные breaking changes.
9. **Валидируйте документ в CI** — синтаксис, `$ref`, совместимость.
10. **Не смешивайте канал и сообщение** — канал адресует, сообщение описывает payload.

## Типичные ошибки

- Получение receiver-документа из sender заменой `action`.
- `channel` не является `$ref` или указывает не туда.
- Сообщение не валидируется ровно против одного Message Object.
- `messages` операции ссылается на сообщения вне канала.
- Address содержит query/fragment вместо bindings.
- `contentType` не указан и `defaultContentType` отсутствует.
- Payload описан Avro/Protobuf без `schemaFormat`.
- Bindings содержат общую семантику, а не protocol-specific.
- YAML 1.1 булевы (`on/off`) ломают парсинг.
- Отсутствие версии в `info`.

## Заметки о версиях

- **AsyncAPI 3.0.0** — текущая версия спецификации в источнике; операции вынесены в отдельный `operations`, каналы описывают адреса и сообщения.
- AsyncAPI 2.x использовал `publish`/`subscribe` внутри channel; при миграции проверяйте структуру документов.
- Поддержка версий Schema Object, bindings и security schemes зависит от инструментов; проверяйте матрицу совместимости.
