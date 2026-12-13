# OWL 2 + Turtle Reference

> Source: https://www.w3.org/TR/owl2-overview/ ; https://www.w3.org/TR/owl2-primer/ ; https://www.w3.org/TR/turtle/ ; https://wiki.atol.ru/spaces/ITD/pages/5990455691/ (EKAS); `specs/domain/README.md` (knowledge-base)
> Created: 2026-11-21
> Updated: 2026-11-21

## Обзор

OWL 2 — язык онтологий Semantic Web с формально определённой семантикой. Онтология описывает классы, свойства, индивидов и значения данных; OWL 2 онтологии хранятся как Semantic Web документы и чаще всего обмениваются как RDF-документы.

Turtle (Terse RDF Triple Language) — конкретный текстовый синтаксис RDF 1.1, рекомендованный W3C. Он компактно записывает RDF-граф: тройки «субъект — предикат — объект», префиксы, списки, blank nodes и литералы. EKAS выбирает **OWL/RDF/Turtle** как основной формат для предметной области и онтологии (графа знаний); в шаблоне SDD это `specs/domain/ontology.ttl` (опционально).

Важно: RDF/XML — обязательный для поддержки синтаксис OWL 2, Turtle — опциональный, но человекочитаемый и удобный для Git/review. Один и тот же граф можно сериализовать в обоих.

## Основные концепции

### RDF-тройка

RDF-граф состоит из троек:

```turtle
<http://example.org/#spiderman> <http://example.org/rel/enemyOf> <http://example.org/#green-goblin> .
```

Субъект — IRI или blank node; предикат — IRI; объект — IRI, blank node или литерал. Тройка завершается точкой.

### IRI и префиксы

- Абсолютный IRI: `<https://example.com/Person>`.
- Относительный IRI: `<#Person>` — разрешается относительно base IRI.
- Prefixed name: `ex:Person`, где `ex:` связан с IRI директивой.
- `@base`/`@prefix` требуют завершающей точки; SPARQL-формы `BASE`/`PREFIX` — без точки.

```turtle
@base <https://example.com/ont#> .
@prefix owl: <http://www.w3.org/2002/07/owl#> .
@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .
@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .
@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
@prefix ex: <https://example.com/ont#> .
```

`a` в позиции предиката — сокращение для `rdf:type`.

### Списки предикатов и объектов

- `;` повторяет субъект: несколько предикатов для одного субъекта.
- `,` повторяет субъект и предикат: несколько объектов для одного предиката.

```turtle
ex:spiderman
    ex:enemyOf ex:green-goblin ;
    a ex:Person ;
    rdfs:label "Spiderman", "Человек-паук"@ru .
```

### Литералы

- Строка: `"text"`, `'text'`, `"""multi-line"""`, `'''multi-line'''`.
- Языковой тег: `"Человек-паук"@ru`, `"Cette Série"@fr-be`.
- Datatype: `"42"^^xsd:integer`; без datatype и language tag — `xsd:string`.
- Числа: `-5` → `xsd:integer`, `4.2` → `xsd:decimal`, `4.2E9` → `xsd:double`.
- Булевы: `true`, `false` (case-sensitive) → `xsd:boolean`.

### Blank nodes

- Именованный: `_:alice`.
- Анонимный: `[]`.
- Property list: `[ ex:name "Bob" ]` — свежий blank node с предикатами.
- Одинаковый label в документе обозначает один и тот же blank node; разные документы — разные nodes.

### Коллекции

```turtle
ex:team ex:members ( ex:alice ex:bob ex:carol ) .
```

`( ... )` — RDF-коллекция (linked list через `rdf:first`/`rdf:rest`); `()` — `rdf:nil`.

### Комментарии и escapes

`#` до конца строки. Числовые escapes `\uXXXX`, `\UXXXXXXXX`; строковые `\t \b \n \r \f \" \' \\`; reserved-character escapes в local name (`\-`, `\.`, `\:`, ...).

## API / Интерфейс

### Заголовок онтологии

```turtle
ex:ontology
    a owl:Ontology ;
    owl:versionIRI <https://example.com/ont/1.0.0> ;
    owl:imports <https://example.com/other-ont> ;
    rdfs:label "Доменная онтология"@ru ;
    rdfs:comment "Онтология предметной области billing."@ru .
```

### Классы

```turtle
ex:Person a owl:Class .
ex:Woman a owl:Class ;
    rdfs:subClassOf ex:Person .
ex:Person owl:equivalentClass ex:Human .
ex:Woman owl:disjointWith ex:Man .
```

Множественная дизъюнкция:

```turtle
[] a owl:AllDisjointClasses ;
   owl:members ( ex:Father ex:Mother ex:YoungChild ) .
```

### Сложные классы

