# Дизайн-система VEDO Core — contract-first

Источник истины UI-дизайна — артефакты в репозитории, а не внешний графический редактор. Решение зафиксировано в `specs/adr/ADR-DES.UI.design-system-contract.md` и заменяет Pencil/`.pen`-процесс.

## Канонические артефакты

| Артефакт | Назначение | Изменение |
|---|---|---|
| `design/tokens.json` | DTCG-подобный контракт токенов: primitive, semantic dark/light, highContrast | Вручную/через MR; после изменения — `pnpm tokens:generate` |
| `design/manifest.json` | Компонентный манифест: layer, props, slots, events, states, testids | Генерируется из SFC: `pnpm manifest:generate` |
| `design/gui-tree.yaml` | Страницы, маршруты, shell, организмы, диалоги | Вручную; проверяется `pnpm design:validate` |
| `design/direction/` | Зафиксированное направление ui-ux-pro-max: dark/light JSON, MASTER, ADHERENCE | Неизменяемые JSON + документация |
| `design/UI-ACCEPTANCE.md` | Критерии приёмки UI и правила review | Вручную |
| `design/component-states.md` | Матрица состояний 20 core-компонентов | Вручную + manifest |
| `design/pen-parity.md` | Parity-аудит страниц `.pen` перед архивированием | Исторический артефакт миграции |
| `design/archive/pen/` | Read-only архив прежних `.pen` и старого README | Не изменять; новые `.pen` не создаются |
| `design/brand/` | Векторные бренд-ассеты Lattice: `vedo-mark-dark.svg`, `vedo-mark-light.svg`, `vedo-mark-compact.svg` | Источник для `apps/services/frontend/src/assets/brand/` и `BrandLogo.vue` |
| `design/vedo-core-logo-1.jpg` | Архивный растровый логотип; не используется в живом UI | Не подключать в компонентах |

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
   pnpm style:unification
   pnpm gui-tree:validate
   ```
3. Проверьте UI в браузере (dark/light, 375px, reduced-motion) и приложите доказательства в MR.
4. Изменения в `specs/` коммитятся отдельно (submodule), затем пересобираются `specs/manifest.json` и `specs/index/**`.

## Границы

- Vue 3 + Vite + TypeScript; CSS custom properties — механизм темизации. Tailwind/React не вводятся этим процессом.
- Внешние редакторы (Penpot, Figma и др.) допустимы только как черновики и требуют отдельного ADR; единственная копия дизайна должна быть в Git.
- `design/vedo-core-logo-1.jpg` — архивный растровый бренд-ассет; живой UI использует векторный `BrandLogo.vue` (`design/brand/*`), а не растровую плитку.
- `publish-browse-ui` потребляет те же токены детерминированно: `cd apps/services/publish-browse-ui && pnpm tokens:generate` генерирует `src/styles/tokens.css` из `design/tokens.json`; `pnpm tokens:check` — гейт дрейфа. Значения палитры вручную не дублируются.
- `design/brand/*` — тематические варианты знака (dark/light/compact) без фоновой плитки; light-вариант не содержит тёмной подложки.

## Связанные документы

- `specs/adr/ADR-DES.UI.design-system-contract.md`
- `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`
- `.ai-factory/plans/feature-ui-design-system-contract.md`
- `.ai-factory/plans/pen-to-design-system-contract-migration.md`
- `design/UI-ACCEPTANCE.md`
