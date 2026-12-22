# Дизайн-система VEDO Core — contract-first

Источник истины UI-дизайна — артефакты в репозитории, а не внешний графический редактор. Решение зафиксировано в `specs/adr/ADR-DES.UI.design-system-contract.md` и заменяет Pencil/`.pen`-процесс.

## Канонические артефакты

| Артефакт | Назначение | Изменение |
|---|---|---|
| `design/tokens.json` | DTCG-подобный контракт токенов: primitive, semantic dark/light, highContrast | Вручную/через MR; после изменения — `pnpm tokens:generate` |
| `design/manifest.json` | Компонентный манифест: layer, props, slots, events, states, testids | Генерируется из SFC: `pnpm manifest:generate` |
| `design/gui-tree.yaml` | Страницы, маршруты, shell, организмы, диалоги | Вручную; проверяется `pnpm gui-tree:validate` |
| `design/direction/` | Зафиксированное направление ui-ux-pro-max: dark/light JSON, MASTER, ADHERENCE | Неизменяемые JSON + документация |
| `design/UI-ACCEPTANCE.md` | Критерии приёмки UI и правила review | Вручную |
| `design/component-states.md` | Матрица состояний 20 core-компонентов | Вручную + manifest |
| `design/pen-parity.md` | Parity-аудит страниц `.pen` перед архивированием | Исторический артефакт миграции |
| `design/archive/pen/` | Read-only архив прежних `.pen` и старого README | Не изменять; новые `.pen` не создаются |

## Поток изменений

1. Измените `design/tokens.json` или Vue-компонент.
2. Выполните:
   ```bash
   cd apps/services/frontend
   pnpm tokens:generate
   pnpm manifest:generate
   pnpm tokens:check
   pnpm token-contrast
   pnpm token-lint
   pnpm manifest:check
   pnpm gui-tree:validate
   ```
3. Проверьте UI в браузере (dark/light, 375px, reduced-motion) и приложите доказательства в MR.
4. Изменения в `specs/` коммитятся отдельно (submodule), затем пересобираются `specs/manifest.json` и `specs/index/**`.

## Границы

- Vue 3 + Vite + TypeScript; CSS custom properties — механизм темизации. Tailwind/React не вводятся этим процессом.
- Внешние редакторы (Penpot, Figma и др.) допустимы только как черновики и требуют отдельного ADR; единственная копия дизайна должна быть в Git.
- `design/vedo-core-logo-1.jpg` — бренд-ассет, не является `.pen`-артефактом.

## Связанные документы

- `specs/adr/ADR-DES.UI.design-system-contract.md`
- `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`
- `.ai-factory/plans/feature-ui-design-system-contract.md`
- `.ai-factory/plans/pen-to-design-system-contract-migration.md`
- `design/UI-ACCEPTANCE.md`
