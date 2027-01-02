# Core component states — 20 пилотных компонентов

Источник структуры — `apps/services/frontend/src/components/**`, `design/manifest.json` и `design/tokens.json`. Состояния должны быть реализованы и проверены в dark/light; для интерактивных элементов обязательны `focus-visible`, disabled-семантика и доступные имена.

| Компонент | Layer | Состояния | Ключевые testid / доступность |
|---|---|---|---|
| PrimaryButton | ui-kit | default, hover, focus-visible, disabled, loading | `aria-busy` при loading; `:disabled` |
| GhostButton | ui-kit | default, hover, focus-visible, disabled, danger | кнопка/ссылка с доступным именем; `variant="danger"` для деструктивных действий |
| LinkButton | ui-kit | default, hover, focus-visible | `RouterLink` с shared `.ui-btn-*` стилями; навигация без raw `<router-link class="ui-btn-*">` |
| Panel | ui-kit | default, titled, flush, with-actions | плоская поверхность панели: `header`/`actions`/default slots, `flush` для списков/таблиц |
| StatCard | ui-kit | default, placeholder, with-sub | неинтерактивная метрика label/value и опциональным `sub`; `aria-label` допускается для контекста |
| Badge | ui-kit | default, info, success, warning, error | цвет дублируется текстом/иконкой |
| Dialog | ui-kit | closed, open, modal, focus-trapped | `role="dialog"`, `aria-modal`, `aria-labelledby` |
| ConfirmDialog | ui-kit | closed, open, confirming, typed-mismatch, busy | `role="dialog"`, `aria-modal`, typed-confirm label linked, confirm disabled on mismatch, Esc cancels |
| Avatar | ui-kit | image, initials, fallback, sm/md/lg | alt/инициалы; декоративный — `aria-hidden` |
| Select | ui-kit | closed, open, disabled, error | label, `aria-expanded`, error text |
| Tab | ui-kit | default, active, disabled | `role="tab"`, `aria-selected` |
| InputGroup | ui-kit | default, focus, error, disabled | label + error + hint |
| SearchInput | ui-kit | default, focus, loading, disabled | `aria-label`/placeholder + clear |
| TextInput | ui-kit | default, focus, error, disabled, readonly | label, error, disabled semantics |
| ExpandableSection | ui-kit | collapsed, expanded, disabled | `aria-expanded`, control label |
| Toast | ui-kit | info, success, warning, error, dismissed | `role="status"`/`alert`, dismiss button |
| GraphVisualization | organism | loading, empty, graph, table, error, 2d, 3d, tbox, abox, neighborhood, legend, expanded, webgl-unavailable | keyboard/table fallback; 2D default, lazy Three.js 3D canvas with deterministic z and token colors, directed edges rendered as solid crossed 3D ribbon arrows with cone arrowheads at the target (no dashed ribbons), deterministic minimum node spacing (12 node radii) so dense neighborhoods do not pile up, denser linear fog so far nodes fade into the background, selected node as a red sphere, hover highlight for nodes and edges, staged selection change (new node turns red first, then the layout animates), 3D disabled with explanation when WebGL unavailable; edge legend (`subclass_of` solid `--primary`, `object_property` dashed `--status-warning`, `datatype_property` dotted `--text-muted`); Lucide node icons (`aria-hidden`); accessible expand toggle (`graph-expand-toggle`, `aria-pressed`, Escape returns focus, `fitView()` after `nextTick`); `graph-kind-toggle` TBox/ABox; `graph-view-toggle` 2D/3D; `graph-scope-toggle` full/neighborhood with selected-class root centered, depth 1/2/3/5/10, progressive node expand/collapse; real deterministic Dagre(default)/Grid/Circular layout with `centerNodeId`, Web Worker above 300 visible nodes and sync fallback; status bar visible/total |
| ClassTree | organism | loading, empty, tree, filtered, selected, favorites, list, expanded, collapsed, error, moving, move-pending, move-error, move-success | classic Vuetify-style recursive TreeView: no bullet glyphs, Lucide chevrons + 24px indentation, compact leaf spacer, Lucide class icon, vertical/horizontal guide lines per nesting level, row-level hover/selected background (selected row uses `--primary-text` on `--primary-muted`), `role="tree"`/`treeitem`/`group` + `aria-level`/`aria-expanded`/`aria-selected` on the same focusable row, roving tabindex and Arrow/Home/End/Enter/Space; touch target ≥44px on mobile; toolbar `role="toolbar"` with `workspace-create-class`, `class-tree-favorites` (`aria-pressed`), `class-tree-view-toggle` (Tree/List), `class-tree-expand-toggle` (single control switching Expand all ↔ Collapse all); перемещение класса (`move-class`) сохраняет parent через backend, статус перемещения `data-testid="organism-class-tree-move-status"` (`data-state="pending\|success\|error"`), при потере наследуемых свойств — предупреждение в `ConfirmDialog` до применения, циклический/невалидный target показывает доступную ошибку и не меняет дерево |
| PropertyPanel | organism | loading, empty, general, properties, relations, history, blame, error, viewing, editing, saving, deleting, annotation-open | shared `Tab` (`role="tab"`/`aria-selected`, `data-testid="property-panel-tab-${id}"` для `general`/`properties`/`relations`/`history`/`blame`, strip wraps without clipping), shared `GhostButton`/`PrimaryButton`/`IconButton`/fields, single landmark, one vertical scroll container; edit/delete actions для класса/свойства/индивида (`data-testid="organism-property-panel-edit"`, `organism-property-panel-delete`), inline save/cancel (`organism-property-panel-save`, `organism-property-panel-cancel`) с обязательной валидацией label/id, удаление через `ConfirmDialog`, редактирование значений свойств индивида (add/remove literal и reference) с `organism-property-panel-value-add`/`organism-property-panel-value-remove` (remove via `IconButton` + `X`), кнопка аннотации `organism-property-panel-add-annotation`; свойства класса в Properties tab кликабельны (`organism-property-panel-property-link` → `select-property`); creating property for selected class via `workspace-create-property` |
| AboxBulkToolbar | organism | hidden-at-zero, visible, edit, export, delete, clear, disabled | contextual bulk bar под Objects toolbar; shared `GhostButton`/`GhostButton variant="danger"`; `data-testid="abox-bulk-edit"`, `abox-bulk-export`, `abox-bulk-delete`, `abox-bulk-clear`; `aria-live` count; hidden when selection is zero; no horizontal overflow at 375px |
| AboxObjectsToolbar | organism | default, columns-open, sort-open, filter-open, filter-active, paginated, empty, disabled | `role="toolbar"` `aria-label="ontology_workspace.objects_toolbar_label"`; `workspace-create-individual`, `abox-columns-toggle` (Name/Type/Id persisted per ontology, default Name+Type), `abox-sort-toggle` (Name/Type/Id asc/desc/reset, active indicator/`aria-pressed`), `abox-filter-toggle` (name search + class selector + clear), `abox-class-select`, `abox-page-size` (10/25/50/100), `abox-page-prev`/`abox-page-next`/`abox-page-info`; no class-only favorites/tree/expand buttons; accessible names and keyboard focus; Редактор онтологии загружает `GET /ontologies/:id/properties` и сохраняет домены/ranges/xsd_type/characteristics/annotations при редактировании свойства; ошибки только через `useErrorPresentation` |
| AiSuggestionPanel | organism | idle, loading, suggestions, empty, error | confidence text, accept/reject labels |
| BatchUploader | organism | idle, dragging, uploading, partial, error | input/file label, progress text |
| ApplyProgressModal | organism | idle, applying, success, partial, error | modal focus trap, live region |
| ConflictResolver | organism | idle, conflict, resolved, error | choice labels, apply/cancel |
| SequencePreviewRow | organism | default, editing, selected, disabled | edit button accessible name |
| RevisionContextSwitcher | organism | loading, closed, open, searchable, dirty-confirm, read-only, error | `aria-expanded`, listbox/option, Esc closes, focus returns to trigger |
| CommitChangesDialog | organism | closed, open, validating, submitting, unavailable, error | required message, focus trap, Esc closes, input preserved on error |
| SemanticDiffView | organism | loading, empty, error, filtered, swapped, semantic, raw | group headings, counts, search, status icon+label (not color-only) |
| DiffEntityTree | organism | default, selected, filtered, empty | tree/listbox keyboard navigation |
| DiffEntityDetail | organism | added, removed, modified, comment-open, viewed | IRI/label/details, inline thread, Viewed checkbox |
| DiffCommentThread | organism | idle, submitting, comments, resolved, unavailable, error | thread region label, reply/resolve accessible names |
| MergeRequestHeader | organism | open, merged, closed, loading, error | state badge text + icon, branch names |
| MergeRequestSidebar | organism | default, blocked, conflict, loading, unavailable | metadata list, conflict link |
| MergeRequestTimeline | organism | loading, empty, events, comments, error | ordered list, @mention links |
| ChecksList | organism | loading, passed, failed, warning, rerun, empty, error | `aria-live` summary, icon+text statuses |
| ReviewActions | organism | maintainer, editor-disabled, viewer-disabled, submitting, approved, changes-requested | disabled explanation, focus management |
| InboxList | organism | loading, empty, error, filtered, unread, done | `j`/`k`/Enter, result count live region |
| CommandPalette | organism | closed, open, loading, results, empty, error | combobox/listbox, `aria-activedescendant`, Esc focus return |
| EntityHistoryPanel | organism | loading, empty, commits, blame, diff, error | tab semantics, copy feedback |
| OnboardingChecklist | organism | incomplete, complete, dismissed, unavailable | checkbox/links, skip action |
| ReleaseList | organism | loading, empty, published, publishing, error, unavailable | immutable public link, changelog, diff link |
| PageHeader | layout | default, with-actions, loading, error | один `h1` на страницу, действия с доступными именами |
| ProjectPage | layout | default, narrow, breadcrumbs, tabs, with-actions | единый каркас проектной страницы: `PageShell` + `PageHeader` с breadcrumbs, tabs slot и body; сохраняет padding/gap/max-width `PageShell` |
| ProjectContextBar | layout | default, named-region | строка контекста проекта/ветки/ревизии; `role="region"` только при переданном `aria-label`, без безымянного landmark |
| AnnotationDialog | dialog | idle, submitting, success, error | `role="dialog"`, `aria-modal`, props `ontologyId`, `targetId`, `refName` (Vue reserves `ref`); поля target/property/value, `data-testid="dialog-annotation-target"`, `dialog-annotation-submit`, `dialog-annotation-error`; вызов реального API `POST /ontologies/:id/annotations` и обновление панели сущности после успеха |
| Breadcrumbs | layout | default, loading, invalid-context | `nav aria-label`, текущий пункт `aria-current="page"`, без UUID при доступном имени |
| Skeleton | ui-kit | loading, lines, circle | `role="status"`, `aria-busy="true"`, `data-testid="ui-kit-skeleton"`, полосы `aria-hidden`; `prefers-reduced-motion` отключает shimmer |
| EmptyState | ui-kit | default, with-cta | `role="status"`, `data-testid="ui-kit-empty-state"`, `data-state="default\|with-cta"`, заголовок + пояснение + действие |
| ErrorState | ui-kit | error, retry, offline | `role="alert"`, `data-testid="ui-kit-error-state"`, Retry `data-testid="ui-kit-error-state-retry"`, текст из `describeApiError`, иконка offline |
| RouteErrorBoundary | layout | idle, error, retrying | `data-testid="layout-route-error-boundary"`, `data-state="error"`, `data-error-kind="render\|chunk"`, Retry/reload, без дублирования toast |
| RouteProgress | layout | idle, busy | `role="status"`/`aria-busy`, текст для скринридера, отключается при `prefers-reduced-motion` |
| ErrorCenter | layout | empty, errors, warning, dismissing, cleared | Глобальный центр ошибок в `AppShell`: монтируется один раз, читает только `useErrorPresentation` (`activeErrors`/`hasErrors`), `role="region"` + `aria-label`, элементы `role="alert"`/`role="status"` по severity, показывает mapped `code` + `message` (никогда raw server text), `data-testid="ui-kit-error-center"`, элемент `data-testid="ui-kit-error-center-item"`, dismiss `data-testid="ui-kit-error-center-dismiss"`, clear all `data-testid="ui-kit-error-center-clear"`; при пустом списке не рендерится и не резервирует место |
| StarButton | organism | idle, starred, pending, disabled, error | одно доступное имя + счётчик, `aria-pressed` |
| ForkQuickStart | dashboard | loading, empty, cards, forking, error | карточки используют typed `demoProjects` (`id, name, description, classCount?, propertyCount?, domain?`); каждая карточка содержит actionable кнопку форка `data-testid="dashboard-fork-quick-start-fork"` с доступным именем проекта, состояние `forking` (`aria-busy`) и переход в созданный проект; пустой список не рендерит карточки-заглушки |
| GroupProjectsList | page | loading, empty, projects, error | строки проектов группы — ссылки на `/project/:id/overview`, участники — ссылки/имена; `data-testid="page-group-detail-projects"`, `page-group-detail-members` |
| AddMemberForm | page | closed, open, submitting, validation-error, error, success | форма добавления участника на `MembersPage`: user id/username + role select (Owner, Maintainer, Developer, Reporter, Guest), `data-testid="page-members-add"`, `page-members-add-submit`, inline/error только mapped кодами; роли подписаны единообразно на Members и Overview |
| SponsorshipPanel | organism | available, disabled, submitting, error | disabled-токены, пояснение недоступности |

