# Отчёт: цели пользователя в редакторе онтологий VEDO Core, статистика кликов и покрытие US

- Дата: 2026-12-29
- Область: редактор онтологий `/project/:id/workspace` и напрямую вызываемые из него поверхности: валидация, версионирование, релизы/публикация, SHACL.
- Живые стенды: ENVO `babcb12d-7ef0-45bd-803d-cd28baa24acf` (0 индивидов), Product `b62442f9-7f82-42ba-838a-555eded6d4df` (4 индивида).
- Методика: 1 клик = один указатель-клик по контролу; ввод текста и выбор в нативном `<select>` учитываются отдельно; деструктивные финальные действия (создание/удаление/перемещение/коммит/откат) не исполнялись — число кликов подтверждено видимыми кнопками подтверждения и исходником. Drop для drag-n-drop не исполнялся; жест и подтверждение подтверждены `ClassTree`/`ClassTreeItem`.
- Проектные файлы и данные онтологий не изменялись.

## 1. Систематизация целей и статистика кликов

### 1.1 TBox / редактор

| Цель (US) | Путь в UI | Клики | Статус / пробел |
|---|---|---:|---|
| Просмотр дерева/графа (`US-browse.tree.graph-view`) | выбор класса в дереве; вкладка «Граф»; TBox/ABox; 2D/3D; scope; глубина | 1 выбор класса; 1 разворот узла; 1 «Граф»; +1 ABox; +1 3D; +1 scope; 1 select глубины | ENVO: 262 узла / 264 связи, WebKit перестал отвечать при захвате (>3 с) |
| Граф с пагинацией/lazy (`US-browse.graph.paginated`) | нет | — | Граф загружается целиком (262/264), курсорной пагинации/ленивой подгрузки нет; интерфейс зависает |
| Поиск класса/свойства (`US-browse.search.fulltext`) | «Фильтр классов» + выбор результата | 2 (фокус 1 + результат 1) + ввод | Ищутся только классы; свойства в этом поле не ищутся; выбор сущности в Ctrl+K палитре только ведёт на `/workspace` без открытия карточки |
| Создать класс с 1 родителем (`US-editor.classes.create-parents`) | класс-родитель → «+» → «Создать» | 3 + ввод | Родитель предзаполняется |
| Создать класс с 2 родителями | + Ctrl/Cmd-клик по второму в multi-select | 4 + ввод | Select на 262 опции (ENVO), без поиска |
| Редактировать класс (`US-editor.classes.edit`) | класс → «Редактировать» → «Сохранить» | 3 + ввод | Меняются только label/comment; смены родителя в форме нет (только DnD) |
| Добавить аннотацию/rdfs:label (`US-editor.annotations.add-label`) | класс → «Добавить аннотацию» → свойство → «Сохранить» | 4 + ввод | Нет выбора языка `@ru/@en` ни в UI, ни в `api/annotations.ts` → US не выполняется |
| Удалить класс (`US-editor.classes.delete`) | класс → «Удалить» → «Подтвердить» | 3 | Generic confirm «Действие нельзя отменить», нет «Class has N individual(s)» |
| Drag-n-drop иерархии (`US-editor.classes.hierarchy-drag-drop`) | drag узла на родителя | 1 жест + 1 подтверждение при потере свойств (+1 на разворот узлов) | Undo 1 клик (восстанавливает все parentIds); клавиатурной альтернативы нет |
| Создать Object/DatatypeProperty (`US-editor.properties.create-*`) | класс → «Свойство» → тип → «Создать» | 4 + ввод | Domain предзаполнен; нет minCardinality; domain/range — свободный текст; тип по умолчанию object |
| Редактировать свойство (`US-editor.properties.edit-delete`) | класс → «Свойства» → свойство → «Редактировать» → «Сохранить» | 5 + ввод | Только label/comment; domain/range/xsd/transitive не редактируются → US не выполняется |
| Удалить свойство | + «Удалить» → «Подтвердить» | 5 | Нет предупреждения «in use by N classes» |
| SHACL-валидация класса (`US-editor.classes.validate-shacl`) | «Валидация» → «Запустить валидацию» | 2 | Только онтология целиком, без класса/правил; `/shacl` без ссылки в навигации, `rules=[]` (post-M4) |
| Визуальный конструктор правил (`US-editor.rules.create-visual`) | `/project/:id/shacl` | — | Маршрут есть, но ссылки в навигации нет; список правил пуст → конструктор не работает |
| Дедупликация индивидов (`US-editor.rules.deduplicate`) | нет | — | В UI не найдено |
| AI-подсказки классов/свойств/связей (`US-io.ontology.ai-completion`, `US-io.ontology.ai-property-suggestions`) | класс → панель AI-подсказок открыта по умолчанию → «Предложить …» → «Принять»/«Отклонить» | 3 (класс 1 + запрос 1 + принять/отклонить 1), если панель открыта | Присутствие и accept/reject подтверждены UI/`AiSuggestionPanel.vue`; живой LLM-вызов не выполнялся |

