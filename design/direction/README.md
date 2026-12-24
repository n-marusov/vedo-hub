# UI Direction — VEDO Core (Lattice v3)

Направление перегенерировано через `ui-ux-pro-max` 2026-12-23 и является design authority для UI-работ по `ADR-DES.UI.design-system-contract`.

## Параметры

- Dials: `--density 9`, `--motion 2`, `--variance 3`
- Dark query: `developer tool ontology editor dark mode cobalt graphite`
- Light query: `developer tool ontology editor light mode cobalt porcelain`
- Результат: `Developer Tool / IDE`, `App Shell (Sidebar + Filterable Data Table + Detail Panel)`, `Minimalism & Swiss Style`
- Typography: `Inter` (UI/headings) + `JetBrains Mono` (code/IDs/SPARQL/SHACL/diff)
- Python: 3.13.5, skill: `.agents/skills/ui-ux-pro-max/scripts/search.py`

## Lattice v3 решения

- Палитра: graphite canvas `#090B10`, surfaces `#10131A` / `#161A23`, cobalt action `#3F5BE0`, семантические семейства cyan/violet/amber/emerald/rose.
- Light mode: porcelain `#F7F8FA`, белые поверхности, cobalt `#2F4AD0`.
- Сетка/радиусы: 4/8px spacing, radii 6/10/14px, quiet shadows.
- Motion: 120–180ms, `cubic-bezier(0.2, 0, 0, 1)`.
- Layout: sidebar 240/64px, topbar 56px, workspace panes 280/340px с drawer-порогом 1024px.

## Файлы

- `dark.json` — DTCG-вывод skill для dark (immutable).
- `light.json` — DTCG-вывод skill для light (immutable).
- `MASTER.md` — сводка направления и принятых решений.
- `ADHERENCE.md` — таблица «рекомендация → adopted/modified/rejected → причина».

Не редактируйте `dark.json`/`light.json` вручную; при смене направления перегенерируйте их и обновите `ADHERENCE.md` и `design/tokens.json`.
