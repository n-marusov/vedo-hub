# UI Acceptance Criteria — VEDO Core

Применяется к UI-изменениям в `apps/services/frontend` и к изменениям дизайн-контракта в `design/`. Решение: `ADR-DES.UI.design-system-contract`.

## Обязательные проверки

- [ ] `pnpm tokens:check` — сгенерированный `src/styles/tokens.css` совпадает с `design/tokens.json`.
- [ ] `pnpm token-contrast` — текст ≥ 4.5:1, границы/focus ≥ 3.0:1 в dark/light.
- [ ] `pnpm token-lint` — нет новых raw hex/rgba, hardcoded font stacks, undefined CSS variables и raw `var()` fallbacks.
- [ ] `pnpm manifest:check` — `design/manifest.json` соответствует SFC.
- [ ] `pnpm gui-tree:validate` — `design/gui-tree.yaml` не содержит `.pen`-источников и согласован с manifest.
- [ ] `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` — зелёные.

## Визуальные и accessibility-гейты

- [ ] Ключевые маршруты проверены в dark и light: `/dashboard/home`, `/project/:id/workspace`, `/dashboard/projects`, `/dashboard/groups`, `/project/:id/versioning/commits`.
- [ ] Проверены состояния loading / empty / error / disabled / focus-visible.
- [ ] Axe: 0 critical/serious WCAG 2.2 AA нарушений на пилотных маршрутах.
- [ ] 320 CSS px / 200% zoom: нет горизонтального скролла и обрезанного контента.
- [ ] `prefers-reduced-motion` отключает нетривиальную анимацию; `prefers-contrast: high` сохраняет читаемость.
- [ ] Touch targets ≥ 44×44 (там, где применимо), focus не перекрывается sticky-элементами.

## Правила review

1. Любое изменение цвета/типографики/отступов начинается с `design/tokens.json`, затем `tokens:generate`; не правьте `styles/tokens.css` вручную.
2. Новый или изменённый компонент — через `manifest:generate`; `design/component-states.md` обновляется для core-компонентов.
3. Новые страницы/маршруты — через `design/gui-tree.yaml` и `src/router/index.ts`.
4. Не создавайте `.pen`-файлы и не добавляйте живые ссылки на `design/archive/pen/`.
5. Внешний редактор — только черновик; итоговая копия дизайна должна быть в Git.
6. В MR приложите команды проверок и результат (скриншоты/логи — в артефактах CI или описании MR).
