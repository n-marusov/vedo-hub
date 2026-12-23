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

## Правила

- `data-testid`: `<layer>-<component>-<action>` (например, `ui-kit-primary-button-submit`, `organism-class-tree-toggle`).
- Цвет не является единственным индикатором состояния.
- `prefers-reduced-motion` отключает необязательные переходы.
- Состояния loading/empty/error должны иметь текстовое сообщение и действие восстановления.
- Planned components above enter `design/manifest.json` only after their `.vue` file exists and `pnpm manifest:generate` runs; add them to `organisms` in `design/gui-tree.yaml` in the same task.
