# Protocol Buffers Reference

> Source: https://protobuf.dev/programming-guides/proto3/ ; https://protobuf.dev/programming-guides/json/ ; `specs/contracts/README.md` (knowledge-base); EKAS
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

Protocol Buffers — язык описания типизированных сообщений и сервисов с эффективной бинарной сериализацией и генерацией кода для множества языков. `.proto`-файл задаёт сообщения, поля, перечисления и RPC-сервисы; `protoc` генерирует код доступа.

В SDD protobuf — формат gRPC-контрактов. Источник правды gRPC-контракта — внешний репозиторий proto-контрактов (субмодуль или реестр); в `specs/contracts/` proto-файлы не дублируются. Реестр `INDEX.yaml` фиксирует `type: grpc`, `format: proto`, версию, стороны и `traceability`.

## Основные концепции

### Синтаксис файла

```proto
syntax = "proto3";

package billing.v1;

message Invoice {
  string id = 1;
  string order_id = 2;
  int64 amount_minor = 3;
  Status status = 4;
}

enum Status {
  STATUS_UNSPECIFIED = 0;
  STATUS_ISSUED = 1;
  STATUS_PAID = 2;
}
```

- `syntax`/`edition` — первая непустая строка; без неё компилятор считает файл proto2.
- `package` предотвращает конфликты имён; влияет на namespaces в генерируемом коде.
- Комментарии: `//` предпочтительно, `/* ... */` допустимо.

### Номера полей

- Диапазон: `1..536_870_911`.
- Уникальны в пределах сообщения.
- `19000..19999` зарезервированы реализацией protobuf.
- `1..15` кодируются одним байтом — используйте для частых полей; `16..2047` — два байта.
- Номер нельзя менять после использования: это эквивалентно удалению поля и созданию нового.

### Кардинальность

- `optional` — explicit presence; рекомендуется для совместимости с editions/proto2.
- Implicit (без метки) — scalar с default-значением не сериализуется; отличить «не задано» от «задано 0» нельзя.
- `repeated` — 0..N; порядок сохраняется; scalar numeric по умолчанию packed.
- `map<K,V>` — ассоциативный массив; не может быть `repeated`.

### Типы

| Proto | Примечание |
|---|---|
| `double`, `float` | IEEE 754 |
| `int32`, `int64` | varint; неэффективны для отрицательных |
| `uint32`, `uint64` | varint |
| `sint32`, `sint64` | zigzag; эффективнее для отрицательных |
| `fixed32`, `fixed64` | фиксированный размер |
| `sfixed32`, `sfixed64` | фиксированный размер, signed |
| `bool` | |
| `string` | UTF-8 или 7-bit ASCII, ≤ 2^32 |
| `bytes` | произвольные байты, ≤ 2^32 |

### Enums

- Первое значение обязано быть `0` и должно называться `<ENUM>_UNSPECIFIED` или `<ENUM>_UNKNOWN`.
- Значения — 32-битные; отрицательные не рекомендуются.
- `option allow_alias = true` разрешает алиасы; при десериализации используется первое значение.
- Неизвестные enum-значения сохраняются в сообщении; представление зависит от языка.

### Oneof

```proto
message Payment {
  oneof method {
    Card card = 4;
    BankTransfer transfer = 5;
  }
}
```

- В один момент установлено не более одного поля; установка поля очищает остальные.
- Нельзя `repeated` и `map`.
- При парсинге нескольких членов oneof побеждает последний.
- Перемещение полей в/из oneof может привести к потере данных.

### Maps

```proto
map<string, Project> projects = 3;
```

- Ключ: любой integral или string; не float/bytes/enum/message.
- Значение: любой тип, кроме map.
- Порядок не определён; дубликаты ключей при парсинге — последний побеждает.
- На wire map эквивалентен `repeated MapFieldEntry`.

### Services

```proto
service InvoiceService {
  rpc CreateInvoice(CreateInvoiceRequest) returns (CreateInvoiceResponse);
}
```

gRPC — наиболее распространённый RPC-рантайм; генерация кода выполняется плагином `protoc`.

### Imports и вложенность

```proto
import "common/money.proto";
import public "new.proto";
```

- `import` ищет файлы в `--proto_path`.
- `import public` реэкспортирует зависимости транзитивно.
- Вложенные сообщения ссылаются как `Parent.Child`.

### Any

```proto
import "google/protobuf/any.proto";

message ErrorStatus {
  string message = 1;
  repeated google.protobuf.Any details = 2;
}
```

`Any` хранит сериализованное сообщение и type URL вида `type.googleapis.com/<package>.<Message>`.

### Options

| Option | Уровень | Назначение |
|---|---|---|
| `java_package` | file | Java/Kotlin package |
| `java_outer_classname` | file | Имя внешнего класса |
| `java_multiple_files` | file | Отдельные файлы на класс |
| `optimize_for` | file | `SPEED`, `CODE_SIZE`, `LITE_RUNTIME` |
| `packed` | field | Packed encoding для repeated numeric |
| `deprecated` | field/enum value | Признак устаревания |

## API / Интерфейс

### Сообщение

```proto
message SearchRequest {
  string query = 1;
  optional int32 page_number = 2;
  int32 results_per_page = 3;
  repeated string tags = 4;
}
```