### 1.2 ABox (Product, 4 индивида)

| Цель (US) | Путь в UI | Клики | Статус / пробел |
|---|---|---:|---|
| Список / фильтр по классу (`US-browse.individuals.list-by-class`) | по умолчанию все; класс в дереве или «Фильтр» → класс | 0 / 1 / 2 | — |
| Фильтр по значениям свойств (`US-browse.individuals.filter-by-property`, `US-browse.search.parametric`) | нет | — | В поповере «Фильтр» только поиск по имени и выбор класса; фильтра по свойству/значению/диапазону нет |
| Поиск индивида (`US-abox.individuals.search`) | «Фильтр» → ввод → автодополнение | 2 + ввод | Поле поиска скрыто в поповере (+1 клик к видимому полю) |
| Создать индивида (`US-abox.individuals.create`) | класс → «Индивид» → «Создать» | 3 + ввод (+1 на строку «Добавить свойство») | В select только owl:Thing, Человек, Организация и выбранный класс (показан IRI); остальные классы выбрать нельзя; связей при создании нет (API `reference_values` не передаются) |
| Открыть карточку | клик по имени в списке | 1 | Preview + инспектор |
| Редактировать значения (`US-abox.individuals.edit-property-values`) | открыть → «Свойства» → «Добавить значение»/«Добавить связь» | 3 + ввод | Property/target — свободный текст, не пикеры; удаление значения 1 клик без подтверждения |
| Удалить индивида (`US-abox.individuals.delete`) | открыть → «Удалить» → «Подтвердить» | 3 | — |
| Переход к связанному (`US-abox.individuals.navigate-link`) | открыть → ссылка в preview | 2 (+1 «Назад») | Проверено: Atlas Laptop → Atlas Corp |
| Массовое редактирование (`US-abox.individuals.bulk-edit`) | N чекбоксов → «Изменить выбранные» → submit | N+2 (N=2 → 4) | Только label/comment; массового изменения свойства (`status=active`) нет → US не выполняется; «Выбрать все» нет |
| Массовое удаление (`US-abox.individuals.bulk-delete`) | N чекбоксов → «Удалить выбранные» → подтверждение | N+2 (+1 каскад) | Нет preview конфликтов до запроса и undo |
| Экспорт XLSX (`US-abox.individuals.export-xlsx`) | N чекбоксов → «Экспортировать выбранные» → submit | N+2+k (N=2, k=0 → 4) | Колонки по умолчанию все; снятие лишних — +k |

### 1.3 Версионирование / публикация / импорт

