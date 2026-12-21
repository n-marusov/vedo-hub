# Отчёт по Telegram-чату «Онтологии» (экспорт 2026-12-19)

**Источник:** `Telegram Desktop/ChatExport_2026-12-19/messages.html` … `messages13.html`
**Период:** 05.03.2019 — 18.12.2026
**Назначение:** сводка полезных ссылок, классификация практических сообщений и рекомендации для `vedo-hub`.

---

## 1. Сводка по экспорту

| Показатель | Значение |
|---|---:|
| Сообщений | 12 441 |
| Авторов | 196 |
| Сообщений со ссылками | 2 193 |
| Уникальных внешних ссылок | 1 821 |
| Доменов | 712 |
| Пик активности | 2025 — 4 627 сообщений; 2026 — 1 574 |

Большая часть трафика — философия онтологии, AGI-семинары Aigents/AGIRussia и личные дискуссии. Практическое ядро:

- редакторы онтологий: Onto/Ontonet, Boldsea, Architeezy, Webstructor, Protégé/WebProtégé, viete.io;
- графовые хранилища: Neo4j, GraphDB, Jena, RDFox, Stardog, QLever, Tentris;
- LLM + Knowledge Graph: GraphRAG/KAG, извлечение RDF из текста, MCP-серверы;
- визуализация: стили/легенды, ручной layout, RDF → DOT/LaTeX;
- версионирование, темпоральность и совместное редактирование.

### Частые домены

| Домен | Упоминаний |
|---|---:|
| youtube.com | 159 |
| github.com | 157 |
| aigents.timepad.ru | 112 |
| arxiv.org | 67 |
| habr.com | 62 |
| ontologforum.com | 35 |
| w3.org | 34 |
| researchgate.net | 33 |
| schema.org | 13 |

---

## 2. Классификация полезных сообщений

Подсчёт выполнен по ключевым словам; категории пересекаются.

| Категория | Сообщений | Содержание | Примеры |
|---|---:|---|---|
| Инструменты и редакторы онтологий | ~377 | Protégé/WebProtégé, Ontodia, Gra.fo, viete.io, Webstructor, Ontonet, Boldsea, Cognito, Architeezy, tabtree, OWLGrEd, Eddy | `#14225`, `#14242–14247`, `#11372`, `#7889`, `#7904` |
| Стандарты, методология, обучение | ~861 | OWL/RDF/SPARQL/SHACL, OWL-Time, OBO Foundry, BFO/ISO, Ontology Design Patterns, обзоры, курсы, ризонеры | `#5575`, `#6021`, `#6525`, `#10087`, `#14933` |
| LLM / GraphRAG / извлечение знаний | ~357 | LLM-извлечение RDF, GraphRAG/KAG, MCP, LLM как интерфейс к формальной онтологии | `#15904–15921`, `#14535–14546`, `#15728`, `#11372` |
| Визуализация | ~123 | Стили по классам, ручное закрепление layout, RDF→dot/LaTeX, yFiles, RDF-grapher, двусторонняя правка | `#7333`, `#6728–6753`, `#10987`, `#11024–11031` |
| Версионирование, коллаборация, темпоральность | ~102 | Timestamping, прослеживаемость, конфликты параллельной записи, event sourcing/dataflow | `#8237`, `#9156–9157`, `#14995`, `#14999` |
| Графовые БД и хранилища | ~65 | Neo4j vs RDF-хранилища, neosemantics, Jena, GraphDB, RDFox, Stardog, QLever, Tentris, TimescaleDB | `#10654–10679`, `#8256–8259`, `#15971`, `#16536` |
| Данные, качество, alignment | ~49 | Дедупликация, разрыв терминов, Ontology Alignment, SHACL-валидация, OpenMetadata | `#11989`, `#12004`, `#14546`, `#10692` |
| События и сообщество | ~408 | Семинары AGIRussia, ЗОНТ, AGI-конференции, воркшопы | `#9235`, `#9257`, `#15431`, `#16666` |
| Философия/теория (фон) | ~716 | Онтология как философская дисциплина, сознание, эпистемология | — |
| Флуд/служебное/офтоп | ~657 | Banofbot, приветствия, реакции | — |

### Ключевые практические сообщения

| ID | Дата | Автор | Суть |
|---|---|---|---|
| `#14225`, `#14242–14251` | 18–19.01.2026 | Architeezy | Моделер с версионированием, доступом, co-editing, конструктором нотаций, MCP/API; одна модель синхронно редактируется в дереве, диаграмме, таблице, тексте и форме свойств |
| `#11372` | 25.07.2025 | Artem Varkulevich | Onto MCP-сервер: доступ LLM/IDE к пространствам онтологий через OAuth + MCP, Docker, HTTP/STDIO |
| `#15728` | 24.08.2026 | Artem Varkulevich | Эксперимент: 4 LLM через MCP работают с одной структурированной моделью знания и сохраняют общую предметную рамку |
| `#15904–15921` | 16–17.10.2026 | Nick, Anton Kolonin | RAGU, двухстадийное извлечение RDF из текста с проверкой соответствия исходнику; ограничения локальных LLM; Pullenti как альтернатива |
| `#15971` | 20.10.2026 | Lone Geek | Observability Ontology на RDF + OWL + SHACL + SPARQL; собственный RDF-quad-store QuipuDB на Rust/redb |
| `#14535`, `#14546` | 07.03.2026 | Nevod1212 | «Онтология — якорь»: reasoner (HermiT/Pellet) + SHACL проверяют консистентность, LLM — мягкий интерфейс/транслятор; проблема Ontology Alignment и дрейфа графа |
| `#8237`, `#9156–9157`, `#14995`, `#14999` | 2025–2026 | Alexey Neznanov, Nevod1212, Boldachev | Timestamping с первого дня; `is-origin-of`; конфликты параллельных агентов; гранулярные подписки; dataflow/event-подход |
| `#7333` | 02.11.2024 | Dm | Требования к визуализации: легенда/цвета по классам, ручная доводка layout без перестройки при изменении данных, свойства по клику, правка связей на графе |
| `#7904`, `#5084` | 2024–2025 | peter speter | Боль пользователей Protégé: неудобное дерево и переключение вкладок; запрос на модульность больших RDF-файлов |
| `#10654–10679` | 20.04.2025 | Alexey Neznanov | Protégé плохо интегрируется по API; Neo4j без RDF-слоя слаб для онтологического вывода; рекомендации — Jena/neosemantics, GraphDB, RDFox, AllegroGraph, Stardog, Neptune, QLever, Tentris |
| `#16273` | 17.11.2026 | Lone Geek | Sutra-OS (open-source ontology platform) + статья Palantir «Ontology-Oriented Software Development» |
| `#16536` | 01.12.2026 | Anton Kolonin | Neo4j Relate — встраиваемая графовая БД для локальной памяти AI-агентов |
| `#14932`, `#15431` | июнь 2026 | Игорь Мартынов, Anton Kolonin | Доклад Ontohub «Практические аспекты применения онтологий в ИИ-приложениях» и критика подхода |

