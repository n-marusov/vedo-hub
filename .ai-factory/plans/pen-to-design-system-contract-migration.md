# Implementation Plan: Миграция с `.pen` на contract-first дизайн-систему

Branch: `feature/ui-design-system-contract` (целевая; создать/переключиться перед `$aif-implement`)
Created: 2026-12-22
Status: applied — static contract gates, frontend tests/lint and visual/a11y baselines green; legacy raw-color reduction remains follow-up work

## Settings

- Testing: yes
- Logging: verbose (фиксировать результаты parity-аудита, проверок ссылок и гейтов)
- Docs: yes (обязательный docs-checkpoint)

## Roadmap Linkage

Milestone: "M7: MVP Acceptance, Security & Demo Readiness"
Rationale: миграция закрывает разрыв между существующим UI и проверяемым design contract, необходимый для demo-ready MVP; продуктовый объём не расширяется.

## Решение и границы

ADR: `ADR-DES.UI.design-system-contract` (заменяет `ADR-IMPL.PROCESS.ui-design-pencil-adoption`).

Настоящий план — **обязательный трек миграции с `.pen`**. Полный объём внедрения контрактной дизайн-системы (токены, типографика, 20 core-компонентов, 5 маршрутов, visual/a11y gates) остаётся в `.ai-factory/plans/feature-ui-design-system-contract.md`. Задачи ниже задают порядок и критерии вывода `.pen` из эксплуатации; их нельзя выполнять раньше parity-аудита и создания канонических артефактов.

Ключевые правила:

- новые `.pen`-файлы не создаются;
- `.pen` — read-only исторический артефакт после переноса в `design/archive/pen/`;
- источник истины: `design/tokens.json`, `design/manifest.json`, `design/gui-tree.yaml`, `design/direction/`, `design/UI-ACCEPTANCE.md`;
- изменения в `specs/` (ADR, требования, traceability) коммитятся отдельно в submodule `specs/`;
- внешний визуальный редактор (Penpot/Figma и т.п.) не является source of truth; его подключение требует отдельного ADR.

## Текущее состояние (evidence)

- `design/pages/` — 28 файлов `*.pen`; `design/ui-kit.lib.pen` — 1 файл; `design/gui-tree.yaml` и `design/README.md` присутствуют.
- `design/README.md` содержит противоречие: упоминает Penpot, но описывает `.pen`/Pencil.
- `design/frontend.pen` отсутствует, хотя на него ссылаются `ADR-DES.UI.design-system-customization-strategy`, `REQ-FR-ui.experience.gui-implementation` и заголовок `apps/services/frontend/src/assets/tokens.css`.
- Канонические артефакты `design/tokens.json`, `design/manifest.json`, `design/direction/`, `design/UI-ACCEPTANCE.md`, `design/archive/pen/` отсутствуют.
- `apps/services/frontend/package.json`: Vue 3, Vite, Vitest, Biome; Storybook/Histoire отсутствуют.
- В `specs/adr/ADR-IMPL.PROCESS.ui-design-pencil-adoption.md` статус переведён в `ЗАМЕНЕНО`; новый ADR — `ADR-DES.UI.design-system-contract`.

## Scope

- `design/**` — parity-аудит, канонические артефакты, архив `.pen`, README, gui-tree.
- `apps/services/frontend/**` — токены, генераторы, theme contract, token-lint/contrast, manifest/validate scripts, visual/a11y тесты.
- `specs/**` — ADR, обновление требований и traceability, пересборка manifest/index.
- `.ai-factory/**` — правила, skill-context, план и ссылки на дизайн-артефакты.
- `AGENTS.md`, `docs/antora/**` — карта проекта и документация design-system.

## Out of Scope

- Полный редизайн продукта и выход за пределы существующих 5 pilot-маршрутов.
- Переход на React/Tailwind или замену Vue 3.
- Подключение Storybook/Histoire, Penpot или иного нового редактора без отдельного ADR.
- Исправление несвязанных CI-поломок (например, `contract-tests-frontend`, устаревшие Playwright-конфиги), если они не блокируют миграцию.

## Tasks

### Phase 0: Freeze and inventory