| Цель (US) | Путь в UI | Клики | Статус / пробел |
|---|---|---:|---|
| Коммит (`US-git.commits.create`) | «Коммит» → сообщение → «Закоммитить» | 2 + ввод (+1 режим «через ветку и MR») | При 0 черновиков кнопка disabled |
| Read-only ревизия (`US-git.commits.readonly-revision`) | переключатель ревизий → ревизия | 2 (+1 «Вернуться к main») | Проверено: баннер, disabled-контролы, URL `?ref=` |
| История/Blame (`US-git.commits.history-blame`) | сущность → «История» → изменение; «Авторство» | 3; +1 | Проверено |
| Сравнить версии (`US-git.commits.compare`) | «Версионирование» → «Сравнить» | 2 | Base/target пустые, выбора в UI нет (только query `from/to`) → цель из UI не выполняется |
| Ветки (`US-git.branches.create-switch`, `US-git.branches.create-merge`) | «Версионирование» → «Ветки» | 2 | Только список и «Удалить» (+подтверждение); создания ветки/merge нет; переключение — через переключатель ревизий (2 клика) |
| Откат к коммиту (`US-git.commits.rollback`) | — | — | Действий в UI нет (`CommitHistory` — read-only таблица) |
| Экспорт ревизии (`US-git.commits.export-revision`) | — | — | Действий в UI нет |
| Последние изменения (`US-git.commits.recent-changes`) | — | — | Ссылки из workspace нет; `/commits` отдельная страница |
| Опубликовать релиз (`US-io.publish.snapshot`) | «Опубликовать» → авто-диалог → «Опубликовать» | 2 + ввод (+1 смена видимости) | Проверено: `?publish=1` открывает диалог |
| NL→OWL (`US-io.ontology.create-nl-to-owl`) | «ИИ-импорт» → вкладка NL→OWL → «Сгенерировать» | 3 + ввод | Предпросмотр/применение — по исходнику; генерация не запускалась |
| Итеративное уточнение (`US-io.ontology.iterative-refinement`) | после генерации: поле уточнения → «Уточнить» | +1 на раунд | Секция в UI/исходнике есть; генерация не запускалась |
| Документный импорт (`US-io.document.*`) | «ИИ-импорт» → вкладка «Импорт документов» → файл → preview → применить | 1 + 1 (+ apply) + ввод | Один файл/пакетная загрузка, форматы md/txt/pdf/docx/json/xml/csv/xlsx присутствуют; загрузка не выполнялась |
| Импорт Turtle (`US-io.import.turtle`) | нет | — | В редакторе UI импорта TTL не найден (`rg` по frontend) |
| Экспорт Turtle/DOCX (`US-io.export.canonical-turtle`, `US-io.export.docx`) | нет | — | UI экспорта онтологии в TTL/DOCX не найден |
| Отчёты (`US-io.reports.generate`) | нет | — | Генерации отчётов по онтологии в UI нет |
| Импорт/экспорт онтологии XLSX (`US-io.xlsx.import-export`) | нет | — | Есть только экспорт индивидов XLSX (`US-abox.individuals.export-xlsx`) |
| Шаблоны форм импорта (`US-io.forms.configure-templates`) | нет | — | UI настройки шаблонов не найден |

### 1.4 A11y-сценарии редактора

12 US (`US-a11y.classes.create-reader`, `classes.edit-validated`, `classes.property-panel`, `editing.cancel`, `individuals.edit-dynamic`, `navigation.graph-fallback`, `navigation.tree-reader`, `properties.create-object`, `search.fulltext-keyboard`, `versioning.commit-history`, `versioning.create-commit`, `versioning.switch-branch`) описывают те же цели в keyboard/screen-reader варианте. Отдельных кликов не добавляют, но фиксируют требования; наблюдаемые разрывы: поповер «Фильтр» не закрывается Escape/кликом вне, DnD без клавиатурной альтернативы, нативный multi-select родителей, IRI вместо label в селекте класса индивида.

## 2. Проверка отражения целей в US

### 2.1 Итог

- В каталоге `specs/user-stories/`: 132 US (без `_template`): 124 исходных + 8 добавленных.
- Редактору/workspace напрямую соответствуют **69 US**: 13 `editor`, 9 `abox`, 11 `git`, 8 `browse` (tree.graph-view, tree.favorites, tree.expand-collapse, search.fulltext, search.command-palette, individuals.list-by-class, individuals.filter-by-property, graph.paginated), 16 `io`, 12 `a11y`.
- Все цели, выявленные в UI, имеют US либо подтверждённое отсутствие US (список ниже). Пропусков «цель есть в UI, но нет ни US, ни FR» кроме перечисленных в 2.3 нет.
- В первый отчёт не попали 16 функциональных US и 12 a11y-US; они добавлены в таблицы выше.

### 2.2 US, пропущенные в первой версии отчёта (добавлены сейчас)

| US | Реализация в UI/исходнике |
|---|---|
| `US-browse.individuals.filter-by-property` | Нет: фильтр только по имени и классу |
| `US-browse.graph.paginated` | Нет: полная загрузка 262 узлов, зависание |
| `US-io.ontology.ai-completion` | Есть: `AiSuggestionPanel`, кнопки «Предложить подклассы/свойства/связи», accept/reject |
| `US-io.ontology.ai-property-suggestions` | Есть: там же |
| `US-io.ontology.iterative-refinement` | Есть в NL→OWL: поле уточнения + номер раунда, лимит 3 |
| `US-io.document.batch-extract`, `extract-md-txt`, `extract-pdf-docx`, `extract-structured`, `preview-sequence` | Есть UI-панель «Импорт документов» (single/batch, форматы, preview/apply); загрузка не выполнялась |
| `US-io.import.turtle` | Нет UI |
| `US-io.export.canonical-turtle`, `US-io.export.docx` | Нет UI |
| `US-io.reports.generate` | Нет UI |
| `US-io.xlsx.import-export` | Нет UI (только экспорт индивидов) |
| `US-io.forms.configure-templates` | Нет UI |
| `US-a11y.*` (12 редакторских) | Требования к тем же целям; часть нарушена (см. 1.4) |

