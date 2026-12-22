# UI Direction — VEDO Core

Направление зафиксировано через `ui-ux-pro-max` 2026-12-22 и является design authority для UI-работ по `ADR-DES.UI.design-system-contract`.

## Параметры

- Dials: `--density 8`, `--motion 2`, `--variance 3`
- Dark query: `ontology knowledge graph editor developer tool data dense dark mode`
- Light query: `ontology knowledge graph editor developer tool data dense light mode`
- Результат: `Developer Tool / IDE`, `App Shell (Sidebar + Filterable Data Table + Detail Panel)`, `Minimalism & Swiss Style`
- Typography: `JetBrains Mono` (headings/code) + `IBM Plex Sans` (body)
- Python: 3.13.5, skill: `.agents/skills/ui-ux-pro-max/scripts/search.py`

## Файлы

- `dark.json` — DTCG-вывод skill для dark (immutable).
- `light.json` — DTCG-вывод skill для light (immutable).
- `MASTER.md` — сводка направления и принятых решений.
- `ADHERENCE.md` — таблица «рекомендация → adopted/modified/rejected → причина».

Не редактируйте `dark.json`/`light.json` вручную; при смене направления перегенерируйте их и обновите `ADHERENCE.md` и `design/tokens.json`.