- [ ] **Task 1: Заморозить `.pen` и зафиксировать инвентарь.**
  - Файлы: `design/pages/*.pen`, `design/ui-kit.lib.pen`, `design/gui-tree.yaml`, `design/README.md`.
  - Действия: запретить новые `.pen`; выполнить `find design/pages -name '*.pen' | sort` и `wc -l`; зафиксировать список страниц, компонентов и внешних ссылок в `design/pen-parity.md` (временный артефакт).
  - Приёмка: список полный; ни один `.pen` не изменён; новые `.pen` не создаются.

- [ ] **Task 2: Провести parity-аудит.**
  - Файлы: `design/pen-parity.md`, `design/gui-tree.yaml`.
  - Действия: сопоставить каждую страницу `.pen` с маршрутом/компонентом/состоянием; зафиксировать токены, состояния, модальные окна и исключения (`landing` → `publish-browse-ui`, `dialogs.pen` → modal components, versioning views → `VersioningPage`); выполнить проверку ссылок `B:*` через `.ai-factory/scripts/_analyze_refs.js` или актуальный валидатор.
  - Приёмка: для каждой страницы есть решение (маршрут/компонент/архив/исключение); нет «unknown»; расхождения перечислены для последующей реализации.

### Phase 1: Canonical contract artifacts

- [ ] **Task 3: Создать `design/tokens.json` и генерацию CSS-токенов.**
  - Файлы: `design/tokens.json`, `apps/services/frontend/scripts/generate-tokens.mjs`, `apps/services/frontend/src/styles/tokens.css`, `design/customization-variables.md`, `apps/services/frontend/package.json`.
  - Действия: собрать DTCG-токены из фактических значений `design/ui-kit.lib.pen` и действующей темы; добавить light/dark, semantic/extension-роли, reduced-motion и high-contrast; генерировать CSS детерминированно; добавить `tokens:generate`/`tokens:check`.
  - Приёмка: `tokens:check` зелёный; все используемые CSS-переменные определены; `design/customization-variables.md` не ссылается на `design/frontend.pen`; старый `src/assets/tokens.css` помечен к удалению после миграции импортов.

- [ ] **Task 4: Создать `design/manifest.json` и `design/UI-ACCEPTANCE.md`.**
  - Файлы: `design/manifest.json`, `apps/services/frontend/scripts/component-manifest.mjs`, `design/component-states.md`, `design/UI-ACCEPTANCE.md`, `design/README.md`.
  - Действия: добавить `vue-component-meta`, собрать props/slots/events/states/testids для SFC; классифицировать компоненты на `ui-kit`/`organism`/`feature`/`page`; зафиксировать rubric приёмки UI (включая a11y и states) и правила ревью.
  - Приёмка: `manifest:check` зелёный; манифест покрывает все компоненты; UI-ACCEPTANCE доступен из README; нет ссылок на Pencil/`.pen`.

- [ ] **Task 5: Зафиксировать направление UI и обновить `gui-tree.yaml`.**
  - Файлы: `design/direction/dark.json`, `design/direction/light.json`, `design/direction/MASTER.md`, `design/direction/ADHERENCE.md`, `design/direction/README.md`, `design/gui-tree.yaml`, `apps/services/frontend/scripts/validate-gui-tree.mjs`.
  - Действия: сохранить immutable-выходы ui-ux-pro-max и adherence-таблицу; убрать `source: design/frontend.pen`; привязать `gui-tree.yaml` к `manifest.json`, `tokens.json` и роутеру; добавить `gui-tree:validate`.
  - Приёмка: `gui-tree:validate` зелёный; каждый маршрут/компонент существует; в `gui-tree.yaml` нет `.pen`-источников.

### Phase 2: Code alignment and gates

- [ ] **Task 6: Выровнять frontend на токены и контракт.**
  - Файлы: `apps/services/frontend/src/styles/tokens.css`, `apps/services/frontend/src/assets/tokens.css` (удалить после миграции импортов), `apps/services/frontend/src/theme/**`, `apps/services/frontend/src/components/ui-kit/**`, pilot-страницы.
  - Действия: перевести импорты на сгенерированный `styles/tokens.css`; убрать raw hex/rgba и hardcoded font stacks в pilot-файлах; обновить theme manager и контракт темизации; сохранить light/dark.
  - Приёмка: `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` зелёные; token-lint не фиксирует новых нарушений; нет ссылки `design/frontend.pen` в коде.

