# Core component states — 20 пилотных компонентов

Источник структуры — `apps/services/frontend/src/components/**`, `design/manifest.json` и `design/tokens.json`. Состояния должны быть реализованы и проверены в dark/light; для интерактивных элементов обязательны `focus-visible`, disabled-семантика и доступные имена.

| Компонент | Layer | Состояния | Ключевые testid / доступность |
|---|---|---|---|
| PrimaryButton | ui-kit | default, hover, focus-visible, disabled, loading | `aria-busy` при loading; `:disabled` |
| GhostButton | ui-kit | default, hover, focus-visible, disabled | кнопка/ссылка с доступным именем |
| Badge | ui-kit | default, info, success, warning, error | цвет дублируется текстом/иконкой |
| Dialog | ui-kit | closed, open, modal, focus-trapped | `role="dialog"`, `aria-modal`, `aria-labelledby` |
| Avatar | ui-kit | image, initials, fallback, sm/md/lg | alt/инициалы; декоративный — `aria-hidden` |
| Select | ui-kit | closed, open, disabled, error | label, `aria-expanded`, error text |
| Tab | ui-kit | default, active, disabled | `role="tab"`, `aria-selected` |
| InputGroup | ui-kit | default, focus, error, disabled | label + error + hint |
| SearchInput | ui-kit | default, focus, loading, disabled | `aria-label`/placeholder + clear |
| TextInput | ui-kit | default, focus, error, disabled, readonly | label, error, disabled semantics |
| ExpandableSection | ui-kit | collapsed, expanded, disabled | `aria-expanded`, control label |
| Toast | ui-kit | info, success, warning, error, dismissed | `role="status"`/`alert`, dismiss button |
| GraphVisualization | organism | loading, empty, graph, table, error | keyboard/table fallback |
| ClassTree | organism | loading, empty, tree, filtered, error | tree role, keyboard arrows |
| PropertyPanel | organism | loading, empty, properties, restrictions, usage, annotations, metadata, error | tabs + focus order |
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

## Lattice core primitives (dark / light / high-contrast)

| Компонент | Sizes | Обязательные состояния | Доступность |
|---|---|---|---|
| Button (PrimaryButton, GhostButton, IconButton) | sm 32px, md 40px, lg 44px (mobile hit area ≥ var(--touch-target)) | default, hover, active, focus-visible, disabled, loading, destructive | `:disabled`/`aria-disabled`, `aria-busy` при loading, иконка-контрол с accessible name |
| Input (TextInput, InputGroup, SearchInput) | sm 32px, md 40px, lg 44px | default, hover, focus-visible, error, disabled, readonly, filled | label, `aria-describedby` для hint/error, `aria-invalid`, ошибка текстом |
| Select | sm 32px, md 40px, lg 44px | closed, open, hover, focus-visible, error, disabled | label, `aria-expanded`, `aria-controls`, option roles |
| DropdownMenu | trigger + menu, item 36px min | closed, open, hover, focus-visible, disabled, selected, danger | trigger `aria-haspopup="menu"`, `aria-expanded`, `aria-controls`; `role="menu"`/`menuitem`; ArrowUp/Down/Home/End, Enter/Space, Escape closes with focus return, outside click closes, disabled items skipped |
| Dialog | max-width 480/640/800px | closed, open, entering, focus-trapped, error | `role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-describedby`, focus inside, Tab trap, Esc close, focus return |
| Tabs (Tab / SegmentedControl) | sm/md | default, hover, active/selected, focus-visible, disabled | `role="tablist"`, `role="tab"`, `aria-selected`, arrow-key navigation |
| DataTable | compact/comfortable | loading, empty, error, populated, sorted, row-hover, row-focused | sortable header `aria-sort`, keyboard row activation, horizontal scroll wrapper на 320px, sticky header |
| Toast | info/success/warning/error | entering, visible, dismissed, paused-on-hover | `role="status"` (polite) / `role="alert"` (urgent), не перекрывает sticky-контролы, dismiss с accessible name |
| StatusBadge | sm/md | neutral, info, success, warning, error | цвет дублируется иконкой и текстом; не только цвет |
| Skeleton / EmptyState / ErrorState | — | loading, empty, error+retry | `aria-busy`, текст сообщения, действие восстановления |

Общие правила: focus ring `2px solid var(--border-focus)` + offset 2px; pressed/hover не сдвигают layout; motion 120–180ms; `prefers-reduced-motion` отключает переходы.

## Правила

- `data-testid`: `<layer>-<component>-<action>` (например, `ui-kit-primary-button-submit`, `organism-class-tree-toggle`).
- Цвет не является единственным индикатором состояния.
- `prefers-reduced-motion` отключает необязательные переходы.
- Состояния loading/empty/error должны иметь текстовое сообщение и действие восстановления.
- Planned components above enter `design/manifest.json` only after their `.vue` file exists and `pnpm manifest:generate` runs; add them to `organisms` in `design/gui-tree.yaml` in the same task.
