# VEDO Core — MASTER (UI direction, Lattice v3)

## Pattern

App Shell: sidebar/top navigation, filter/search, KPI/status strip, primary data table, detail panel. Prioritize scan speed, keyboard navigation and data density.

## Style

Minimalism & Swiss Style. Enterprise/developer tool; high contrast, geometric grid, essential controls, no decorative noise.

## Colors

| Role | Dark | Light |
|---|---|---|
| Background | `#090B10` | `#F7F8FA` |
| Foreground | `#F3F5F9` | `#0B0E14` |
| Card | `#10131A` | `#FFFFFF` |
| Accent/action fill | `#3F5BE0` | `#2F4AD0` |
| On accent | `#FFFFFF` | `#FFFFFF` |
| Muted foreground | `#9AA3B5` | `#4A5464` |
| Border | `#5C667A` | `#7C879B` |
| Destructive | `#D63A41` | `#C4282E` |

Полные семантические роли — в `design/tokens.json`.

## Typography

- UI/headings: `Inter` (400/500/600), fallback `ui-sans-serif, system-ui, -apple-system, sans-serif`.
- Code/IDs/SPARQL/SHACL/diff: `JetBrains Mono` (400/500), fallback `ui-monospace, SFMono-Regular, monospace`.
- Latin + Cyrillic subsets; self-hosted/offline; `font-display: swap`.

## Spacing / motion

- Spacing scale: 4/8px rhythm (`--space-1`…`--space-16`).
- Radius: sm 6, md 10, lg 14, xl 20, full 9999 px.
- Motion: fast 120ms, normal 150ms, slow 180ms; easing `cubic-bezier(0.2, 0, 0, 1)`; respect `prefers-reduced-motion`.
- Motion level 2: subtle hover/focus transitions; no decorative scroll choreography in app routes.
- Layout: sidebar 240px expanded / 64px collapsed, topbar 56px, workspace tree 280px, inspector 340px, drawer breakpoint 1024px.

## Avoid

- Light mode as default without explicit user preference; low-contrast muted text; raw hex in components; layout-shifting press animations; emoji as structural icons.
- Only one theme verified; missing focus-visible; slow/janky transitions.

## Pre-delivery checklist

- [ ] No emoji as icons; use `@lucide/vue`.
- [ ] Interactive elements have hover/focus-visible/disabled states.
- [ ] Text contrast ≥ 4.5:1; boundary/focus ≥ 3.0:1.
- [ ] `prefers-reduced-motion` respected.
- [ ] Check 320px, 375px, 768px, 1024px, 1440px.
- [ ] Check dark and light independently.