- [ ] **Task 7: Добавить token/visual/a11y гейты.**
  - Файлы: `apps/services/frontend/scripts/token-lint.mjs`, `token-contrast.mjs`, `tests/e2e/config/playwright.visual.config.ts`, `tests/e2e/specs/visual/pilot.spec.ts`, `tests/e2e/specs/a11y/pilot.spec.ts`, `tests/e2e/package.json`, `deploy/ci/gitlab-ci.yml`.
  - Действия: проверить контраст текста ≥4.5:1 и границ/focus ≥3.0:1 в обеих темах; зафиксировать visual baselines для 5 pilot-маршрутов × dark/light; запустить axe WCAG 2.2 AA; добавить jobs с `rules: changes` для frontend/design/tests/CI.
  - Приёмка: token-contrast зелёный; 10 visual baselines стабильны; 0 critical/serious axe; CI-джобы публикуют артефакты.
  - BDD naming: `'should <expected> when <condition>'`; анти-паттерны — `.ai-factory/rules/test-quality.md`.

### Phase 3: Archive `.pen` and remove live references

- [ ] **Task 8: Перенести `.pen` в архив.**
  - Файлы: `design/archive/pen/pages/**`, `design/archive/pen/ui-kit.lib.pen`, `design/archive/pen/README.pen.md`, `design/README.md`.
  - Действия: `git mv design/pages design/archive/pen/pages`; `git mv design/ui-kit.lib.pen design/archive/pen/ui-kit.lib.pen`; перенести старый README как `README.pen.md`; написать новый `design/README.md` про канонические артефакты и политику архива; сохранить `design/vedo-core-logo-1.jpg` как бренд-ассет.
  - Приёмка: `.pen`-файлов вне `design/archive/pen/` нет; README не содержит инструкций Pencil/Penpot как рабочего процесса; архив read-only по соглашению.

- [ ] **Task 9: Удалить живые ссылки на `.pen` и обновить спецификации.**
  - Файлы: `AGENTS.md`, `design/gui-tree.yaml`, `design/customization-variables.md`, `apps/services/frontend/src/assets/tokens.css` (или его замена), `apps/services/frontend/src/styles/tokens.css`, `specs/fun-req/REQ-FR-ui.experience.gui-implementation.yaml`, `specs/adr/ADR-DES.UI.design-system-customization-strategy.md`, `.ai-factory/RULES.md`, `.ai-factory/rules/base.md`, `.ai-factory/traceability/traceability.ttl` (legacy-ссылки), `specs/traceability.yaml`.
  - Действия: заменить `design/frontend.pen`/`ui-kit.lib.pen` на `design/tokens.json`, `design/manifest.json`, `design/gui-tree.yaml`, `design/direction/`; обновить требование через SDD-протокол (или ручную правку с валидаторами и перегенерацией индекса); обновить правила design-first → contract-first; зафиксировать в traceability новые design-артефакты.
  - Приёмка: `rg` по `.pen|frontend\\.pen|ui-kit\\.lib\\.pen` вне `design/archive/pen/`, `.ai-factory/plans/**`, `.ai-factory/patches/**`, `.ai-factory/evolution/**` и исторических записей даёт 0; `specs`-валидаторы зелёные.

- [ ] **Task 10: Обновить документацию и skill-context.**
  - Файлы: `docs/antora/developer-guide/modules/ROOT/pages/design-system.adoc`, `docs/antora/developer-guide/modules/ROOT/nav.adoc`, `.ai-factory/skill-context/aif-plan/SKILL.md`, `design/UI-ACCEPTANCE.md`.
  - Действия: описать canonical artifacts, порядок изменения токенов/манифеста, visual/a11y gates и политику архива; заменить legacy-правило «Library Component First» на contract-first; обновить skill-context через `$aif-evolve` или эквивалент.
  - Приёмка: Antora-ссылки валидны; skill-context не требует `.pen`; README и AGENTS.md согласованы.

### Phase 4: Verification, traceability, rollback