### 2.3 Возможности UI редактора без отдельного US (покрыты только FR/design или не покрыты)

| Возможность UI | US | Где отражено |
|---|---|---|
| Полноэкранный режим редактора | нет | `REQ-FR-ui.experience.gui-implementation` |
| Resize панелей дерева/инспектора | нет | `REQ-FR-ui.experience.gui-implementation` |
| Избранные классы (звёзды) | нет | `REQ-FR-ui.experience.graph-navigation` |
| Дерево/список, «Развернуть все»/«Свернуть все» | нет | `REQ-FR-ui.experience.graph-navigation` |
| Выбор столбцов, сортировка, размер страницы, «Показать всех индивидов» | частично: `US-browse.individuals.list-by-class` (список/пагинация/пустое состояние) | `REQ-FR-ui.experience.abox-editor` |
| Command palette (Ctrl+K / `/`) и команды | нет | `REQ-FR-ui.experience.command-palette` (proposed) |
| Переключение темы dark/light | нет | `REQ-NFR-ui.usability.design-system-consistency` NV5 |
| Копировать IRI / копировать ссылку (History/Blame) | нет | не найдено в US/FR |
| Ручное «Сохранить» черновик | нет | `REQ-FR-ui.experience.critical-errors` (draft/autosave) |
| Комментирование изменения в History-вкладке | нет выделенного US | `US-team.comments.*` покрывают ленту/MR/видимость, не комментарий к изменению |
| «Снять выбор» в bulk-панели | выводится из `US-abox.individuals.bulk-*` | — |

### 2.4 US вне области редактора (не включены)

63 US: `admin` 7, `agent` 5, `api` 7, `auth` 1, `diagnostics` 2, `metrics` 2, `org` 3, `platform` 1, `projects` 1, `query` 3, `social` 7, `support` 7, `team` 4, `browse` 7 (публичный просмотр и SPARQL-страницы, включая `US-browse.search.parametric` как отдельный поисковый экран), `a11y` 6 (аккаунт, вход, комментарии, i18n, публичный просмотр).

## 2.5. Внесённые в спецификации изменения

| Артефакт | Что фиксирует |
|---|---|
| `REQ-NFR-ui.usability.click-budget` | Измеримый бюджет кликов NV1–NV9 для ключевых целей редактора; метод замера Playwright и условие фиксации превышения как UX-дефекта |
| `REQ-FR-ui.experience.click-efficiency` | Механизмы сокращения кликов: контекстные действия и inline-редактирование, поисковые combobox и пикеры, язык и мультистроковые аннотации, видимый поиск и массовые действия ABox, пикеры/действия версионирования, закрытие поповеров и выполнение команд palette, курсорная пагинация графа |
| `US-editor.classes.context-actions` | Контекстное меню класса и inline-редактирование label/comment (to be) |
| `US-editor.workspace.layout` | Полноэкранный режим и resize панелей редактора |
| `US-browse.tree.favorites` | Избранные классы и фильтр избранного |
| `US-browse.tree.expand-collapse` | «Развернуть все»/«Свернуть все» и переключение дерево/список |
| `US-browse.search.command-palette` | Command palette: поиск сущностей и выполнение команд |
| `US-abox.individuals.configure-columns` | Столбцы, сортировка и размер страницы списка индивидов |
| `US-git.commits.copy-reference` | Копирование IRI и постоянной ссылки на ревизию/сущность |
| `US-git.commits.save-draft` | Ручное сохранение черновика без коммита |
| `UC-editor.workspace.adjust-workspace-layout` | Прецедент настройки компоновки панелей; поддомен `editor.workspace` добавлен в `tools/sdd-migration/vocabulary.yaml` и реестр UC |

## 3. Предложения по сокращению кликов и исправлению пробелов

