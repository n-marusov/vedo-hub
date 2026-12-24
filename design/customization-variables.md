# CSS-переменные кастомизации темы — VEDO Core

> **Производный артефакт.** Единый источник дизайна: `design/tokens.json`. CSS-переменные генерируются командой `cd apps/services/frontend && pnpm tokens:generate` в `apps/services/frontend/src/styles/tokens.css`. Не редактируйте сгенерированный CSS вручную.

Переменные доступны для переопределения в on-premise и приватном облаке через `customer-overrides/theme.css`. Значения по умолчанию — dark; светлая тема задаётся атрибутом `[data-theme="light"]`.

## 1. Основные цветовые роли (Lattice v3)

| CSS-переменная | Токен | Dark | Light | Назначение |
|---|---|---|---|---|
| `--background` | `background` | `#090B10` | `#F7F8FA` | Основной фон страниц |
| `--foreground` | `foreground` | `#F3F5F9` | `#0B0E14` | Основной текст |
| `--card` | `card` | `#10131A` | `#FFFFFF` | Фон карточек, сайдбаров |
| `--card-foreground` | `card-foreground` | `#F3F5F9` | `#0B0E14` | Текст в карточках |
| `--popover` | `popover` | `#161A23` | `#FFFFFF` | Фон поповеров, меню |
| `--popover-foreground` | `popover-foreground` | `#F3F5F9` | `#0B0E14` | Текст в поповерах |
| `--muted` | `muted` | `#1A1F2A` | `#EDF0F5` | Приглушённый фон |
| `--muted-foreground` | `muted-foreground` | `#9AA3B5` | `#4A5464` | Второстепенный текст |
| `--accent` | `accent` | `#1E2430` | `#E9ECF3` | Акцентный фон |
| `--accent-foreground` | `accent-foreground` | `#E8EBF2` | `#0B0E14` | Текст на accent |
| `--primary` | `primary` | `#3F5BE0` | `#2F4AD0` | Заливка основного действия |
| `--primary-foreground` | `primary-foreground` | `#FFFFFF` | `#FFFFFF` | Текст на primary |
| `--primary-text` | `primary-text` | `#8FA4FF` | `#2F4AD0` | Текст-ссылки/акценты |
| `--primary-border` | `primary-border` | `#3F5BE0` | `#2F4AD0` | Границы активных элементов |
| `--secondary` | `secondary` | `#161A23` | `#E9ECF3` | Вторичный фон |
| `--secondary-foreground` | `secondary-foreground` | `#E8EBF2` | `#0B0E14` | Текст на secondary |
| `--destructive` | `destructive` | `#D63A41` | `#C4282E` | Заливка опасного действия |
| `--destructive-foreground` | `destructive-foreground` | `#FFFFFF` | `#FFFFFF` | Текст на destructive |
| `--destructive-text` | `destructive-text` | `#FF8A8E` | `#B42328` | Текст ошибок/опасных действий |
| `--border` | `border` | `#5C667A` | `#7C879B` | Границы и разделители |
| `--input` | `input` | `#5C667A` | `#7C879B` | Границы полей ввода |
| `--ring` | `ring` | `#8FA4FF` | `#2F4AD0` | Outline фокуса |
| `--surface-raised` | `surface-raised` | `#161A23` | `#FFFFFF` | Приподнятая поверхность |

## 2. Семантические и статусные роли

| CSS-переменная | Dark | Light | Назначение |
|---|---|---|---|
| `--success` | `#3DD68C` | `#147A4E` | Успех |
| `--warning` | `#F5B04A` | `#9A5B06` | Предупреждение |
| `--info` | `#7BA7FF` | `#2456C9` | Информация |
| `--agent` | `#B08CFF` | `#6D28D9` | AI-агент |
| `--tool` | `#4FD1E0` | `#0E7490` | Инструменты |
| `--status-backlog` | `#8B94A7` | `#64707F` | Backlog |
| `--status-planning` | `#B08CFF` | `#6D28D9` | Planning |
| `--status-implementing` | `#F5B04A` | `#9A5B06` | Implementing |
| `--status-review` | `#7BA7FF` | `#2456C9` | Review |
| `--status-ready` | `#4FD1E0` | `#0E7490` | Ready |
| `--status-done` | `#3DD68C` | `#147A4E` | Done |
| `--status-failed` | `#FF6B70` | `#C4282E` | Failed |