## Overlay, scrim и focus contract

- Scrim модала, `CommandPalette` и `MobileNavDrawer` покрывает весь viewport, включая topbar (`z-overlay` выше `z-topbar`), использует `var(--overlay-scrim)`.
- Одновременно активен только один modal/palette/drawer слой; фон получает `inert`/`aria-hidden` и не достигается клавиатурой.
- Фокус возвращается на триггер при закрытии по Esc, кнопке закрытия или клику по scrim; после закрытия палитры на триггере поиска не остаётся видимого focus-ring, если фокус не вернулся.
- Disabled-контролы используют пару `--disabled-bg`/`--disabled-fg`/`--disabled-border`; `:disabled` и `aria-disabled` согласованы, cursor не подразумевает кликабельность.
- Select: placeholder отображается `--text-muted` и не является выбранным значением; `aria-expanded`/`aria-controls` присутствуют.
- Минимальная цель `--target-min-size` (24px) для визуальных контролов и `--touch-target` (44px) для touch-областей.

## Lattice core primitives (dark / light / high-contrast)

| Компонент | Sizes | Обязательные состояния | Доступность |
|---|---|---|---|
| Button (PrimaryButton, GhostButton, IconButton) | sm 32px, md 40px, lg 44px (mobile hit area ≥ var(--touch-target)) | default, hover, active, focus-visible, pressed, disabled, loading, destructive | `:disabled`/`aria-disabled`, `aria-busy` при loading, `aria-pressed` + `icon-btn--pressed` (`--primary-muted`/`--primary-text`), иконка-контрол с accessible name |
| Input (TextInput, InputGroup, SearchInput) | sm 32px, md 40px, lg 44px | default, hover, focus-visible, error, disabled, readonly, filled | label, `aria-describedby` для hint/error, `aria-invalid`, ошибка текстом |
| Select | sm 32px, md 40px, lg 44px | closed, open, hover, focus-visible, error, disabled | label, `aria-expanded`, `aria-controls`, option roles |
| DropdownMenu | trigger + menu, item 36px min | closed, open, hover, focus-visible, disabled, selected, danger | trigger `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; `role="menu"`/`menuitem`; ArrowUp/Down/Home/End, Enter/Space, Escape closes with focus return, outside click closes, disabled items skipped |
| Dialog | max-width 480/640/800px | closed, open, entering, focus-trapped, error | `role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-describedby`, focus inside, Tab trap, Esc close, focus return |
| ConfirmDialog | max-width 480px | closed, open, typed-mismatch, busy | preview → confirm → execute; typed confirmation for irreversible actions; safe cancel returns focus to trigger; `data-testid="confirm-dialog-*"` |
| Tabs (Tab / SegmentedControl) | sm/md | default, hover, active/selected, focus-visible, disabled | `role="tablist"`, `role="tab"`, `aria-selected`, arrow-key navigation |
| DataTable | compact/comfortable | loading, empty, error, populated, sorted, row-hover, row-focused | sortable header `aria-sort`, keyboard row activation, horizontal scroll wrapper на 320px, sticky header |
| Toast | info/success/warning/error | entering, visible, dismissed, paused-on-hover | `role="status"` (polite) / `role="alert"` (urgent), не перекрывает sticky-контролы, dismiss с accessible name |
| StatusBadge | sm/md | neutral, info, success, warning, error | цвет дублируется иконкой и текстом; не только цвет |
| Skeleton / EmptyState / ErrorState | ui-kit | loading, empty, error+retry | `aria-busy`, `data-testid="ui-kit-*"`, текст сообщения, действие восстановления |

Общие правила: focus ring `2px solid var(--border-focus)` + offset 2px; pressed/hover не сдвигают layout; motion 120–180ms; `prefers-reduced-motion` отключает переходы.

## Правила

- `data-testid`: `<layer>-<component>-<action>` (например, `ui-kit-primary-button-submit`, `organism-class-tree-toggle`).
- Цвет не является единственным индикатором состояния.
- `prefers-reduced-motion` отключает необязательные переходы.
- Состояния loading/empty/error должны иметь текстовое сообщение и действие восстановления.
- Planned components above enter `design/manifest.json` only after their `.vue` file exists and `pnpm manifest:generate` runs; add them to `organisms` in `design/gui-tree.yaml` in the same task.
- Редактор онтологии: three-panel ArchiGraph.MIR-inspired модель — слева ClassTree с toolbar (create/favorites/tree-list/expand-collapse), в центре переключатель Objects/Graph (TBox/ABox, 2D/3D, 2D full/neighborhood), справа entity-card PropertyPanel с Back-контекстом; desktop grid `--workspace-tree-width` / `minmax(0, 1fr)` / `--workspace-inspector-width` с функциональными resize-ручками (200–480 / 260–520, hidden ≤1280px); ниже `--drawer-breakpoint` дерево и инспектор открываются как drawers; fullscreen toggle (`workspace-page--fullscreen`) разворачивает редактор на viewport; пустой group rail не резервирует ширину.
- Author profile и public ontology используют standalone-режим (`shell: false`), без навигации авторизованного workspace.
- Deployments: ровно один фильтр «Показать остановленные» (`data-testid="page-deployments-show-stopped"`) с одним controlled state; строка развёртывания показывает читаемое имя онтологии/проекта (`data-testid="deployments-row-name"`), читаемого автора (`data-testid="deployments-row-author"`) и статус один раз (`data-testid="deployments-row-status"`); UUID/raw user id в пользовательских строках не выводятся.
- Group navigation: страница `/dashboard/groups` оформлена как панель в стиле GitLab с вкладками Member/Inactive, поиском и сортировкой; строки групп — ссылки на `/dashboard/groups/:id` (`data-testid="page-groups-row-link"`), содержат иконку типа, аватар, видимость, бейдж роли, описание, счётчики, время создания и меню действий; вложенные группы раскрываются с отступом 24px за каждый уровень вложенности; вложенные проекты в дереве групп не отображаются, у листовых групп без подгрупп нет переключателя раскрытия; пиктограммы счётчиков подгрупп/проектов/участников показывают всплывающие подсказки при наведении и фокусе; справа под счётчиками выводится локализованное относительное время создания группы; на `/dashboard/groups/:id` sidebar показывает групповую навигацию, а не project-маршруты с group id; плитки «Проекты»/«Участники» содержат списки и ссылки.
- Global error center монтируется в `AppShell` один раз; локальные `ErrorState` для ошибок загрузки страниц остаются, один и тот же ошибок не дублируется в ErrorCenter.
- Forms and pages: общий слой `src/styles/unification.css` задаёт единые `.ui-card`, `.ui-form-card`, `.ui-form`, `.ui-field`, `.ui-label`, `.ui-input`, `.ui-select`, `.ui-textarea`, `.ui-help`, `.ui-error-text`, `.ui-form-actions`, `.ui-btn-primary`/`.ui-btn-secondary`/`.ui-btn-danger`, `.ui-choice-list`/`.ui-choice-card` и `.ui-toolbar`/`.ui-filter-box`; страницы и диалоги не дублируют геометрию и состояния контролов в scoped-стилях. Детерминированный гейт `pnpm style:unification` проверяет все `.vue`-компоненты, страницы и формы: запрещает локальные базовые определения shared control-классов, raw `<button>` на страницах/в формах и raw form-контролы без `ui-*`/`form-*` класса; обязательные общие примитивы должны присутствовать в `design/manifest.json`.
