# DMN Reference

> Source: https://www.omg.org/spec/DMN/ ; https://docs.camunda.io/docs/components/modeler/dmn/decision-table.md ; https://docs.camunda.io/docs/components/modeler/dmn/decision-table-hit-policy.md ; https://docs.camunda.io/docs/components/modeler/dmn/decision-table-rule.md ; https://docs.camunda.io/docs/components/modeler/dmn/decision-table-input.md ; https://docs.camunda.io/docs/components/modeler/dmn/decision-table-output.md ; https://docs.camunda.io/docs/components/modeler/dmn/decision-requirements-graph.md
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

DMN (Decision Model and Notation) — стандарт OMG для моделирования принятия решений. Он даёт два инструмента: графическую нотацию зависимостей между решениями и язык выражений FEEL, достаточный для исполнения логики. DMN совместим с BPMN и использует XML как формат обмена.

В SDD DMN — кандидат для `specs/business-rules/`, когда правила образуют сложное, часто меняющееся или критичное решение. EKAS помечает DMN как условный формат: его вводят для сложных бизнес-решений, а не для формализации простых условий.

## Основные концепции

### Decision Requirements Graph (DRG)

DRG моделирует домен принятия решений и зависимости между элементами. Визуальное представление — Decision Requirements Diagram (DRD).

Элементы:

- **Decision** — решение с логикой (decision table или literal expression).
- **Input data** — входные данные; не имеет execution semantics.
- **Knowledge source** — источник знаний/авторитет; не имеет execution semantics.
- **Business knowledge model** — переиспользуемая бизнес-логика (функция).

Связи:

- `informationRequirement` → `requiredDecision` или `requiredInput`.
- `authorityRequirement` → `requiredAuthority` (knowledge source).

### Decision table

Таблица решений состоит из:

- **Input clauses** — входные колонки: `id`, `label`, выражение, тип.
- **Output clauses** — выходные колонки: `id`, `label`, `name`, тип.
- **Rules** — строки: input entries (условия) и output entries (заключения).

Правило срабатывает, если все его input entries истинны. Пустой input entry означает «условие несущественно» и всегда истинен; в FEEL это `-`.

### FEEL

FEEL (Friendly Enough Expression Language) — язык выражений DMN:

- типы: number, string, boolean, date, time, date-time, duration, list, context, range;
- арифметика, сравнения, логические операторы;
- `if/then/else`, `for`, `some/every`, фильтрация списков;
- unary tests — сокращённая запись условий в input entries (`< 10`, `"Winter"`, `[1..5]`).

Input entries используют unary-tests, output entries — полные FEEL-выражения.

### Hit policy

Hit policy определяет, сколько правил может сработать и что попадает в результат.

| Hit policy | Сработавших правил | Результат |
|---|---|---|
| `UNIQUE` | 0 или 1 | Выход единственного правила; >1 — нарушение, evaluation fails |
| `ANY` | 0..N | Все сработавшие правила должны дать одинаковый output; результат — один output |
| `FIRST` | 0..N | Output первого сработавшего правила |
| `RULE ORDER` | 0..N | Output всех сработавших правил в порядке строк |
| `COLLECT` | 0..N | Список output всех сработавших правил в произвольном порядке |

По умолчанию используется `UNIQUE`.

Для `COLLECT` доступны агрегаторы:

| Агрегатор | Результат |
|---|---|
| `SUM` | Сумма output-значений |
| `MIN` | Минимальное значение |
| `MAX` | Максимальное значение |
| `COUNT` | Количество сработавших правил |

При агрегаторе таблица может иметь только один output.

> Конкретный движок может поддерживать подмножество hit policies. Camunda документирует `UNIQUE`, `ANY`, `FIRST`, `RULE ORDER`, `COLLECT`; полный набор определяется спецификацией OMG DMN и реализацией.

## API / Интерфейс

### XML-структура

```xml
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"
             id="dinnerDecisions" name="Dinner Decisions"
             namespace="http://example.com/dmn">
  <inputData id="season" name="Season"/>

  <decision id="dish" name="Dish">
    <informationRequirement>
      <requiredInput href="#season"/>
    </informationRequirement>

    <decisionTable id="dishTable" hitPolicy="UNIQUE">
      <input id="input1" label="Season">
        <inputExpression id="inputExpression1" typeRef="string">
          <text>season</text>
        </inputExpression>
      </input>

      <output id="output1" label="Dish" name="desiredDish" typeRef="string"/>

      <rule id="rule1">
        <inputEntry id="inputEntry1">
          <text>"Winter"</text>
        </inputEntry>
        <outputEntry id="outputEntry1">
          <text>"Roastbeef"</text>
        </outputEntry>
      </rule>

      <rule id="rule2">
        <inputEntry id="inputEntry2">
          <text>-</text>
        </inputEntry>
        <outputEntry id="outputEntry2">
          <text>"Salad"</text>
        </outputEntry>
      </rule>
    </decisionTable>
  </decision>
</definitions>
```