```turtle
ex:Grandfather
    rdfs:subClassOf [
        a owl:Class ;
        owl:intersectionOf ( ex:Man ex:Parent )
    ] .

ex:ChildlessPerson
    owl:equivalentClass [
        a owl:Class ;
        owl:intersectionOf (
            ex:Person
            [ a owl:Class ; owl:complementOf ex:Parent ]
        )
    ] .

ex:Parent
    owl:equivalentClass [
        a owl:Class ;
        owl:unionOf ( ex:Mother ex:Father )
    ] .
```

### Ограничения свойств

```turtle
ex:Parent
    owl:equivalentClass [
        a owl:Restriction ;
        owl:onProperty ex:hasChild ;
        owl:someValuesFrom ex:Person
    ] .

ex:HappyPerson
    owl:equivalentClass [
        a owl:Class ;
        owl:intersectionOf (
            [ a owl:Restriction ;
              owl:onProperty ex:hasChild ;
              owl:allValuesFrom ex:HappyPerson ]
            [ a owl:Restriction ;
              owl:onProperty ex:hasChild ;
              owl:someValuesFrom ex:HappyPerson ]
        )
    ] .

ex:JohnsChildren
    owl:equivalentClass [
        a owl:Restriction ;
        owl:onProperty ex:hasParent ;
        owl:hasValue ex:John
    ] .
```

Кардинальность:

```turtle
ex:PersonWithTwoChildren
    owl:equivalentClass [
        a owl:Restriction ;
        owl:onProperty ex:hasChild ;
        owl:minCardinality 2
    ] .

ex:PersonWithAtMostThreeChildren
    owl:equivalentClass [
        a owl:Restriction ;
        owl:onProperty ex:hasChild ;
        owl:maxCardinality 3
    ] .
```

Qualified cardinality (OWL 2):

```turtle
ex:PersonWithTwoDaughters
    owl:equivalentClass [
        a owl:Restriction ;
        owl:onProperty ex:hasChild ;
        owl:minQualifiedCardinality 2 ;
        owl:onClass ex:Daughter
    ] .
```

### Свойства

```turtle
ex:hasChild a owl:ObjectProperty ;
    rdfs:domain ex:Person ;
    rdfs:range ex:Person ;
    owl:inverseOf ex:hasParent .

ex:hasSSN a owl:DatatypeProperty ;
    rdfs:domain ex:Person ;
    rdfs:range xsd:string ;
    a owl:FunctionalProperty .

ex:hasAge a owl:DatatypeProperty ;
    rdfs:domain ex:Person ;
    rdfs:range xsd:nonNegativeInteger .
```

Характеристики:

```turtle
ex:hasAncestor a owl:TransitiveProperty .
ex:knows a owl:SymmetricProperty .
ex:parentOf a owl:AsymmetricProperty .
ex:lovesSelf a owl:ReflexiveProperty .
ex:notSelf a owl:IrreflexiveProperty .
```

Иерархия и цепочки:

```turtle
ex:hasFather rdfs:subPropertyOf ex:hasParent .
ex:hasMother rdfs:subPropertyOf ex:hasParent .

ex:hasGrandparent owl:propertyChainAxiom ( ex:hasParent ex:hasParent ) .
ex:hasUncle owl:propertyChainAxiom ( ex:hasFather ex:hasBrother ) .
```

Ключи:

```turtle
ex:Person owl:hasKey ( ex:hasSSN ) .
```

### Индивиды

```turtle
ex:Mary a ex:Person, ex:Woman ;
    ex:hasParent ex:John ;
    ex:hasAge 42 ;
    rdfs:label "Mary"@en .

ex:John ex:hasWife ex:Mary .
ex:John owl:sameAs ex:JohnBrown .
ex:John owl:differentFrom ex:Bill .
```

Негативные утверждения:

```turtle
[] a owl:NegativePropertyAssertion ;
   owl:sourceIndividual ex:Bill ;
   owl:assertionProperty ex:hasWife ;
   owl:targetIndividual ex:Mary .
```

### Аннотации

```turtle
ex:Person
    rdfs:label "Person"@en, "Человек"@ru ;
    rdfs:comment "Класс людей."@ru ;
    owl:versionInfo "1.0.0" .
```

## Паттерны использования

### DDD-онтология проекта

Правила `specs/domain/README.md`:

1. Верхний уровень классифицирует природу связи: `structuralRelation`, `interAggregateRelation`, `contextRelation`, `eventRelation`.
2. Средний уровень — смысловые группы предметной области.
3. Leaf-properties выражают предметный смысл и являются источником правды.
4. Generic properties (`comprises`, `references`) — надсвойства совместимости, выводятся через `rdfs:subPropertyOf`.
5. `rdfs:domain` / `rdfs:range` задаются только на конкретных leaf-properties, не на абстрактных надсвойствах.
6. IRI свойства — English lowerCamelCase; `rdfs:label` / `rdfs:comment` — русские.
7. Корень агрегата помечается `isAggregateRoot true`; члены агрегата маркер не получают.
8. Наличие композиции само по себе не делает класс корнем агрегата — нужен явный маркер.