Полный набор (включая priority, graph/diff-семейства, legacy-алиасы и layout-токены) — в `design/tokens.json`.

## 3. Типографика

| CSS-переменная | Значение |
|---|---|
| `--font-family-sans` | `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` |
| `--font-family-mono` | `JetBrains Mono, ui-monospace, SFMono-Regular, monospace` |
| `--font-family-heading` | `Inter, ui-sans-serif, system-ui, -apple-system, sans-serif` |
| `--font-mono` | `var(--font-family-mono)` |
| `--font-size-xs` | `12px` |
| `--font-size-sm` | `13px` |
| `--font-size-base` | `14px` |
| `--font-size-lg` | `17px` |
| `--font-size-xl` | `20px` |
| `--font-size-2xl` | `24px` |
| `--font-size-3xl` | `30px` |

Правило типографики: `Inter` используется для всего UI (заголовки, подписи, кнопки, поля, select), `JetBrains Mono` — только для кода, ID, SHA, IRI, SPARQL, SHACL, diff и `kbd`. Оба шрифта self-hosted WOFF2 (Latin + Cyrillic), runtime font CDN и hardcoded font stacks запрещены; `input`/`select`/`textarea`/`button` наследуют UI-шрифт.

### Элементы управления

| CSS-переменная | Значение | Назначение |
|---|---|---|
| `--control-height-sm` | `32px` | компактные кнопки, поля, фильтры, вкладки |
| `--control-height-md` | `40px` | основной размер кнопок, input, select, search |
| `--control-height-lg` | `44px` | крупные действия и touch target |

Базовые элементы управления используют `radius-md` (10px), фон `surface-sunken`, hover-границу `primary-border`, focus-visible 2px и состояния disabled/loading. Нативные `select`/`checkbox`/`radio` следуют теме через `color-scheme` и `accent-color`.

## 4. Движение и доступность

- `--motion-fast: 120ms`, `--motion-normal: 150ms`, `--motion-slow: 180ms`, `--motion-easing: cubic-bezier(0.2, 0, 0, 1)`.
- `@media (prefers-reduced-motion: reduce)` отключает transitions, animations и spinner (длительности обнуляются).
- `@media (prefers-contrast: high)` задаёт высококонтрастные переопределения для dark/light.
- Контраст: текст ≥ 4.5:1, границы/focus ≥ 3.0:1 — проверяется `pnpm token-contrast`.

## 5. Layout-токены

| CSS-переменная | Значение |
|---|---|
| `--sidebar-width` | `240px` |
| `--sidebar-compact-width` | `64px` |
| `--header-height` | `56px` |
| `--workspace-tree-width` | `280px` |
| `--workspace-inspector-width` | `340px` |
| `--workspace-bottom-height` | `220px` |
| `--drawer-breakpoint` | `1024px` |
| `--touch-target` | `44px` |

## 6. Механизм переопределения

```css
/* customer-overrides/theme.css — загружается после styles/tokens.css */
:root {
  --primary: #2F4AD0;
  --accent: #1E2430;
  --font-family-sans: 'Raleway', system-ui, sans-serif;
}
```

Все переменные обязаны иметь fallback (значение по умолчанию). Не вводите новые имена переменных вне `design/tokens.json`.

## 7. История изменений

| Версия | Дата | Изменение |
|---|---|---|
| 3.2 | 2026-12-24 | control-height 32/40/44px, единый UI-шрифт Inter и политика JetBrains Mono только для кода/ID, color-scheme/accent-color, удаление legacy `--spacing-*` |
| 3.1 | 2026-12-23 | Lattice v3: graphite/cobalt palette, Inter + JetBrains Mono, 6/10/14px radii, 120–180ms motion, layout/workspace tokens |
| 3.0 | 2026-12-22 | Переход на contract-first: источник — `design/tokens.json`; новые dark/light палитры, action/destructive role split, motion и high-contrast |
| 2.0 | 2026-05-23 | Переписана под токены из прежнего дизайна (shadcn-совместимые имена) |
| 1.0 | 2026-05-18 | Начальная версия |