### Идентификаторы

- `decision id` — технический идентификатор; в Camunda не должен содержать пробелы и дефисы, рекомендуются `camelCase` или `snake_case`.
- `output name` — имя для доступа к значению из зависимого решения; при нескольких output имена уникальны.
- При одном output рекомендуется использовать decision ID как output name.

### Зависимости

```xml
<decision id="beverages" name="Beverages">
  <informationRequirement>
    <requiredDecision href="#dish"/>
  </informationRequirement>
</decision>
```

Результат зависимого решения доступен по его ID; при нескольких output — `decisionId.outputName`.

## Паттерны использования

### Таблица решений

```text
| Season | Temperature | Dish        |
|--------|-------------|-------------|
| Winter | <= 8        | Roastbeef   |
| Summer | > 20        | Light salad |
| -      | -           | Salad       |
```

- Явный default-rule с `-` закрывает неполноту.
- `UNIQUE` требует взаимоисключающих условий; при пересечении используйте `FIRST` или перепишите условия.

### Приоритеты через `FIRST`

```text
| Age | Advertisement |
|-----|---------------|
| <18 | Toys          |
| <25 | Cars          |
| -   | Insurance     |
```

Порядок строк задаёт приоритет: первое сработавшее правило выигрывает.

### Агрегация через `COLLECT`

```text
hitPolicy: COLLECT
aggregation: SUM
```

Подходит для накопления бонусов, скидок, штрафов; требует одного output.

### DRD с несколькими решениями

Разделяйте домен на решения (например, `dish`, `beverages`), связывайте их `requiredDecision`, а общие данные выносите в `inputData`. Переиспользуемую логику — в `businessKnowledgeModel`.

## Конфигурация

| Аспект | Правило |
|---|---|
| Версия стандарта | DMN 1.x; XML namespace зависит от версии |
| Формат обмена | XML (`*.dmn`) |
| Hit policy | задавать явно, не полагаться на default |
| Input type | указывать `typeRef`, если движок поддерживает |
| Output name | уникальный, без дефисов в Camunda |
| Decision ID | стабильный, без специальных символов |
| Default rule | обязателен для полноты |
| Тесты | набор входов/выходов на каждую таблицу |

## Применение в SDD

- `specs/business-rules/` — бизнес-правила `BR-*`; DMN применяется, когда правило — это решение с таблицей, а не декларация.
- Связь: `BR-*` → DMN decision → `REQ-FR-*` / `UC-*` → тесты.
- EKAS: DMN — условный формат; вводить для сложных, часто меняющихся или критичных бизнес-решений, не для простых условий.
- DMN-модель должна иметь владельца правил и связь с реальным исполнением; иначе она превращается в ещё одну документацию.

## Лучшие практики

1. **Одно решение — одна таблица** — не смешивайте несвязанные решения.
2. **Называйте решение вопросом** — «Какое блюдо подать?», а не «DishTable».
3. **Задавайте hit policy явно** — default `UNIQUE` часто не то, что нужно.
4. **Покрывайте все входы** — default-rule или полный набор условий.
5. **Проверяйте пересечения правил** — для `UNIQUE` пересечение = ошибка исполнения.
6. **Держите output имена стабильными** — от них зависят зависимые решения и BPMN.
7. **Тестируйте таблицу на границах** — min/max, пустые значения, отсутствующие данные.
8. **Связывайте с требованиями** — decision ID в трассируемости.
9. **Не дублируйте правило в Markdown и DMN** — один источник правды.
10. **Согласуйте терминологию** — input/output names из глоссария.

## Типичные ошибки

- Пересекающиеся правила при `UNIQUE` — evaluation fails.
- `COLLECT` с агрегатором и несколькими output — недопустимо.
- `FIRST` без осознанного порядка строк — результат зависит от порядка.
- Пустой input entry считают «ложью», хотя он всегда истинен.
- Дефисы в decision ID Camunda — значение недоступно зависимому решению.
- DRD путают с BPMN-процессом: DMN описывает решение, а не поток работ.
- Таблица не связана с исполнением — документация расходится с кодом.
- Отсутствует владелец правил — изменения не согласуются.

## Заметки о версиях

- **DMN 1.6** — формальная версия, сентябрь 2026 (по странице OMG).
- **DMN 1.5** — формальная версия, август 2024.
- **DMN 1.7 beta** — beta-версия, сентябрь 2026; для продакшена используйте формальную версию.
- XML namespace и набор элементов зависят от версии; фиксируйте версию в модели и в движке.
- Поддержка FEEL, hit policies и типов данных зависит от движка; проверяйте матрицу совместимости.
