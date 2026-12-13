# ISO/IEC 25010 Reference

> Source: https://www.iso.org/standard/78176.html ; https://quality.arc42.org/standards/iso-25010 ; https://blog.spree.de/2024/01/02/iso-iec-25010-news-from-the-2nd-edition-2023-11/ ; https://wiki.atol.ru/spaces/ITD/pages/5990455691/ (EKAS); `specs/nonfun-req/_template.yaml`
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

ISO/IEC 25010 (SQuaRE — Systems and software Quality Requirements and Evaluation) определяет модель качества продукта: девять характеристик, разбитых на подхарактеристики. Модель служит справочной рамкой для формулирования, измерения и оценки нефункциональных требований (NFR), а также для выбора целей тестирования и критериев приёмки.

Стандарт **не задаёт пороговых значений и метрик**. Он даёт словарь свойств качества; измеримые критерии (метрика, целевое значение, метод измерения, условия) проект определяет сам. EKAS рекомендует связывать каждую значимую характеристику с измеримым критерием, фитнес-функцией или проверкой.

## Основные концепции

### Девять характеристик (ISO/IEC 25010:2023)

| Характеристика | Определение | Подхарактеристики |
|---|---|---|
| Functional Suitability | Степень, в которой продукт предоставляет функции, удовлетворяющие заявленным и подразумеваемым потребностям в заданных условиях | Functional Completeness, Functional Appropriateness, Functional Correctness |
| Performance Efficiency | Производительность относительно количества используемых ресурсов в заданных условиях | Time Behaviour, Capacity, Resource Utilization |
| Compatibility | Способность обмениваться информацией и/или выполнять функции совместно с другими продуктами в общей среде | Co-existence, Interoperability |
| Interaction Capability | Способность быть использованным заданными пользователями для достижения целей с эффективностью, результативностью и удовлетворённостью (ранее Usability) | Appropriateness Recognisability, Learnability, Operability, User Error Protection, User Engagement, Inclusivity, User Assistance, Self-Descriptiveness |
| Reliability | Выполнение заданных функций в заданных условиях в течение заданного периода | Faultlessness, Fault Tolerance, Availability, Recoverability |
| Security | Защита информации и данных так, чтобы доступ соответствовал типам и уровням авторизации | Confidentiality, Integrity, Non-Repudiation, Accountability, Authenticity, Resistance |
| Maintainability | Эффективность и результативность модификации продукта предназначенными сопровождающими | Modularity, Reusability, Analysability, Modifiability |
| Flexibility | Способность адаптироваться к разным или изменяющимся аппаратным, программным, операционным или пользовательским средам (ранее Portability) | Testability, Adaptability, Scalability, Installability, Replaceability |
| Safety | Способность избегать вреда людям, бизнесу, ПО, имуществу или окружающей среде в заданном контексте использования | Operational Constraints, Risk Identification, Fail Safe, Hazard Warning, Safe Integration |

### Изменения редакции 2023 относительно 2011

- Добавлена **Safety** как самостоятельная характеристика (ранее аспекты были рассеяны, в основном в usability).
- **Usability** переименована в **Interaction Capability**.
- **Portability** переименована в **Flexibility**; добавлена **Scalability**.
- **Accessibility** разделена на **Inclusivity** и **User Assistance**.
- **User Interface Aesthetics** заменена на **User Engagement**.
- Добавлена **Self-Descriptiveness**.
- В Security добавлена **Resistance**.
- **Maturity** заменена на **Faultlessness**.

Для проектов, где NFR исторически ссылаются на редакцию 2011, полезно явно указывать редакцию и маппинг терминов:

| 2011 | 2023 |
|---|---|
| Usability | Interaction Capability |
| Portability | Flexibility |
| Maturity | Faultlessness |
| Accessibility (в составе Usability) | Inclusivity + User Assistance |
| UI Aesthetics | User Engagement |

### Quality in use

ISO/IEC 25010:2023 — модель качества **продукта**. Модель качества **в использовании** (effectiveness, efficiency, satisfaction, freedom from risk, context coverage) вынесена в ISO/IEC 25019. Не смешивайте эти модели в одном профиле NFR.

## API / Интерфейс

### Профиль NFR (пример структуры, не нормативная схема)

```yaml
id: REQ-NFR-performance.invoice.issue
characteristic: Performance Efficiency
subcharacteristic: Time Behaviour
metric: p95 response time
target: "<= 2 s"
measurement: load test, 100 RPS, 10 minutes
conditions: production-like environment
status: proposed
traceability:
  - VF-2.1
  - UC-billing.invoice.issue
  - TEST-invoice-latency
```

### Карточка NFR в шаблоне SDD

