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

## Правила

- `data-testid`: `<layer>-<component>-<action>` (например, `ui-kit-primary-button-submit`, `organism-class-tree-toggle`).
- Цвет не является единственным индикатором состояния.
- `prefers-reduced-motion` отключает необязательные переходы.
- Состояния loading/empty/error должны иметь текстовое сообщение и действие восстановления.
