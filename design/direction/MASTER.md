# VEDO Core — MASTER (UI direction)

## Pattern

App Shell: sidebar/top navigation, filter/search, KPI/status strip, primary data table, detail panel. Prioritize scan speed, keyboard navigation and data density.

## Style

Minimalism & Swiss Style. Enterprise/developer tool; high contrast, geometric grid, essential controls, no decorative noise.

## Colors

| Role | Dark | Light |
|---|---|---|
| Background | `#0F172A` | `#F8FAFC` |
| Foreground | `#F8FAFC` | `#0F172A` |
| Card | `#1B2336` | `#FFFFFF` |
| Accent/action fill | `#22C55E` | `#15803D` |
| On accent | `#052E16` | `#FFFFFF` |
| Muted foreground | `#94A3B8` | `#475569` |
| Border | `#64748B` | `#7C8CA3` |
| Destructive | `#EF4444` | `#DC2626` |

Полные семантические роли — в `design/tokens.json`.

## Typography

- Headings/code: `JetBrains Mono` (500/600), fallback `IBM Plex Mono, monospace`.
- Body: `IBM Plex Sans` (400/500), fallback `system-ui, -apple-system, sans-serif`.
- Latin + Cyrillic subsets; self-hosted/offline; `font-display: swap` при добавлении файлов шрифтов.

## Spacing / motion

- Spacing scale: 2/4/8/12/16/24/32 px (`--space-0`…`--space-8`, plus 12/16 rem).
- Radius: sm 4, md 8, lg 12, xl 16, full 9999 px.
- Motion: fast 200ms, normal 250ms, slow 350ms; easing `cubic-bezier(0.2, 0, 0, 1)`; respect `prefers-reduced-motion`.
- Motion level 2: subtle hover/focus transitions; no decorative scroll choreography in app routes.

## Avoid

- Light mode as default without explicit user preference; low-contrast muted text; raw hex in components; layout-shifting press animations; emoji as structural icons.
- Only one theme verified; missing focus-visible; slow/janky transitions.

## Pre-delivery checklist

- [ ] No emoji as icons; use `@lucide/vue`.
- [ ] Interactive elements have hover/focus-visible/disabled states.
- [ ] Text contrast ≥ 4.5:1; boundary/focus ≥ 3.0:1.
- [ ] `prefers-reduced-motion` respected.
- [ ] Check 375px, 768px, 1024px, 1440px.
- [ ] Check dark and light independently.