```markdown
# REQ-NFR-performance.invoice.issue: Время выставления счёта

**Приоритет:** P0
**Класс:** `as is`
**Домен:** billing
**Ключевая функция:** VF-2.1 «Выставление счёта» (vision.md §2.2)
**Источник:** G-1; ограничение §2.7 vision.md

**Описание:**

Система выставляет счёт за время, не превышающее целевое значение
при заданной нагрузке.

**Критерии приёмки:**

- p95 времени ответа ≤ 2 с при 100 RPS в течение 10 минут.
- p99 ≤ 5 с при тех же условиях.

**Статус:** `proposed`
```

### Метрики по характеристикам

| Характеристика | Пример метрики |
|---|---|
| Performance Efficiency | p50/p95/p99 latency, throughput, CPU/memory per request |
| Reliability | availability %, MTBF, MTTR, RTO/RPO |
| Security | число критичных уязвимостей, время до отзыва токена, доля покрытых угроз |
| Maintainability | cyclomatic complexity, change failure rate, lead time for changes |
| Interaction Capability | task success rate, time on task, error rate, SUS |
| Compatibility | число поддерживаемых версий/протоколов, доля успешных интеграционных тестов |
| Flexibility | время развёртывания в новой среде, число поддерживаемых конфигураций |
| Safety | число hazard-сценариев без fail-safe, время перехода в безопасное состояние |

## Паттерны использования

### NFR через характеристику и subcharacteristic

1. Выберите характеристику из модели.
2. Уточните подхарактеристику.
3. Задайте метрику, целевое значение, метод и условия измерения.
4. Свяжите с функцией/UC и тестом.
5. Зафиксируйте статус и владельца.

### Негативный пример

> Система должна быть быстрой и надёжной.

Проблема: нет характеристики, метрики, цели и условий — требование неверифицируемо.

### Позитивный пример

> p95 времени ответа API выставления счёта ≤ 2 с при 100 RPS в течение 10 минут на стенде, эквивалентном production.

## Конфигурация

| Аспект | Правило проекта |
|---|---|
| ID | `REQ-NFR-<area>.<qualifier>.<attribute>` |
| Обязательные поля | приоритет, класс, домен, ключевая функция, источник, описание, критерии приёмки, статус |
| Критерии | метрика + целевое значение + метод проверки |
| Связи | BR, другие NFR, vision/UC, тесты |
| Статусы | `proposed → approved → implemented → verified → deleted` |
| Редакция модели | указывайте 2011 или 2023, если терминология влияет на трактовку |

## Применение в SDD

- `specs/nonfun-req/_template.yaml` — NFR-профиль ISO 25010 + YAML с обязательными метрикой и целевым значением.
- `specs/qa/` — тест-планы и гейты проверяют достижение NFR; фитнес-функции автоматизируют проверки.
- `specs/c4/` и `specs/adr/` — архитектурные решения принимаются под влиянием критичных характеристик.
- EKAS рекомендует ISO 25010 + YAML для quality attributes и связь с измеримыми критериями.

## Лучшие практики

1. **Начинайте с характеристики, а не с прилагательного** — «надёжность» превращается в availability/MTTR.
2. **Одна метрика — один критерий** — не смешивайте latency и throughput в одном пункте.
3. **Указывайте условия измерения** — нагрузка, среда, длительность, профиль данных.
4. **Связывайте NFR с архитектурным решением** — иначе характеристика останется декларацией.
5. **Автоматизируйте проверку** — тест, фитнес-функция, мониторинг.
6. **Приоритизируйте** — не все девять характеристик одинаково критичны.
7. **Фиксируйте редакцию ISO 25010** — термины 2011 и 2023 различаются.
8. **Не подменяйте quality in use качеством продукта** — это разные модели.
9. **Пересматривайте цели** — NFR устаревают вместе с архитектурой.
10. **Избегайте формального списка** — каждая характеристика должна влиять на решение или проверку.

## Типичные ошибки

- «Система должна быть удобной» без метрики и контекста.
- NFR без целевого значения или метода измерения.
- Смешение функционального требования и quality attribute.
- Ссылка на ISO 25010 как на источник порогов (стандарт их не задаёт).
- Дублирование NFR в ADR вместо ссылки на ID.
- Использование терминов 2011 в проекте, который принял редакцию 2023 (и наоборот).
- Quality in use подменяется product quality.
- NFR не связан с тестом или фитнес-функцией.

## Заметки о версиях

- **ISO/IEC 25010:2023** — издание 2, опубликовано 2023-11, 22 страницы; заменяет ISO/IEC 25010:2011.
- **ISO/IEC 25010:2011** — 8 характеристик: functional suitability, performance efficiency, compatibility, usability, reliability, security, maintainability, portability.
- Модель качества в использовании вынесена в **ISO/IEC 25019**; обзор моделей — **ISO/IEC 25002**.
- Серия SQuaRE включает также ISO/IEC 25030 (quality requirements) и ISO/IEC 25040 (evaluation).
