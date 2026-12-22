# Direction Adherence

| Рекомендация skill | Решение | Причина / где зафиксировано |
|---|---|---|
| App Shell (Sidebar + Table + Detail) | adopted | `design/gui-tree.yaml`, `apps/services/frontend/src/components/organisms` |
| Minimalism & Swiss Style | adopted | `design/tokens.json`, spacing/typography |
| Developer Tool / IDE | adopted | dark default, mono headings, dense layout |
| Dark background `#0F172A`, card `#1B2336`, accent `#22C55E` | adopted | `design/tokens.json` semantic dark |
| Light background `#F8FAFC`, card `#FFFFFF` | adopted | `design/tokens.json` semantic light |
| Light accent `#22C55E` as text | modified | light text/accent `#15803D` (contrast 4.79:1 on `#F8FAFC`) |
| Dark border `#475569` | modified | dark border `#64748B` (3.29:1 on card `#1B2336`); light `#7C8CA3` (3.27:1 on `#F8FAFC`) |
| Destructive on dark | modified | fill `#EF4444`, foreground `#0F172A`, text `#F87171` for 4.5:1+ on dark surfaces |
| JetBrains Mono / IBM Plex Sans | adopted | `--font-family-heading`, `--font-family-sans`; offline/self-hosted policy in `MASTER.md` |
| Motion level 2 / 200-250ms | adopted | `--motion-fast`/`--motion-normal`, reduced-motion overrides |
| `prefers-reduced-motion` | adopted | generated CSS `@media (prefers-reduced-motion: reduce)` |
| High contrast | adopted | generated CSS `@media (prefers-contrast: high)` |
| GSAP scroll reveal | rejected for app routes | only landing (`publish-browse-ui`); app routes use CSS transitions |
| Tailwind/React | rejected | Vue 3 + CSS custom properties remain per ADR |
| Penpot/Figma as source of truth | rejected | external drafts only; contract-first in Git |
| `.pen` as canonical design | rejected | archived read-only after parity audit |
| Light mode default | rejected | dark is default (`:root`), light is `[data-theme="light"]` |