### Default-значения

| Тип | Default |
|---|---|
| string | `""` |
| bytes | пустые байты |
| bool | `false` |
| numeric | `0` |
| message | не установлено |
| enum | первое значение (0) |
| repeated | пустой список |
| map | пустая map |

Для implicit-presence scalar нельзя отличить «не задано» от значения по умолчанию.

### JSON mapping

Protobuf поддерживает каноническое JSON-представление:

- имена полей — lowerCamelCase (`order_id` → `orderId`) или исходные имена;
- enum — имя значения;
- `bytes` — base64;
- 64-bit integers — строки;
- unknown fields при JSON-сериализации теряются.

Бинарный wire format — предпочтительный для межсистемного обмена; JSON — для совместимости с JSON-системами.

## Паттерны использования

### Версионирование пакета

```proto
package billing.v1;
```

Новая несовместимая версия — `billing.v2`; additive-изменения остаются в `v1`.

### Эволюция сообщения

Безопасно:

- добавлять новые поля;
- удалять поля с обязательным `reserved` номера и имени;
- добавлять значения enum;
- перемещать поле в **новый** oneof;
- менять oneof из одного поля на explicit presence.

Небезопасно:

- менять номер поля;
- переиспользовать номер;
- перемещать поле в существующий oneof.

Условно совместимо (возможна потеря данных):

- `int32` ↔ `int64`, `uint32` ↔ `uint64`, `bool`;
- `sint32` ↔ `sint64` (не совместимы с другими integer);
- `string` ↔ `bytes` при валидном UTF-8;
- `fixed32` ↔ `sfixed32`, `fixed64` ↔ `sfixed64`;
- singular ↔ repeated для string/bytes/message;
- enum ↔ int32/uint32/int64/uint64;
- `map<K,V>` ↔ соответствующий `repeated` message.

### Reserved

```proto
message Invoice {
  reserved 7, 9 to 11;
  reserved "old_status", "legacy_id";
}
```

Нельзя смешивать имена и номера в одном `reserved`.

### Oneof для вариантов

```proto
message Notification {
  oneof channel {
    Email email = 10;
    Sms sms = 11;
    Push push = 12;
  }
}
```

## Конфигурация

| Аспект | Правило проекта |
|---|---|
| Синтаксис | proto3 |
| Расширение | `.proto` |
| Источник правды | внешний репозиторий контрактов; не дублировать в `specs/contracts/` |
| Пакет | `<domain>.v<major>` |
| Имена полей | snake_case |
| Имена сообщений | PascalCase |
| Номера полей | стабильные, `reserved` при удалении |
| Версия контракта | SemVer в `INDEX.yaml` |
| Совместимость | additive-only, правила эволюции |
| Валидация | `buf lint`, `buf breaking` |

## Применение в SDD

- `specs/contracts/INDEX.yaml`: `type: grpc`, `format: proto`, `version`, `from`, `to`, `status`, `spec_path`, `source_paths`, `traceability`.
- `specs/contracts/README.md`: gRPC-контракт — `*.proto`; источник — внешний репозиторий; общие JSON-схемы — в `specs/contracts/schemas/`.
- `specs/domain/`: protobuf-сообщения ссылаются на доменные понятия; структура сообщений не заменяет доменную модель.
- EKAS: Protocol Buffers — основной формат для gRPC; зафиксировать правила эволюции и совместимости.

## Лучшие практики

1. **Не меняйте номера полей** — это переопределение поля.
2. **Резервируйте удалённые номера и имена** — защита от повторного использования.
3. **Используйте `optional` для presence** — особенно для scalar, где важно «не задано».
4. **Маленькие номера для частых полей** — экономия wire size.
5. **Один пакет — одна версия** — `billing.v1`.
6. **Меньше типов на файл** — снижает dependency bloat.
7. **Явные enum-значения `UNSPECIFIED = 0`** — безопасный default.
8. **Проверяйте breaking changes** — `buf breaking` в CI.
9. **Документируйте единицы** — `amount_minor` + комментарий о валюте.
10. **Не используйте JSON для межсистемного обмена без необходимости** — теряются unknown fields.

## Типичные ошибки

- Переиспользован номер удалённого поля — повреждение данных.
- Изменён номер поля — несовместимость.
- Удалено поле без `reserved` — номер займут снова.
- `int32` заменён на `int64` без анализа диапазона — усечение.
- `default`/отсутствие значения трактуется как бизнес-ноль.
- Порядок map считается стабильным.
- Enum без нулевого значения — ошибка компиляции.
- Один `required`-подобный контракт на proto3 (required отсутствует; проверяйте валидацией).
- JSON-сериализация используется для хранения — теряются unknown fields.
- `import public` применяется без необходимости — разрастание зависимостей.

## Заметки о версиях

- **proto3** — текущий синтаксис, используемый шаблоном; `optional` рекомендуется для explicit presence.
- **Protobuf Editions** — новый способ версионирования возможностей языка (`edition = "2023"`); не смешивайте с proto3 без явной миграции.
- **proto2** — старая линейка; отличается presence, `required` и extensions.
- Совместимость генерируемого кода зависит от версий `protoc`, плагинов и runtime.