```turtle
ex:structuralRelation a owl:ObjectProperty .
ex:interAggregateRelation rdfs:subPropertyOf ex:structuralRelation .
ex:comprises rdfs:subPropertyOf ex:structuralRelation .

ex:orderContainsLine
    a owl:ObjectProperty ;
    rdfs:subPropertyOf ex:comprises ;
    rdfs:domain ex:Order ;
    rdfs:range ex:OrderLine .

ex:Order a owl:Class ;
    ex:isAggregateRoot true .
```

### Связь с контрактами и событиями

- Доменные события — `owl:Class` или индивиды с `rdfs:label`; внешние представления (`order.placed`) — отдельные аннотации/свойства.
- Контракты ссылаются на классы онтологии по IRI; не дублируйте структуру сообщений в OWL.

## Конфигурация

| Аспект | Правило |
|---|---|
| Файл | `*.ttl`, UTF-8 |
| Media type | `text/turtle` |
| Префиксы | стандартные `owl:`, `rdf:`, `rdfs:`, `xsd:` + доменный |
| `@prefix` | с завершающей точкой |
| Базовый IRI | `@base` или `owl:versionIRI` |
| Именование IRI | lowerCamelCase для свойств, PascalCase для классов |
| Метки | `rdfs:label`/`rdfs:comment` на русском |
| Версия | `owl:versionIRI` + `owl:versionInfo` |
| Валидация | SHACL/SPARQL — отдельный слой, не часть OWL |

## Применение в SDD

- `specs/domain/ontology.ttl` — опциональная OWL-онтология в Turtle.
- `specs/domain/domain-model.puml` и `domain-events.yaml` — структурная и событийная модели; онтология формализует семантику, не заменяет их.
- `specs/contracts/` — контракты ссылаются на доменные классы; OWL не дублирует схемы сообщений.
- EKAS: OWL/RDF/Turtle — основной формат для предметной области и онтологии; высокий порог входа, требуется согласованная онтология, правила идентификации, SPARQL/SHACL.
- EKAS не вводит RDF как обязательный формат авторинга: сначала LLM Wiki и типизированные связи, RDF — интеграционное представление при реальных задачах семантического поиска.

## Лучшие практики

1. **Один IRI — одна сущность** — не переиспользуйте IRI для разных понятий.
2. **Явно объявляйте классы и свойства** (`a owl:Class`, `a owl:ObjectProperty`) — это улучшает диагностику и совместимость инструментов.
3. **Разделяйте TBox и ABox** — схему онтологии и индивидов; не смешивайте в одном файле без необходимости.
4. **Держите leaf-properties источником правды** — надсвойства только для совместимости.
5. **Ставьте `rdfs:domain`/`rdfs:range` на конкретные свойства** — они делают выводы, а не валидацию.
6. **Помечайте корень агрегата явно** — `isAggregateRoot true`.
7. **Версионируйте онтологию** — `owl:versionIRI`, `owl:versionInfo`.
8. **Проверяйте профиль** — EL/QL/RL накладывают синтаксические ограничения.
9. **Используйте reasoner в CI** — проверка консистентности и выводов.
10. **Не превращайте онтологию в свалку** — только понятия, которые нужны для выводов и интеграции.

## Типичные ошибки

- Забыта точка после `@prefix`/`@base`.
- `,` и `;` перепутаны: `,` повторяет предикат, `;` — субъект.
- Blank node `[]` в разных местах считается разными узлами; для идентичности нужен label.
- `rdfs:domain`/`rdfs:range` воспринимаются как ограничения валидации; в OWL это аксиомы вывода.
- Open World Assumption: отсутствие утверждения не означает ложь.
- Нарушение OWL 2 DL global restrictions: транзитивное свойство в cardinality restriction, неsimple role в `someValuesFrom`.
- Punning без необходимости: один IRI как класс и индивид допустим не во всех профилях.
- `owl:sameAs` используется для «похожих» сущностей, а не для идентичных.
- Дублирование структуры JSON-контракта в OWL.
- Отсутствие объявлений свойств — инструменты не видят онтологию.

## Заметки о версиях

- **OWL 2** — W3C Recommendation, 11 December 2012 (Second Edition). Профили: OWL 2 EL, OWL 2 QL, OWL 2 RL.
- **RDF 1.1 Turtle** — W3C Recommendation, 25 February 2014. Media type `text/turtle`; расширение файла `.ttl`.
- OWL 2 DL использует Direct Semantics (SROIQ); OWL 2 Full — RDF-Based Semantics. Correspondence theorem связывает две семантики.
- RDF/XML обязателен для всех conformant OWL 2 tools; Turtle, OWL/XML, Manchester и Functional Syntax — опциональные синтаксисы.