| Предложение | Экономия / эффект | Привязка к NFR/US |
|---|---|---|
| Контекстное меню на строке дерева классов: «Создать подкласс», «Создать свойство», «Добавить аннотацию», «Удалить» | −1 клик на операцию (класс 3→2, свойство 4→3, аннотация 4→3) | US-editor.*, REQ-NFR-ui.usability.design-system-consistency |
| Починить действия command palette и добавить «Новый индивид/свойство/аннотация/валидация» | Клавиатурный путь без кликов. Сейчас «Новый класс» ведёт на `?create=class`, диалог не открывается; «Переключить ветку» только навигирует | REQ-FR-ui.experience.command-palette AC-1/AC-4 |
| Inline-редактирование label/comment + секция «Родители» в инспекторе | Редактирование 3→1–2 клика; убирает зависимость от DnD; клавиатурная доступность | US-editor.classes.edit, REQ-NFR-ui.usability.accessibility, dangerous-actions-recovery AC-2 |
| UI-kit combobox с поиском вместо нативного multi-select родителей | −1–2 клика на выбор среди 262 классов; touch-target/контролы | design-system-consistency NV3, style-unification |
| Диалог аннотации: язык `@ru/@en` + несколько строк в одном диалоге | 2 label-аннотации: 2 диалога (~6 кликов) → 1 диалог (~3 клика) | US-editor.annotations.add-label, error-feedback |
| Пикеры domain/range + min/maxCardinality + характеристики свойства | Закрывает US без роста кликов, убирает ошибочный ввод | US-editor.properties.create-datatype/edit-delete |
| Создание/редактирование индивида: поисковый select всех классов, пикеры свойств и целевого индивида, `reference_values` | Убирает циклы «ошибка → исправление → submit» | US-abox.individuals.create/edit-property-values, abox-editor |
| Фильтр индивидов по свойствам/значениям (и/или экран параметрического поиска) | Закрывает P0/P1 US; путь: «Фильтр» 1 → условие → применить | US-browse.individuals.filter-by-property, US-browse.search.parametric |
| Видимый поиск индивидов в тулбаре; поиск классов+свойств; открытие карточки из палитры | Поиск индивида 2→1 клик (+ввод); полный fulltext | US-browse.search.fulltext, delight-features D-01 |
| Массовое редактирование: property+value; чекбокс «Выбрать все» | N кликов выбора → 1; закрывает US bulk-edit | US-abox.individuals.bulk-edit, abox-editor F5 |
| Preview зависимостей + undo для удаления класса/свойства/индивида/значения | Устраняет противоречие «Действие нельзя отменить» | dangerous-actions-recovery, US delete warnings |
| Версионирование: пикеры base/target, действия в строках коммитов (read-only, откат, экспорт), создание/merge веток, ссылка «Последние изменения» | Закрывает 4 US; 2–3 клика на цель | US-git.*, versioning-history-accessibility |
| Поповеры «Фильтр»/«Столбцы»: закрытие по Escape/внешнему клику + возврат фокуса | Сейчас не закрываются (проверено) | accessibility, design-system-consistency NV8 |
| Граф: ленивая подгрузка/курсорная пагинация, лимит узлов, сохранение режимов | Убирает зависание на 262 узлах; закрывает US graph.paginated | US-browse.graph.paginated, delight-features D-01 |
| Импорт Turtle / экспорт TTL и DOCX / отчёты / XLSX-онтология / шаблоны форм | Закрывает 6 нереализованных US; базовый путь 2–4 клика | US-io.import.turtle, export.*, reports.generate, xlsx.import-export, forms.configure-templates |
| Ввести click-budget (напр. ≤3 клика для ключевых целей) и замерять SUS/SEQ | В NFR нет числового лимита кликов для редактора (есть ≤3 для лендинга); NFR требует SUS/SEQ до кода, NPS ≥ 40, CES ≥ 4/5 | REQ-NFR-cross.usability.usability-metrics, public-landing-user-flow |

## 4. Ключевые выводы

