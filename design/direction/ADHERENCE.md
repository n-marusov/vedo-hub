# Direction Adherence — Lattice v3

| Рекомендация skill | Решение | Причина / где зафиксировано |
|---|---|---|
| App Shell (Sidebar + Table + Detail) | adopted | `design/gui-tree.yaml`, `design/tokens.json` layout tokens |
| Minimalism & Swiss Style | adopted | `design/tokens.json` spacing/typography |
| Developer Tool / IDE | adopted | dark default, Inter UI + JetBrains Mono code, dense layout |
| Dark background `#0F172A`, card `#1B2336`, accent `#22C55E` | modified | Lattice graphite canvas `#090B10`, surfaces `#10131A`/`#161A23`, cobalt `#3F5BE0` (`design/tokens.json` semantic dark) |
| Light background `#F8FAFC`, card `#FFFFFF`, ring `#2563EB` | modified | Porcelain `#F7F8FA`, white surfaces, dark-enough cobalt `#2F4AD0` (6.56:1 on background) |
| JetBrains Mono headings / IBM Plex Sans body | modified | Inter for UI/headings; JetBrains Mono only code/IDs/SPARQL/SHACL/diff; self-hosted WOFF2 |
| Light accent `#22C55E` as text | rejected | Lattice uses cobalt families; green reserved for success/emerald semantics |
| Dark border `#475569` | modified | `#5C667A` (≥3:1 on card `#10131A`); light `#7C879B` (3.41:1 on background) |
| Destructive `#EF4444` | modified | Dark `#D63A41` with white text (4.63:1); light `#C4282E` (5.7:1 with white) |
| Motion level 2 / 200-250ms / subtle scroll reveal | modified | 120–180ms micro-transitions; scroll reveal rejected for app routes (landing only) |
| `prefers-reduced-motion` | adopted | generated CSS `@media (prefers-reduced-motion: reduce)` |
| High contrast | adopted | generated CSS `@media (prefers-contrast: high)` |
| Tailwind/React | rejected | Vue 3 + CSS custom properties remain per ADR |
| Penpot/Figma as source of truth | rejected | external drafts only; contract-first in Git |
| `.pen` as canonical design | rejected | archived read-only after parity audit |
| Light mode default | rejected | dark is default (`:root`), light is `[data-theme="light"]` |