---

## 3. Полезные ссылки

### 3.1. Редакторы и платформы онтологий

- [Protégé](https://protege.stanford.edu/)
- [WebProtégé](https://protege.stanford.edu/software.php#web-protege)
- [Ontodia](http://ontodia.org/) — просмотр и визуализация графовых данных
- [Gra.fo](https://gra.fo) — визуальный совместный real-time редактор онтологий/схем KG
- [viete.io](https://viete.io) — простой редактор онтологий
- [Webstructor](http://webstructor.net/)
- [ORL docs](http://webstructor.net/docs/orl/index.html)
- [Onto / Ontonet](https://ontonet.ru/)
- [Ontonet: техстек](https://ontonet.ru/info)
- [Ontonet: методология](https://ontonet.ru/methodology)
- [Onto MCP server](https://github.com/hope4b/mcp)
- [Boldsea](https://boldsea.io/)
- [Boldsea: статья 2025](https://arxiv.org/abs/2509.09775)
- [Boldsea: статья 2026](https://arxiv.org/abs/2601.07964)
- [Boldsea: семинар/суммаризация](https://github.com/agirussia/agirussia.github.io/blob/main/workshops/2025/28_February_2025_Boldsea_event_driven_semantic_modeling_Alexander.md)
- [Cognito](https://cognito.one/)
- [Cognito app](https://app.cognito.one)
- [Architeezy](https://about.architeezy.com/ru/)
- [Architeezy: метамодель EPC](https://architeezy.com/metamodel/epc/dev/epc)
- [Architeezy: демо](https://rutube.ru/video/f387fa48540bb25370f390311f7ad4ff/)
- [Architeezy: статья 1](https://habr.com/ru/companies/architeezy/articles/953642/)
- [Architeezy: статья 2](https://habr.com/ru/companies/architeezy/articles/976346/)
- [tabtree DSL](https://codeberg.org/prozion/tabtree)
- [Сравнение DSL для онтологий](https://codeberg.org/prozion/ontology-domain-specific-languages)
- [OWLGrEd](http://owlgred.lumii.lv/)
- [Eddy](https://github.com/obdasystems/eddy)
- [onto4all](https://onto4all.com/en)
- [PoolParty GraphViews](https://www.poolparty.biz/poolparty-graphviews)
- [Stardog Explorer](https://www.stardog.com/explorer/)
- [SemanticBPM](https://github.com/bpmbpm/SemanticBPM)
- [rdf-grapher](https://github.com/bpmbpm/rdf-grapher)
- [Sutra-OS](https://github.com/0nelight/sutra-os)
- [Palantir Foundry Ontology](https://www.palantir.com/docs/foundry/ontology/overview)
- [Palantir: core concepts](https://www.palantir.com/docs/foundry/ontology/core-concepts)
- [Palantir: Ontology-Oriented Software Development](https://blog.palantir.com/ontology-oriented-software-development-68d7353fdb12)

### 3.2. Графовые БД, хранилища, запросы

- [GraphDB ontology docs](https://graphdb.ontotext.com/documentation/11.5/ontologies.html)
- [Apache Jena](https://jena.apache.org/)
- [Neo4j: GQL standard](https://neo4j.com/blog/gql-international-standard/)
- [Neo4j Relate](https://relatedb.ai/) — встраиваемая графовая БД для AI-агентов
- [Trinidata](https://trinidata.ru/)
- [Trinidata: Data Quality PDF](https://trinidata.ru/files/DataQuality.pdf)
- [OpenMetadata](https://github.com/open-metadata/OpenMetadata)
- [DB-Engines: time series DBMS](https://db-engines.com/en/ranking/time+series+dbms)
- [Timescale/Citus](https://www.citusdata.com)
- [LinksPlatform: PostgreSQL vs Doublets benchmark](https://github.com/linksplatform/Comparisons.PostgreSQLVSDoublets)

В чате также упоминались как альтернативы Neo4j: **RDFox, AllegroGraph, Stardog, Amazon Neptune, QLever, Tentris** (`#10677`).

### 3.3. LLM + онтологии / извлечение знаний

- [Microsoft GraphRAG](https://github.com/microsoft/graphrag)
- [LlamaIndex PropertyGraphIndex](https://www.llamaindex.ai/blog/introducing-the-property-graph-index-a-powerful-new-way-to-build-knowledge-graphs-with-llms)
- [Neo4j LLM Graph Builder](https://llm-graph-builder.neo4jlabs.com/)
- [Graphiti (Zep)](https://github.com/getzep/graphiti)
- [RAGU](https://github.com/RaguTeam/RAGU)
- [RAGU: arXiv:2604.20795](https://arxiv.org/abs/2604.20795)
- [Ontohub: практические аспекты применения онтологий в ИИ (расшифровка)](https://github.com/agirussia/agirussia.github.io/blob/main/workshops/2026/June_4_2026_Practical_Aspects_of_Using_Ontologies_in_AI_Applications.md)
- [Pullenti Demo: NER](https://www.pullenti.ru/Demo?process=ner&num=3)
- [Onto MCP server](https://github.com/hope4b/mcp)
- [«Как я учил ChatGPT» — Boldachev](https://habr.com/ru/articles/715492/)
- [KAG — альтернатива RAG для доменных знаний](https://ai.plainenglish.io/kag-a-better-alternative-to-rag-for-domain-specific-knowledge-applications-046054bedde1)
- [Converting unstructured data into a knowledge graph](https://levelup.gitconnected.com/converting-unstructured-data-into-a-knowledge-graph-using-an-end-to-end-pipeline-552a508045f9)
- [deep-assistant/hive-mind](https://github.com/deep-assistant/hive-mind)

### 3.4. Стандарты, методология, обучение

- [OWL 2 Primer](https://www.w3.org/TR/owl2-primer/)
- [OWL 2 Syntax](https://www.w3.org/TR/owl2-syntax/)
- [OWL 2 Quick Reference](https://www.w3.org/TR/2012/REC-owl2-quick-reference-20121211/)
- [SHACL Examples](https://www.w3.org/wiki/SHACL/Examples)
- [SHACL 1.2 Rules](https://www.w3.org/TR/shacl12-rules/)
- [RDF 1.2 Concepts](https://www.w3.org/TR/rdf12-concepts/)
- [OWL-Time](https://www.w3.org/TR/owl-time/)
- [Ontology Development 101](https://protege.stanford.edu/publications/ontology_development/ontology101.pdf)
- [Maria Keet — An Introduction to Ontology Engineering](https://people.cs.uct.ac.za/~mkeet/OEbook/)
- [Ontology Design Patterns](http://ontologydesignpatterns.org/wiki/Main_Page)
- [OBO Foundry Principles](https://obofoundry.org/principles/fp-000-summary.html)
- [OBO Foundry](https://obofoundry.org/)
- [ISO 21838 / BFO](https://www.iso.org/ru/standard/74572.html)
- [Building Ontologies with BFO](https://mitpress.mit.edu/9780262527811/building-ontologies-with-basic-formal-ontology/)
- [BFO GitHub](https://github.com/bfo-ontology/)
- [Ontology Integration Survey](https://hal.science/hal-03136348v1/file/Onto_Integration_Survey_extended.pdf)
- [Foundational Ontologies meet Ontology Matching](https://www.semantic-web-journal.net/system/files/swj2520.pdf)
- [awesome-ontology](https://github.com/ozekik/awesome-ontology)
- [OWL Reasoners List](http://owl.cs.manchester.ac.uk/tools/list-of-reasoners/)
- [OWL complexity: Horrocks slides](https://www.cs.ox.ac.uk/people/ian.horrocks/Seminars/download/Horrocks_Ian_pt1.pdf)
- [Ontolog Forum: Ontology (IT)](https://ontologforum.com/index.php/Ontology(IT))
- [HPI Open Course: Knowledge Graphs](https://open.hpi.de/courses/knowledgegraphs2020/)
- [PoolParty Knowledge Graph Cookbook](https://www.poolparty.biz/wp-content/uploads/2020/04/the-knowledge-graph-cookbook.pdf)
- [Practical Guide to Building OWL Ontologies Using Protégé 5.5](https://www.researchgate.net/publication/351037551_A_Practical_Guide_to_Building_OWL_Ontologies_Using_Protege_55_and_Plugins)
- [Ontology Talks (Barry Smith)](https://www.ontologytalks.org/)

### 3.5. Визуализация и графические форматы

- [yWorks: visualizing an ontology](https://www.yworks.com/use-case/visualizing-an-ontology)
- [yFiles Data Explorer](https://www.yworks.com/products/yfiles/demos?search=use+cases&demo=app-data-explorer)
- [RDF Grapher (ldf.fi)](https://www.ldf.fi/service/rdf-grapher)
- [issemantic RDF Visualizer](https://issemantic.net/rdf-visualizer)
- [RDF Playground](https://rdfplayground.dcc.uchile.cl/)
- [rdf2dot](https://github.com/hannibalhh/rdf2dot)
- [rdflib rdf2dot](https://rdflib.readthedocs.io/en/stable/_modules/rdflib/tools/rdf2dot.html)
- [owl4latex](https://github.com/costezki/owl4latex)
- [Habr: идея редактора/легенды для RDF-визуализации](https://habr.com/ru/articles/828266/)

### 3.6. Сообщество и материалы семинаров

- [AGIRussia workshops](https://agirussia.org/workshops.html)
- [Список семинаров и расшифровок](https://github.com/agirussia/agirussia.github.io/blob/main/workshops.md)
- [Ресурсы по онтологиям AGIRussia](https://agirussia.org/ontology/)
- [YouTube-канал сибирских семинаров](https://www.youtube.com/siberai)

---

## 4. Что можно взять для `vedo-hub`

VEDO Core — облачный редактор онтологий (Vue 3 + Vue Flow, Go API Gateway, Rust ontology/versioning, Python document-extractor, Neo4j + PostgreSQL, WebSocket, GraphQL/REST).

| Идея из чата | Происхождение идеи | Куда в VEDO | Что сделать |
|---|---|---|---|
| Синхронные представления одной модели: дерево, граф, таблица, форма свойств, текст/DSL обновляются одновременно | [Architeezy](https://about.architeezy.com/ru/), [Gra.fo](https://gra.fo) | `apps/services/frontend`, ontology-service | Режим «дерево + граф + свойства + таблица» с единым стором; двустороннее редактирование |
| Гибридный редактор для сложных онтологий: в графе неудобны строгие иерархии, в дереве — cross-links и мультинаследование | Частная идея из чата; ср. [Architeezy](https://about.architeezy.com/ru/), [Protégé](https://protege.stanford.edu/) | frontend / Vue Flow | Split-view «дерево наследования + граф связей», синхронизация выделения и фокуса |
| Layout и стили как данные: легенда/цвет/форма по классу, ручная доводка расположения, сохранение геометрии при изменении данных | [yWorks Ontology Visualization](https://www.yworks.com/use-case/visualizing-an-ontology), [RDF Grapher](https://www.ldf.fi/service/rdf-grapher), [Habr: RDF-редактор](https://habr.com/ru/articles/828266/) | frontend + ontology-service | Вынести layout и visual mapping в JSON-слой; хранить закреплённые координаты; при изменении триплетов двигать только затронутые узлы; JSON Schema для стилей |
| Единый репозиторий с версионированием, доступом и co-editing | [Architeezy](https://about.architeezy.com/ru/), [Gra.fo](https://gra.fo), [Onto / Ontonet](https://ontonet.ru/) | versioning-service, commenting-service | Semantic diff, branch/merge модулей, история на уровне объекта, атрибуция «кто/когда/из какого источника» |
| Конфликты и гранулярные подписки | Частная идея из чата; ср. [Boldsea](https://boldsea.io/), [Sutra-OS](https://github.com/0nelight/sutra-os) | versioning-service, WebSocket | Перейти от простых блокировок к операционному журналу/event sourcing; версионировать каждую операцию; публиковать изменения только затронутых узлов; хранить provenance |
| Timestamping с первого дня | [OWL-Time](https://www.w3.org/TR/owl-time/), [RDF 1.2 Concepts](https://www.w3.org/TR/rdf12-concepts/), [Temporenc](https://temporenc.org) | PostgreSQL/JSONB, versioning-service | Системное время каждого изменения + валидное время утверждения (`valid_from`/`valid_to`); экспорт в OWL-Time/Temporenc при необходимости |
| SHACL + reasoner как гейт качества | [SHACL 1.2 Rules](https://www.w3.org/TR/shacl12-rules/), [GraphDB](https://graphdb.ontotext.com/documentation/11.5/ontologies.html), [OWL Reasoners List](http://owl.cs.manchester.ac.uk/tools/list-of-reasoners/) | ontology-service + CI/QA | SHACL-шейпы на коммит/MR, проверка консистентности OWL-ризонером, отчёт в UI; блокировать merge при логических конфликтах |
| LLM как мягкий интерфейс, а не источник истины | [Onto MCP](https://github.com/hope4b/mcp), [Palantir Foundry Ontology](https://www.palantir.com/docs/foundry/ontology/overview), [RAGU](https://github.com/RaguTeam/RAGU) | document-extractor, ai-orchestration-service | LLM предлагает кандидаты; финал проходит через SHACL/reasoner и human review. Добавить MCP-сервер к VEDO: read-only + отдельные write-инструменты с подтверждением |
| Двухстадийное извлечение из документов | [RAGU](https://github.com/RaguTeam/RAGU), [Pullenti](https://www.pullenti.ru/Demo?process=ner&num=3), [Neo4j LLM Graph Builder](https://llm-graph-builder.neo4jlabs.com/) | document-extractor | Дешёвая модель/правила извлекают сущности и связи, затем валидация по исходному тексту и онтологии (confidence, evidence span); дедупликация и entity linking; поддержка локальных моделей; для русского — Pullenti |
| Provenance извлечения | Частная идея из чата; ср. [Sutra-OS](https://github.com/0nelight/sutra-os), [PROV-O](https://www.w3.org/TR/prov-o/), [RDF 1.2 Concepts](https://www.w3.org/TR/rdf12-concepts/) | ontology-service / versioning | Каждый извлечённый факт несёт `source_document`, `span`, `model`, `prompt_version`, `confidence`; UI «откуда это знание» и откат/оспорить |
| Импорт/экспорт и интероп | [Architeezy](https://about.architeezy.com/ru/), [Onto / Ontonet](https://ontonet.ru/), [W3C RDF 1.2](https://www.w3.org/TR/rdf12-concepts/) | ontology-service, publisher-service | К OWL/Turtle/RDF/XML добавить TriG/named graphs, JSON-LD, JSON/XMI; RML-маппинги; стабильные короткие IRIs/labels; SPARQL-эндпоинт для опубликованных онтологий |
| Графовое хранилище: пересмотреть роль Neo4j | [GraphDB](https://graphdb.ontotext.com/documentation/11.5/ontologies.html), [Apache Jena](https://jena.apache.org/), [Neo4j Relate](https://relatedb.ai/) | ontology-service | Neo4j хорош для UI-навигации/LPG, но слаб для OWL-вывода и темпоральности. Добавить слой native RDF (Jena + neosemantics / GraphDB / QLever / Oxigraph) либо держать канонический RDF в versioning-service и синхронизировать проекцию в Neo4j. Для встраиваемой памяти агентов — Neo4j Relate / QuipuDB-подобный Rust-вариант |
| Модульность больших онтологий | Частная идея из чата; ср. [Onto / Ontonet](https://ontonet.ru/), [tabtree](https://codeberg.org/prozion/tabtree) | ontology-service, versioning | Git-подобные submodules: модуль — отдельный `Project` (1:1 `Ontology`), импортирующий проект хранит tracked-манифест и pin на commit модуля в коммите; коммит суперпроекта = lock; обновление pin — только через MR; рекурсивная материализация import closure и ленивая загрузка (подробнее — раздел «Модульность через git-подобные submodules»). Для внутренних модулей возможен monorepo-режим на named graphs |
| Онбординг и методология | [Ontology Development 101](https://protege.stanford.edu/publications/ontology_development/ontology101.pdf), [Keet OEbook](https://people.cs.uct.ac.za/~mkeet/OEbook/), [OBO Foundry Principles](https://obofoundry.org/principles/fp-000-summary.html), [BFO](https://github.com/bfo-ontology/) | frontend / docs | Шаблоны онтологий, competency questions, подсказки по OBO/BFO-принципам, мастер «онтология за 5 шагов» |
| Экспорт визуализации | [owl4latex](https://github.com/costezki/owl4latex), [rdf2dot](https://github.com/hannibalhh/rdf2dot), [yWorks](https://www.yworks.com/use-case/visualizing-an-ontology) | frontend / publisher | Экспорт текущего графа в DOT/SVG/LaTeX (owl4latex), сохранение layout, публикация статической диаграммы |

### Модульность через git-подобные submodules

Для крупных онтологий используется модель, идеологически совпадающая с git submodules: модуль — отдельный репозиторий, а импортирующий проект фиксирует его версию в коммите. Словарь и операции остаются git-привычными, чтобы снизить порог входа для разработчиков.

| Git submodule | VEDO-аналог |
|---|---|
| Отдельный репозиторий модуля со своей историей и ветками | Отдельный `Project` с 1:1 `Ontology`, своими ветками, MR, ролями и visibility |
| `.gitmodules` (`path`, `url`, опционально `branch`) | Tracked-манифест модулей в репозитории импортирующего проекта |
| Gitlink в tree коммита (`path → commit_sha`) | Pin модуля в коммите/дельте импортирующего проекта; отдельный lockfile не нужен — коммит суперпроекта сам является lock |
| `git submodule update --init --recursive` | Рекурсивная материализация import closure по pins; кэш по immutable `(project_id, commit_sha)` |
| `git submodule update --remote` | Явный bump pin до ветки, указанной в манифесте, затем commit → MR |
| Detached HEAD: модуль на pinned SHA, правки — в своём репозитории | В контексте импортирующего проекта модуль доступен только на чтение; правки — в `Project` модуля (согласовано с write-path invariant) |
| `git clone --recurse-submodules` и загрузка по требованию | Ленивая загрузка: сначала корень и метаданные pins, содержимое модуля — по раскрытию |
| Конфликт двух веток, обновивших gitlink по-разному | Конфликт pin в MR: выбор old/new/конкретного SHA |
| `git archive --recurse-submodules` | Экспорт с inline closure или с `owl:imports` на версионированный IRI |
| Форк сохраняет ссылки на upstream-модули | Форк наследует манифест и pins; смена источника — только через MR |

Ограничения и сознательные отличия от Git:

- **Диамант с разными commit одного модуля** семантически неоднозначен (онтология идентифицируется IRI, а не путём) — ошибка на MR-гейте.
- **Циклы** `A → B → A` обнаруживаются при резолве closure.
- **Атомарность:** как и в Git, изменение модуля и потребителя — два независимых MR; атомарное изменение возможно только в monorepo-режиме (named graphs внутри одного `Project`).
- **Доступ:** для резолва нужны права чтения на `Project` модуля; при их отсутствии показывается git-подобный статус, а не скрытая копия.
- **Provenance:** импортированные в Neo4j триплеты сохраняют `source_project`, `source_commit`, `module_path`.

### Проблемы, которые решают предложения

| Проблема | Как проявляется | Какие предложения решают | Как проверить эффект |
|---|---|---|---|
| Разрозненные представления модели | Дерево, граф, таблица, форма и DSL показывают разные срезы; пользователь теряет контекст при переключении | Синхронные представления; гибридный редактор «дерево + граф» | Время на поиск и правку связи; число переключений между экранами; доля задач без потери контекста |
| Низкая удобность классических редакторов | В Protégé неудобное дерево и отдельные вкладки для связей; сложно редактировать связи напрямую | Гибридный редактор; свойства по клику; правка связей на графе | Время выполнения типовой задачи; количество ошибок при редактировании |
| Граф превращается в «спагетти» | Автоматический layout нечитаем, легенды нет, изменение данных ломает расположение | Layout и стили как данные; ручное закрепление координат; стили по классам | Стабильность layout после правок; время понимания диаграммы; число ручных перестроек |
| Недоверие к LLM-извлечению | Сущности рвутся, связи выдумываются, непонятно, откуда взят факт | Двухстадийное извлечение; confidence и evidence span; provenance; human review; SHACL/reasoner | Precision/recall извлечения; доля фактов с доказательством; время ревью; число откатов |
| Зависимость от конкретной LLM | Разные модели по-разному трактуют термины и восстанавливают контекст | Онтология как якорь; MCP-сервер; структурированная модель знания | Согласованность ответов разных моделей; доля запросов, где сохранена предметная рамка |
| Противоречия и ошибки всплывают поздно | Невалидные аксиомы попадают в основную ветку, merge ломает онтологию | SHACL + reasoner как гейт качества; валидация на коммит/MR | Число дефектов, пойманных до merge; доля отклонённых MR; время исправления |
| Конфликты при параллельной работе | Блокировки узлов мешают, одновременные правки теряются, нет полного аудита | Операционный журнал/event sourcing; гранулярные подписки; разрешение конфликтов; provenance | Потерянные изменения; задержка синхронизации; полнота аудита |
| Непонятна история изменения и источник факта | Нельзя ответить «кто, когда и почему изменил», откатить конкретное утверждение | Timestamping; `valid_from`/`valid_to`; semantic diff; provenance | Время ответа на вопрос об источнике; время отката; доля изменений с атрибуцией |
| Большие онтологии сложно сопровождать | Всё в одном файле, тяжёлая загрузка, огромные diff, конфликтующие ветки | Git-подобные submodules (`Project`-модули + pin на commit); отдельные branch/merge модулей; ленивая загрузка; monorepo на named graphs для внутренних модулей; пересмотр графового хранилища | Время загрузки; размер diff; время merge; число конфликтов; время резолва import closure |
| Закрытость и слабый интероп | Данные заперты в одном формате; внешние потребители не могут получить SPARQL/JSON-LD | Импорт/экспорт; TriG/named graphs; JSON-LD/XMI; RML; SPARQL-эндпоинт | Успешный round-trip; время подключения внешнего потребителя |
| Высокий порог входа | Новичок не знает OWL, BFO и методологию, бросает редактор | Онбординг; шаблоны; competency questions; подсказки OBO/BFO | Время до первой валидной онтологии; drop-off на онбординге |
| Онтология недоступна LLM/IDE/агентам | Интеграция требует кастомного кода под каждого клиента | MCP-сервер; контролируемые write-инструменты | Время интеграции; число подключённых клиентов; доля изменений через подтверждение |
| Визуализацию нельзя перенести в документацию | Граф живёт только в UI, нет пригодного экспорта | Экспорт DOT/SVG/LaTeX; сохранение layout | Успешность экспорта; время подготовки диаграммы для документа |
| Neo4j не покрывает OWL-вывод, SPARQL и темпоральность | Для reasoning и сложных запросов нужен отдельный слой; миграция рискованна | RDF-слой рядом с Neo4j или канонический RDF в versioning-service; бенчмарк альтернатив | Задержка reasoning/SPARQL; стоимость миграции; результаты бенчмарка на 1 млн аксиом |

### User Journey по предложениям

**Роли:** инженер по онтологиям (основной автор), эксперт-ревьюер, коллега по совместному редактированию, внешний потребитель (API/SPARQL/LLM через MCP).

**Сценарий:** от первого входа до публикации и использования онтологии.

| Шаг | Действия пользователя | Что делает система | Задействованные предложения | Результат |
|---|---|---|---|---|
| 1. Онбординг | Выбирает шаблон или стартовую онтологию, отвечает на competency questions | Показывает мастер, подсказки по OBO/BFO, примеры классов и связей | Онбординг и методология | Первая валидная структура без чтения всего OWL-стека |
| 2. Черновое моделирование | Создаёт классы и связи в дереве, графе, таблице, форме или DSL | Синхронно обновляет все представления; показывает свойства по клику; сохраняет layout | Синхронные представления; гибридный редактор; layout и стили как данные | Модель растёт без переключения между несвязанными экранами |
| 3. Импорт и подключение данных | Загружает OWL/Turtle/TriG/JSON-LD, при необходимости настраивает RML-маппинг | Нормализует IRIs, показывает diff импорта, сохраняет named graphs | Импорт/экспорт и интероп | Внешние данные входят в модель предсказуемо |
| 4. Извлечение знаний из документа | Загружает PDF/текст, выбирает домен и порог confidence | Дешёвая модель/правила извлекают кандидатов, затем проверяет их по тексту и онтологии; показывает evidence span | Двухстадийное извлечение; LLM как мягкий интерфейс; provenance | Пользователь видит не «магию», а проверяемые кандидаты с источником |
| 5. Ревью кандидатов | Подтверждает, исправляет или отклоняет сущности и связи | Фиксирует решение, сохраняет `source_document`, `span`, `model`, `prompt_version`, `confidence` | Provenance извлечения; human review | В онтологию попадают только принятые факты |
| 6. Валидация и коммит | Запускает проверку и создаёт коммит | Прогоняет SHACL-шейпы и reasoner, показывает ошибки и конфликты, блокирует коммит при нарушениях | SHACL + reasoner как гейт качества; timestamping | Коммит консистентен и имеет системное и валидное время |
| 7. Совместная работа | Несколько пользователей одновременно правят разные части модели | Ведёт операционный журнал, рассылает гранулярные обновления, разрешает конфликты, показывает историю объекта | Конфликты и гранулярные подписки; единый репозиторий | Изменения не теряются, у каждого есть атрибуция |
| 8. Ветка и merge request | Создаёт ветку, вносит изменение, открывает MR | Показывает semantic diff, запускает проверки, сохраняет историю обсуждения | Единый репозиторий; semantic diff; SHACL/reasoner | Ревьюер видит смысл изменения, а не только текстовый diff |
| 9. Модульность и масштаб | Подключает модуль-онтологию как `Project` (pin на commit в манифесте), правит модуль в его репозитории, обновляет pin через MR | Материализует import closure рекурсивно и лениво, разрешает pin-конфликты как gitlink-конфликты, синхронизирует проекцию в графовое хранилище с provenance | Модульность через git-подобные submodules; пересмотр графового хранилища | Большая онтология остаётся управляемой, а workflow совпадает с git |
| 10. Публикация и экспорт | Публикует версию, выгружает диаграмму или отдаёт API | Поднимает SPARQL-эндпоинт, отдаёт REST/GraphQL, экспортирует DOT/SVG/LaTeX с сохранённым layout | Импорт/экспорт; экспорт визуализации | Потребители получают данные и документацию |
| 11. Использование LLM/IDE/агентом | Подключает внешнюю LLM или IDE через MCP | Отдаёт структурированную модель через read-only инструменты; изменения — только через подтверждённые write-инструменты | LLM как мягкий интерфейс; MCP-сервер | Модель остаётся внешней системой координат, а не знанием внутри LLM |
| 12. Аудит и откат | Проверяет, откуда взялся факт, кто его изменил и когда | Показывает provenance, историю, `valid_from`/`valid_to`, позволяет откатить утверждение | Provenance; timestamping; семантическая история | Разбор инцидента и откат занимают минуты, а не часы |

**Ключевые точки ценности по пути:**

- **Быстрее вход:** шаблоны и мастер сокращают путь от идеи до первой онтологии.
- **Меньше переключений:** единая модель в нескольких представлениях и гибридный редактор.
- **Больше доверия:** каждый AI-факт проверяем, валидируется SHACL/reasoner и имеет provenance.
- **Безопаснее изменения:** semantic diff, ветки, проверки на MR и аудит операций.
- **Шире использование:** API/SPARQL, экспорт диаграмм и MCP-доступ для LLM/IDE.

### Приоритеты

1. **P0:** синхронные представления (дерево/граф/таблица/форма), layout+стили как данные, semantic diff/история, SHACL-валидация, provenance для AI-извлечения.
2. **P1:** MCP-сервер, двухстадийный document-extractor с confidence и human review, темпоральные атрибуты, модульная онтология через git-подобные submodules (`Project`-модули, pin на commit, рекурсивный import closure).
3. **P2:** RDF-слой рядом с Neo4j / бенчмарк альтернатив, TriG/JSON-LD/RML, экспорт DOT/LaTeX, шаблоны и обучающие сценарии.

### Чего из чата лучше не брать

- собственные гиперграфы/DSL вместо OWL/RDF как основной формат — риск несовместимости;
- LLM как источник истины без reasoner/SHACL и человека;
- AGI-философию и бесконечные споры об определениях — шум;
- полный отказ от Neo4j «сейчас же» — сначала бенчмарк на 1 млн аксиом и оценка стоимости миграции.

---

## 5. Ограничения отчёта

- Количественные оценки категорий получены по ключевым словам и не являются ручной разметкой; категории пересекаются.
- В отчёт включены отобранные полезные ссылки, а не все 1 821 внешняя ссылка экспорта.
- Ссылки приведены в том виде, в котором они были в сообщениях; часть внешних ресурсов может быть недоступна.
- Рекомендации по `vedo-hub` — аналитические выводы из обсуждений, а не согласованные проектные решения.

---

## 6. Продуктовые рекомендации: что действительно стоит добавить в `vedo-hub`

> Product Owner-анализ от 2026-12-20. Идеи чата — гипотезы, а не требования;
> источник истины — `specs/`. Проверено сопоставлением с `specs/vision.md`,
> `specs/fun-req/`, `specs/user-stories/`, `specs/adr/`, `specs/known-issues.md`.

**Итог:** из 15 идей раздела 4 в бэклог стоит добавить **четыре**, и не в приоритете
самого отчёта:

1. **Доказательная база AI-извлечения** (источник + фрагмент + confidence на
   каждый извлечённый факт) — расширение `VF14`, P1.
2. **Layout и визуальные стили как сохраняемые данные** (+ экспорт текущего
   графа в SVG/DOT) — расширение `VF1`, P1.
3. **Синхронизация представлений и табличный вид TBox** — расширение `VF1/VF2`,
   P1/P2; DSL-редактор не сейчас.
4. **No-code маппинг реляционных таблиц/БД → онтология** — закрывает уже
   обещанное `G3`/`P7`, которого в корпусе нет, P1.

Остальное: значительная часть уже покрыта корпусом (MCP, semantic diff, ветки,
SHACL, LLM-генерация), часть противоречит зафиксированным ограничениям
(real-time co-editing, reasoner), часть — техническая (RDF-слой, event sourcing)
и передаётся архитектору.

### 6.1. Сводка: идея → состояние в корпусе → решение

| Идея из отчёта | Состояние в корпусе | Решение |
|---|---|---|
| Синхронные представления: дерево, граф, таблица, форма, DSL | Частично: 3-панельный редактор «дерево + граф + панель свойств» (`REQ-FR-ui.experience.gui-implementation`), есть ABox-таблица (`VF4.5`). Нет TBox-таблицы и контракта синхронизации выделения/фокуса | **Добавить узко**: sync выделения/фокуса + табличный вид TBox. DSL — отложить |
| Гибридный редактор «дерево + граф» | Уже заложено: `VF1` Class Hierarchy View + TBox Graph View, общий 3-панельный экран | Не добавлять как отдельную фичу |
| Layout и стили как данные | Презентационные метаданные типов есть (`ADR-DES.UI.ontology-mental-model-strategy`), layout считается на клиенте (`REQ-FR-ui.experience.graph-navigation`). Нет сохранения раскладки/пользовательских стилей; `ADR-DES.UI.design-system-customization-strategy` запрещает замену алгоритмов layout | **Добавить** (P1) |
| Единый репозиторий с версиями, доступом, co-editing | Покрыто: `VF3`, `VF5`, `VF13`, `VF17`, `D5`; semantic diff — `VF3.5`. Co-editing в одной ветке исключён (`vision.md` §2.7 #1) | Не добавлять; сначала закрыть `KI-002`, `KI-003` — без них diff и аудит не вызывают доверия |
| Конфликты, гранулярные подписки, event sourcing | Продуктовая модель — ветки + MR (`VF3`, `BR-action.merge-request-workflow`). Это архитектура | Передать архитектору; продуктового требования нет |
| Timestamping, `valid_from`/`valid_to`, OWL-Time | Системное время и аудит есть (`D5`, `REQ-FR-integration.boundary.audit-log-content`, timestamp коммита). Валидного времени нет и оно не привязано к `P1–P13` | Не сейчас; проверить гипотезу (`TBD-temporal-validity`) |
| SHACL + reasoner как гейт качества | SHACL — `US-editor.classes.validate-shacl` (P1); формальные правила и проверка PR — `VF18.2`, `REQ-FR-agent.rules.validate`, `REQ-FR-api.contract.validation-pr`. Reasoner вне scope (`vision.md` §2.7 #2, #9) | Не добавлять reasoner; гейт по сути уже есть |
| LLM как мягкий интерфейс + MCP-сервер | Покрыто: `VF14`, `VF18.1–18.6`, `VF10.3`, `VF18.3`, write-path invariant; MCP уже в MVP | Не добавлять — уже в MVP |
| Двухстадийное извлечение + confidence/evidence span | Частично: preview и редактирование (`VF14.6`), confidence подсказок (`REQ-FR-api.contract.suggestion-confidence-threshold`), dedup пакетной загрузки (`VF14.7`), исходный документ прикладывается к коммиту. Нет доказательного фрагмента на факт | **Добавить** как расширение `VF14` (P1) |
| Provenance извлечения (`source_document`, `span`, `model`, `prompt_version`) | Автор/время коммита и audit log есть; per-fact provenance нет | Включить в предыдущий пункт |
| Импорт/экспорт: TriG, JSON-LD, RML, SPARQL | SPARQL endpoint — `VF10.5`, `VF16.5`; JSON-LD и OWL Functional — «планируется» (`REQ-FR-ui.experience.import-export`); TriG/XMI/RML нет. При этом `G3`/`P7` обещают маппинг таблицы БД за 30 мин, а в корпусе только Excel/CSV | **Добавить** no-code маппинг реляционных данных; TriG/XMI — не сейчас |
| Пересмотр роли Neo4j / RDF-слой | Техническое решение принято (`ADR-DES.DATA.storage-stack-strategy`); продуктовые ограничения — `G1` (< 1 с) и `G3` | Передать архитектору; без бенчмарка на 1 млн аксиом не менять |
| Модульность через git-подобные submodules | В корпусе отсутствует. `P1` — про производительность, а не про композицию модулей | Не сейчас; гипотеза post-MVP (`TBD-module-composition`) |
| Онбординг: competency questions, BFO/OBO, мастер | Частично: NL→OWL, демо-проекты + форки, Excel-шаблоны, Ontology UI Type System. Мастера competency questions нет | Тонкий вариант P2 после MVP, не отдельная крупная фича |
| Экспорт визуализации DOT/SVG/LaTeX | Нет требования; зависит от сохранённого layout | Включить SVG/DOT в пункт про layout; LaTeX не нужен |

### 6.2. Что добавить

#### 1. Доказательная база AI-извлечения (P1, `VF14`)

- **Сегмент и проблема:** аналитик (`P12`, `G5`) загружает DOCX/PDF/XLSX и
  получает классы и связи. Результат виден, но не видно, из какого места
  документа взят факт; доверие держится на ручной сверке, а при откате нельзя
  отделить «плохой» факт от остальных (`VF14.6` прикладывает документ к
  коммиту целиком).
- **Ценность:** каждый принятый AI-факт прослеживается до фрагмента документа и
  имеет confidence; время ревью падает, доля откатов и ручных исправлений —
  измеримый guardrail `P12`/`G5`.
- **Артефакт:** `specs/fun-req/REQ-FR-data.model.extraction-provenance.yaml`
  (новый, через `/sdd add`) + правка
  `REQ-FR-ui.experience.doc-extract-upload.yaml`.
- **Формулировка:** «Каждый класс, свойство и связь, извлечённые из документа
  или NL-описания, в предпросмотре отображают: исходный документ,
  фрагмент-основание (страница/смещение/цитата), confidence и версию
  модели/промпта; пользователь может принять, исправить или отклонить факт;
  отклонённый факт не попадает в коммит.»
- **Основание:** `P12`, `G5`, `VF14.6`, `REQ-FR-api.contract.doc-extract-flow`;
  `[INFERENCE]` — потребность в доказательности из отчёта.
- **Метрика:** доля принятых AI-фактов с evidence — 100%; время ревью одного
  документа — база TBD → цель TBD по замеру; guardrail —
  `REQ-NFR-api.functional-suitability.doc-extract-performance` не ухудшается
  (p95 генерации 20 с SaaS).
- **TBD:** формат хранения `evidence_span` в sequence; владелец —
  domain-architect.

#### 2. Layout и визуальные стили как сохраняемые данные (P1, `VF1`)

- **Сегмент и проблема:** инженер знаний и архитектор (`P1`, `P5`) — граф
  перестраивается при каждом изменении, ручная доводка расположения теряется,
  легенда/цвета по классам не настраиваются. Подтверждение из чата (`#7333`) —
  гипотеза; в корпусе нормируется только скорость layout
  (`REQ-FR-ui.experience.graph-navigation`).
- **Ценность:** стабильная читаемая диаграмма, которую можно показать
  коллегам/партнёрам и экспортировать; меньше ручных перестроек.
- **Артефакт:** `specs/fun-req/REQ-FR-ui.experience.graph-layout-persistence.yaml`.
- **Формулировка:** «Пользователь может закрепить расположение узлов и задать
  визуальное отображение классов/связей (цвет, форма, легенда) для конкретного
  проекта; при изменении онтологии сохранённые позиции не сбрасываются,
  двигаются только затронутые узлы; раскладка и стили хранятся отдельно от
  аксиом OWL и версионируются вместе с проектом; текущий вид экспортируется в
  SVG/DOT.»
- **Основание:** `P1`, `P5`, `VF1.1`, `VF1.3`,
  `REQ-FR-ui.experience.graph-navigation`; `[INFERENCE]` — потребность в ручной
  доводке.
- **Метрика:** доля графовых сессий с ручной доводкой layout — база TBD;
  повторные перестроения на сессию — цель TBD; guardrail: открытие узла с
  1000 потомков < 1 с (`G1`), расчёт layout < 1 с
  (`REQ-FR-ui.experience.graph-navigation`).
- **TBD:** нет; требуется решение архитектора о месте хранения layout/стилей.

#### 3. Синхронизация представлений + табличный вид TBox (P1/P2, `VF1/VF2`)

- **Сегмент и проблема:** пользователь переключается между деревом, графом и
  формой свойств; выделение и фокус не синхронизированы, TBox нельзя
  редактировать таблицей (есть только ABox-список `VF4.5`). Боль из чата
  (`#7904`, `#5084`) частично закрыта 3-панельным редактором, но не полностью.
- **Ценность:** меньше переключений и потери контекста при правке; быстрее
  типовая задача «найти класс и изменить связь».
- **Артефакт:** `specs/fun-req/REQ-FR-ui.experience.view-synchronization.yaml`.
- **Формулировка:** «Выделение и фокус синхронизированы между деревом классов,
  графом, панелью свойств и табличным представлением TBox: выбор класса в одном
  представлении подсвечивает и центрирует его в остальных; правка в таблице
  отражается в графе и форме без потери контекста.»
- **Основание:** `VF1`, `VF2`, `VF4.5`,
  `REQ-FR-ui.experience.gui-implementation`.
- **Метрика:** время типовой задачи «найти класс и изменить связь» — база TBD →
  цель TBD; число переключений между экранами — снижение; guardrail —
  `REQ-NFR-cross.usability.usability-metrics` и WCAG 2.2 AA.
- **TBD:** нет.

#### 4. No-code маппинг реляционных таблиц/БД → онтология (P1, закрывает `G3`/`P7`)

- **Сегмент и проблема:** системный интегратор (`P7`) и `G3`: корпус обещает
  маппинг реляционной таблицы на онтологию через GUI за 30 минут вместо
  40–80 часов кода, но требования/фичи в корпусе нет — есть только импорт
  Excel/CSV с маппингом колонок.
- **Ценность:** интеграция с корпоративными ИТ-системами без кастомного кода;
  устойчивость маппинга к изменению модели.
- **Артефакт:** `specs/fun-req/REQ-FR-data.model.relational-mapping.yaml`.
- **Формулировка:** «Пользователь без написания кода настраивает соответствие
  таблиц/колонок внешней реляционной БД классам, свойствам и связям онтологии,
  видит предпросмотр и создаёт коммит с импортированными индивидами; при
  изменении модели онтологии существующие маппинги проверяются на
  совместимость и показывают затронутые места.»
- **Основание:** `P7`, `G3`, `VF8`, `VF16.4`; `[INFERENCE]` — идея RML из
  отчёта.
- **Метрика:** время настройки маппинга — 40–80 ч кода → ≤ 30 мин (уже в `G3`);
  доля маппингов, переживающих изменение модели без переписывания, — цель TBD;
  guardrail: только чтение из внешней БД, credentials не хранятся вне секретов.
- **TBD:** `TBD-relational-mapping-scope` — разовый снимок или регулярная
  синхронизация; рекомендуемый дефолт — разовый импорт с повторным запуском,
  без live-синхронизации.

### 6.3. Не добавлять / передать специалистам

- **Real-time co-editing, event sourcing, гранулярные подписки** — противоречат
  ограничению `vision.md` §2.7 #1; сначала исправить `KI-002`, `KI-003`,
  `KI-006`.
- **Reasoner как гейт** — противоречит `vision.md` §2.7 #2, #9 и `VF18.2`;
  SHACL и формальные правила уже есть.
- **Замена Neo4j / RDF-слой** — техническое решение
  (`ADR-DES.DATA.storage-stack-strategy`); передать архитектору с продуктовым
  ограничением «не ухудшить `G1`/`G3`; сначала бенчмарк на 1 млн аксиом».
- **Валидное время (`valid_from`/`valid_to`) и submodules** — гипотезы без
  опоры в `P*`; не тратить MVP-ёмкость.

### 6.4. Допущения, риски, открытые вопросы, уверенность

- Отчёт — сигнал сообщества, а не требования: добавления основаны на
  сопоставлении с корпусом и помечены `[INFERENCE]`, где корпус молчит.
- Evidence span и двухстадийная проверка увеличивают latency/стоимость
  извлечения — нужен замер на
  `REQ-NFR-api.functional-suitability.doc-extract-performance`.
- Сохранение layout вводит новый слой данных: риск конфликтов с
  версионированием и «загрязнения» OWL; продуктовое правило — layout не
  аксиома, а представление проекта.
- Маппинг БД может разрастись в ETL-платформу; стартовать с разового снимка и
  одного типа источника.
- `TBD-temporal-validity`: нужен ли целевому сегменту `valid_from`/`valid_to`?
  Владелец — product-owner; разблокирует 5 интервью с владельцами
  корпоративных онтологий.
- `TBD-module-composition`: подтвердить потребность в модульных онтологиях
  (submodules) до проектирования; владелец — product-owner + platform-owner.
- `TBD-relational-mapping-scope`: снимок или синхронизация; владелец —
  product-owner с domain-architect.
- Проверить на 5 пользователях сегмента `P1/P12` ценность layout-персистентности
  и evidence span до фиксации приоритетов.
- **Уверенность:** средняя — покрытие корпуса и пробелы проверены по
  артефактам, но приоритеты опираются на отчёт сообщества, а не на интервью
  целевого сегмента; нет базовых замеров времени ревью, времени типовой задачи
  и доли сессий с ручной доводкой layout.

**Опора:** `specs/vision.md` (P1, P7, P12, G1, G2, G3, G5, D5, VF1, VF3.5,
VF10.3, VF14, VF18, §2.5, §2.7); `specs/fun-req/REQ-FR-ui.experience.graph-navigation.yaml`,
`REQ-FR-ui.experience.gui-implementation.yaml`,
`REQ-FR-ui.experience.import-export.yaml`,
`REQ-FR-api.contract.doc-extract-flow.yaml`,
`REQ-FR-agent.rules.validate.yaml`,
`REQ-FR-ui.experience.confidence-indicator.yaml`;
`specs/user-stories/US-editor.classes.validate-shacl.feature`;
`specs/adr/ADR-DES.DATA.storage-stack-strategy.md`,
`ADR-DES.UI.design-system-customization-strategy.md`,
`ADR-DES.UI.ontology-mental-model-strategy.md`,
`ADR-DES.INFRA.doc-extractor-service-strategy.md`; `specs/known-issues.md`
(KI-002, KI-003, KI-006). Корпус:
`031e2589a8829c7ab868541749fa0ca96bd0bab272456c0d555f963ce0db5cda`.
