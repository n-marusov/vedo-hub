# CSS-переменные кастомизации темы — VEDO Core

> **Производный артефакт.** Единый источник дизайна: `design/tokens.json`. CSS-переменные генерируются командой `cd apps/services/frontend && pnpm tokens:generate` в `apps/services/frontend/src/styles/tokens.css`. Не редактируйте сгенерированный CSS вручную.

Переменные доступны для переопределения в on-premise и приватном облаке через `customer-overrides/theme.css`. Значения по умолчанию — dark; светлая тема задаётся атрибутом `[data-theme="light"]`.

## 1. Основные цветовые роли

| CSS-переменная | Токен | Dark | Light | Назначение |
|---|---|---|---|---|
| `--background` | `background` | `#0F172A` | `#F8FAFC` | Основной фон страниц |
| `--foreground` | `foreground` | `#F8FAFC` | `#0F172A` | Основной текст |
| `--card` | `card` | `#1B2336` | `#FFFFFF` | Фон карточек, сайдбаров |
| `--card-foreground` | `card-foreground` | `#F8FAFC` | `#0F172A` | Текст в карточках |
| `--popover` | `popover` | `#1B2336` | `#FFFFFF` | Фон поповеров, меню |
| `--popover-foreground` | `popover-foreground` | `#F8FAFC` | `#0F172A` | Текст в поповерах |
| `--muted` | `muted` | `#272F42` | `#E2E8F0` | Приглушённый фон |
| `--muted-foreground` | `muted-foreground` | `#94A3B8` | `#475569` | Второстепенный текст |
| `--accent` | `accent` | `#1E293B` | `#E2E8F0` | Акцентный фон |
| `--accent-foreground` | `accent-foreground` | `#F8FAFC` | `#0F172A` | Текст на accent |
| `--primary` | `primary` | `#22C55E` | `#15803D` | Заливка основного действия |
| `--primary-foreground` | `primary-foreground` | `#052E16` | `#FFFFFF` | Текст на primary |
| `--primary-text` | `primary-text` | `#22C55E` | `#15803D` | Текст-ссылки/акценты |
| `--primary-border` | `primary-border` | `#22C55E` | `#15803D` | Границы активных элементов |
| `--secondary` | `secondary` | `#1E293B` | `#E2E8F0` | Вторичный фон |
| `--secondary-foreground` | `secondary-foreground` | `#F8FAFC` | `#0F172A` | Текст на secondary |
| `--destructive` | `destructive` | `#EF4444` | `#DC2626` | Заливка опасного действия |
| `--destructive-foreground` | `destructive-foreground` | `#0F172A` | `#FFFFFF` | Текст на destructive |
| `--destructive-text` | `destructive-text` | `#F87171` | `#DC2626` | Текст ошибок/опасных действий |
| `--border` | `border` | `#64748B` | `#7C8CA3` | Границы и разделители |
| `--input` | `input` | `#64748B` | `#7C8CA3` | Границы полей ввода |
| `--ring` | `ring` | `#22C55E` | `#15803D` | Outline фокуса |
| `--surface-raised` | `surface-raised` | `#1B2336` | `#FFFFFF` | Приподнятая поверхность |

## 2. Семантические и статусные роли

| CSS-переменная | Dark | Light | Назначение |
|---|---|---|---|
| `--success` | `#22C55E` | `#15803D` | Успех |
| `--warning` | `#F59E0B` | `#B45309` | Предупреждение |
| `--info` | `#60A5FA` | `#1D4ED8` | Информация |
| `--agent` | `#A78BFA` | `#7C3AED` | AI-агент |
| `--tool` | `#06B6D4` | `#0E7490` | Инструменты |
| `--status-backlog` | `#94A3B8` | `#64748B` | Backlog |
| `--status-planning` | `#A78BFA` | `#7C3AED` | Planning |
| `--status-implementing` | `#F59E0B` | `#B45309` | Implementing |
| `--status-review` | `#60A5FA` | `#1D4ED8` | Review |
| `--status-ready` | `#06B6D4` | `#0E7490` | Ready |
| `--status-done` | `#22C55E` | `#15803D` | Done |
| `--status-failed` | `#EF4444` | `#DC2626` | Failed |

Полный набор (включая priority, legacy-алиасы и layout-токены) — в `design/tokens.json`.

## 3. Типографика

| CSS-переменная | Значение |
|---|---|
| `--font-family-sans` | `IBM Plex Sans, system-ui, -apple-system, sans-serif` |
| `--font-family-mono` | `JetBrains Mono, IBM Plex Mono, monospace` |
| `--font-family-heading` | `JetBrains Mono, IBM Plex Mono, monospace` |
| `--font-mono` | `var(--font-family-mono)` |
| `--font-size-xs` | `12px` |
| `--font-size-sm` | `14px` |
| `--font-size-base` | `16px` |
| `--font-size-lg` | `18px` |
| `--font-size-xl` | `20px` |
| `--font-size-2xl` | `24px` |
| `--font-size-3xl` | `30px` |

## 4. Движение и доступность

- `--motion-fast: 200ms`, `--motion-normal: 250ms`, `--motion-slow: 350ms`, `--motion-easing: cubic-bezier(0.2, 0, 0, 1)`.
- `@media (prefers-reduced-motion: reduce)` обнуляет длительности и `--transition-*`.
- `@media (prefers-contrast: high)` задаёт высококонтрастные переопределения для dark/light.
- Контраст: текст ≥ 4.5:1, границы/focus ≥ 3.0:1 — проверяется `pnpm token-contrast`.

## 5. Механизм переопределения

```css
/* customer-overrides/theme.css — загружается после styles/tokens.css */
:root {
  --primary: #1E40AF;
  --background: #F8FAFC;
  --font-family-sans: 'Raleway', system-ui, sans-serif;
}
```

Все переменные обязаны иметь fallback (значение по умолчанию). Не вводите новые имена переменных вне `design/tokens.json`.

## 6. История изменений

| Версия | Дата | Изменение |
|---|---|---|
| 3.0 | 2026-12-22 | Переход на contract-first: источник — `design/tokens.json`; новые dark/light палитры, action/destructive role split, motion и high-contrast |
| 2.0 | 2026-05-23 | Переписана под токены из прежнего дизайна (shadcn-совместимые имена) |
| 1.0 | 2026-05-18 | Начальная версия |