- Базовые TBox-операции — 3–4 клика; главные утяжелители — выбор класса/свойства и скрытые поля ввода.
- Худшие по кликам: массовые операции (N+2 из-за поштучного выбора) и создание индивида с N свойствами (3+N).
- Не реализованы/не соответствуют US: языковые label, minCardinality/характеристики свойств, массовое изменение значений, фильтр индивидов по свойствам, пагинация графа, сравнение/откат/экспорт ревизий, создание/merge веток, класс-ориентированная SHACL-валидация, конструктор правил, дедупликация, импорт Turtle, экспорт TTL/DOCX, отчёты, XLSX-онтология, шаблоны форм импорта; command palette-действия не выполняются.
- NFR-риски: зависание графа на 262 узлах, поповер не закрывается Escape/внешним кликом, free-text идентификаторы вместо пикеров, generic-подтверждения удаления без preview/undo, отсутствие клавиатурной альтернативы DnD.
- После добавления US закрыты сценарии для полноэкранного режима/resize панелей, избранных классов, разворачивания/сворачивания дерева, столбцов/сортировки/размера страницы, command palette, копирования IRI/ссылки и ручного сохранения черновика. Без отдельного US остаются тема dark/light (покрыта NFR `REQ-NFR-ui.usability.design-system-consistency` NV5 и FR `REQ-FR-ui.experience.customization` AC-4) и комментирование изменения в History (в UI отсутствует; обсуждение изменений покрыто `US-team.comments.*`).

## 5. Доказательства

- US: `specs/user-stories/US-editor.*.feature`, `US-abox.*.feature`, `US-git.*.feature`, `US-browse.*.feature`, `US-io.*.feature` (включая `US-io.ontology.*`, `US-io.document.*`, `US-io.export.*`, `US-io.import.turtle`, `US-io.reports.generate`, `US-io.xlsx.import-export`, `US-io.forms.configure-templates`, `US-io.publish.snapshot`), `US-a11y.*.feature`, `US-team.comments.*.feature`.
- NFR/FR: `specs/nonfun-req/REQ-NFR-ui.usability.click-budget.yaml` (добавлен), `REQ-NFR-ui.usability.design-system-consistency.yaml`, `style-unification.yaml`, `error-feedback.yaml`, `accessibility.yaml`, `wcag-mvp-scenarios.yaml`, `versioning-history-accessibility.yaml`; `specs/nonfun-req/REQ-NFR-cross.usability.usability-metrics.yaml`; `specs/fun-req/REQ-FR-ui.experience.click-efficiency.yaml` (добавлен), `command-palette.yaml`, `abox-editor.yaml`, `dangerous-actions-recovery.yaml`, `graph-navigation.yaml`, `gui-implementation.yaml`, `public-landing-user-flow.yaml`, `delight-features.yaml`.
- Исходники: `apps/services/frontend/src/pages/OntologyWorkspace.vue`, `components/organisms/PropertyPanel.vue`, `ClassTree.vue`, `ClassTreeItem.vue`, `OntologyToolbar.vue`, `RevisionContextSwitcher.vue`, `AboxObjectsToolbar.vue`, `IndividualExportDialog.vue`, `GraphVisualization.vue`, `AiSuggestionPanel.vue`, `CommitHistory.vue`, `BranchList.vue`, `useCommandPalette.ts`, `CommandPalette.vue`, `components/ontology/CreateClassDialog.vue`, `CreatePropertyDialog.vue`, `CreateIndividualDialog.vue`, `AnnotationDialog.vue`, `PublishSnapshotDialog.vue`, `pages/VersioningPage.vue`, `ValidationPage.vue`, `ShaclPage.vue`, `ReleasesPage.vue`, `api/annotations.ts`, `api/abox.ts`, `api/ontology.ts`.
- Живой UI: ENVO `/workspace` (дерево, инспектор, граф 262/264, диалоги, ревизии, публикация, палитра Ctrl+K, AI-панель); Product `/workspace` (4 индивида: список, фильтр/поиск, карточка, ссылки, bulk-диалоги, экспорт); GraphQL `individuals.total` по 9 проектам (ENVO=0, Product=4, Organization=4, VEDO Hub Domain=8 и т.д.).

## 6. Проверки

- Product `/workspace`: выбрать 2 индивида → «Изменить выбранные» → в диалоге только поля имени/типа; поля свойства/значения нет.
- В Product: Ctrl+K → «Новый класс» → Enter: URL получает `?create=class`, но диалог создания класса не открывается.
- ENVO `/workspace`: класс → «Добавить аннотацию» → в диалоге нет выбора языка; «Фильтр» не закрывается Escape/кликом вне.
- Product `/workspace`: «Фильтр» → поповер содержит только поиск по имени и выбор класса (нет фильтра по свойству).
- `rg` по frontend: нет UI импорта Turtle, экспорта TTL/DOCX, отчётов, XLSX-импорта/экспорта онтологии, шаблонов форм импорта.
