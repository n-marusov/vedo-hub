# UI Acceptance Criteria — VEDO Core (Lattice v3)

Применяется к UI-изменениям в `apps/services/frontend` и к изменениям дизайн-контракта в `design/`. Решение: `ADR-DES.UI.design-system-contract`.

## Обязательные проверки

- [ ] `pnpm tokens:check` — сгенерированный `src/styles/tokens.css` совпадает с `design/tokens.json`.
- [ ] `pnpm token-contrast` — текст ≥ 4.5:1, границы/focus ≥ 3.0:1 в dark/light.
- [ ] `pnpm token-lint` — нет новых raw hex/rgba, hardcoded font stacks, undefined CSS variables и raw `var()` fallbacks.
- [ ] `pnpm manifest:check` — `design/manifest.json` соответствует SFC.
- [ ] `pnpm style:unification` — детерминированный гейт: все компоненты, страницы и формы используют общие UI-примитивы; нет локальных дублей базовых control-классов, raw `<button>` на страницах/в формах и raw form-контролов без shared-класса.
- [ ] `pnpm gui-tree:validate` — `design/gui-tree.yaml` не содержит `.pen`-источников и согласован с manifest.
- [ ] `pnpm typecheck`, `pnpm lint:ci`, `pnpm build`, `pnpm test` — зелёные.
- [ ] `tools/scripts/specs-validate.sh --fast` — зелёный после изменений `specs/`.

## Визуальные и accessibility-гейты (Lattice)

- [ ] Ключевые маршруты проверены в dark и light: `/dashboard/home`, `/project/:id/workspace`, `/dashboard/projects`, `/dashboard/groups`, `/project/:id/versioning/commits`, `/login`, `/public/:id`.
- [ ] Dark/light parity: оба темы проверены независимо, включая границы, focus и состояние disabled (не выводятся из одной темы).
- [ ] Проверены состояния loading / empty / error / disabled / focus-visible.
- [ ] Axe: 0 critical/serious WCAG 2.2 AA нарушений на пилотных маршрутах.
- [ ] 320 CSS px / 200% zoom: нет горизонтального скролла и обрезанного контента; таблицы скроллятся внутри wrapper.
- [ ] `prefers-reduced-motion` отключает нетривиальную анимацию; `prefers-contrast: high` сохраняет читаемость.
- [ ] Touch targets ≥ 44×44 (`var(--touch-target)`), focus не перекрывается sticky-элементами (`scroll-padding-top`).
- [ ] Shell: sidebar 240/64px, topbar 56px, mobile drawer < 1024px с focus trap и Esc close; skip link ведёт на `#main-content`.
- [ ] Типографика: Inter для UI, JetBrains Mono только для кода/ID/SPARQL/SHACL/diff; шрифты self-hosted, без runtime CDN.

## Логотип: light/dark checklist

- [ ] Логотип виден на canvas и поверхностях обеих тем (контраст ≥ 3:1 для знака).
- [ ] В light теме нет тёмной квадратной подложки/плитки.
- [ ] Читаемость знака на 24px, 32px и 56px; сохранены пропорции и clear space.
- [ ] Standalone-знак имеет доступное имя; при парном видимом тексте "VEDO Core" иконка `aria-hidden="true"`.
- [ ] Визуальное доказательство: скриншот light-темы с логотипом приложен к MR/артефактам.

## Обновление визуальных baseline

1. Запустить Playwright design-gate в dark и light (`tests/e2e/config/playwright.visual.config.ts`).
2. Проверить diff вручную: отсутствие layout shift, обрезанных строк, регрессий контраста.
3. Обновить baseline только после ревью diff: `pnpm exec playwright test -c tests/e2e/config/playwright.visual.config.ts --update-snapshots`.
4. Приложить команды, результат и скриншоты light/dark в MR.

## Правила review

1. Любое изменение цвета/типографики/отступов начинается с `design/tokens.json`, затем `tokens:generate`; не правьте `styles/tokens.css` вручную.
2. Новый или изменённый компонент — через `manifest:generate`; `design/component-states.md` обновляется для core-компонентов.
3. Новые страницы/маршруты — через `design/gui-tree.yaml` и `src/router/index.ts`.
4. Не создавайте `.pen`-файлы и не добавляйте живые ссылки на `design/archive/pen/`.
5. Внешний редактор — только черновик; итоговая копия дизайна должна быть в Git.
6. В MR приложите команды проверок и результат (скриншоты/логи — в артефактах CI или описании MR).
7. Новые и изменённые страницы/формы не создают локальных базовых `.btn*`/`.tab*`/`.form-*`/`.ui-*` стилей и raw-кнопок; `pnpm style:unification` является обязательным гейтом (`design:validate`).