- [ ] **Task 11: Обновить traceability и пересобрать индекс.**
  - Файлы: `specs/traceability.yaml`, `specs/manifest.json`, `specs/index/**`.
  - Действия: добавить/обновить связи для `ADR-DES.UI.design-system-contract`, убрать живые DesignArtifact-ссылки на `.pen`, добавить canonical design artifacts; выполнить:
    ```bash
    python3 scripts/ci/build_manifest.py
    python3 scripts/ci/build_index.py
    python3 scripts/ci/validate_yaml.py
    python3 scripts/ci/validate_markdown.py
    python3 scripts/ci/validate_traceability.py
    ```
    (на Windows при необходимости `python` вместо `python3`).
  - Приёмка: `build_manifest.py --check` и `build_index.py --check` зелёные; валидаторы без ошибок; traceability не содержит битых ссылок.

- [ ] **Task 12: Финальная проверка и rollback-план.**
  - Действия: прогнать acceptance criteria из `feature-ui-design-system-contract.md` и таблицу ниже; проверить, что архив `.pen` не зарегистрирован как активный DesignArtifact; зафиксировать rollback: вернуть коммит(ы) миграции и при необходимости восстановить `.pen` из `design/archive/pen/` или git-истории; архив не удаляется.
  - Приёмка: все пункты Acceptance Criteria выполнены; отчёт содержит команды, коды выхода и пути артефактов.

## Acceptance Criteria

- [ ] `ADR-DES.UI.design-system-contract` имеет статус `ПРИНЯТО`; `ADR-IMPL.PROCESS.ui-design-pencil-adoption` — `ЗАМЕНЕНО`.
- [ ] `design/pen-parity.md` фиксирует соответствие всех 28 `.pen`-страниц маршрутам/компонентам/исключениям.
- [ ] `design/tokens.json`, `design/manifest.json`, `design/direction/`, `design/UI-ACCEPTANCE.md` существуют и проверяются соответствующими скриптами.
- [ ] `design/gui-tree.yaml` не содержит `source: design/frontend.pen`; `gui-tree:validate` зелёный.
- [ ] `.pen`-файлы находятся только в `design/archive/pen/`; живые ссылки на `.pen`/`frontend.pen`/`ui-kit.lib.pen` удалены (кроме исторических исключений).
- [ ] `pnpm typecheck`, `pnpm lint:ci`, `pnpm test` зелёные; `tokens:check`, `manifest:check`, `gui-tree:validate`, `token-lint`, `token-contrast` зелёные.
- [ ] Visual regression: 5 маршрутов × dark/light, 0 неожиданных diff; axe: 0 critical/serious.
- [ ] Test Quality Score (TQS) ≥ bronze (6.0), нет B1–B7 anti-patterns; новые тесты используют BDD-названия.
- [ ] Traceability и specs-index обновлены и проходят валидаторы; старые `.pen` DesignArtifact-записи не активны.
- [ ] Документация (`design/README.md`, `design/UI-ACCEPTANCE.md`, Antora, AGENTS.md) описывает contract-first и архивную политику.

## Risks and Mitigations

| Риск | Смягчение |
|---|---|
| Потеря неочевидных решений из `.pen` | `design/pen-parity.md` до архивирования; read-only архив и git-история |
| Длительная миграция токенов ломает UI | Поэтапные коммиты; `tokens:check` и token-contrast на каждом этапе; visual baselines |
| Смешение старой и новой систем токенов | Удалить/вывести из импортов `src/assets/tokens.css`; один источник — `design/tokens.json` |
| Неполное удаление ссылок | Автоматический `rg`-гейт в Task 9 и CI |
| Несвязанные CI-поломки блокируют проверку | Явно отделить их от критериев миграции; фиксировать как known issues |

## Commit Plan

1. `docs(specs): adopt contract-first design system ADR` — ADR, статус Pencil-ADR, реестр ADR, traceability/index.
2. `docs(design): add .pen migration plan and parity inventory` — план миграции, parity-аудит.
3. `feat(frontend): add canonical tokens and component manifest` — `design/tokens.json`, `manifest.json`, генераторы, скрипты.
4. `test(e2e): add visual and a11y gates for design contract` — Playwright/axe/CI.
5. `chore(design): archive .pen and remove live references` — архив, README, cleanup, docs, skill-context.
