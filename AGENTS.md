# AGENTS.md

> Протокол для ИИ-агента в проекте на шаблонах SDD (`sdd-template`).

## Источник требований

- Ответ на вопрос о требованиях — через [`specs/AGENTS.md`](specs/AGENTS.md) и
  `specs/index/`: фрагменты с `path:lines`, `corpus_sha256` и grounding envelope.
- `README.md` каталогов `specs/`, `_contract.yaml` и `_template.*` — контракты
  авторства, а не источник требований: по ним создают и правят артефакты.
- Если индекс `stale` или `missing` — включи `index: stale` и переходи на
  `grep`-протокол из `specs/AGENTS.md`.

## Запись артефактов

- Артефакты `specs/` меняются через `/sdd` (write-тулы `sdd-mcp` за флагом
  `--allow-write`): `add`, `update`, `delete`, `link`, `status`, `gaps --register`.
- Ручная правка файлов допустима, но после неё обязательны валидаторы и
  перегенерация индекса:

```bash
python -m pip install -r scripts/ci/requirements.txt   # PyYAML, jsonschema, pytest
python3 scripts/ci/build_manifest.py
python3 scripts/ci/build_index.py
python3 scripts/ci/validate_yaml.py
python3 scripts/ci/validate_markdown.py
```

- `specs/manifest.json` и `specs/index/` коммитятся вместе с артефактами:
  `build_manifest.py --check` и `build_index.py --check` — гейты дрейфа.
- Временные файлы — только в системном temp (`mktemp -d`) с удалением после
  операции. `.tmp` в рабочем дереве не создаётся: `sdd-mcp` удаляет его после
  записи артефакта и `reindex --write`, а оставшийся вручную — `rm -rf .tmp`.

## Контракты каталогов

- В `specs/` каждая директория содержит `README.md` (контракт для человека и
  агента), `_contract.yaml` (машинный контракт) и шаблон `_template.*`.
- Перед созданием артефакта прочитайте контракт, README и шаблон; ID и имя
  файла не переименовываются.

## MCP-сервер

- `.mcp.json` объявляет `sdd-specs` (read-only) и `sdd-specs-write`
  (`--allow-write`) поверх `npx -y @ai-dev-workflow/sdd-mcp`.
- Если сервер недоступен, действует `grep`-протокол `specs/AGENTS.md`.
- Скилл установлен в [`.agents/skills/sdd/`](.agents/skills/sdd/SKILL.md):
  команды `add`/`update`/`delete`/`lint`/`find`/`show`/`impact`/`gaps`/`link`/
  `status`/`reindex`/`verify`, аргументы и коды ошибок — в его `references/`.
- Полное описание скилла — `docs/sdd-skill.adoc` репозитория `sdd-template`.

## Аудит качества требований

- [`.agents/skills/quality-matrix/`](.agents/skills/quality-matrix/SKILL.md) —
  read-only аудит требований на полноту и измеримость по матрице 5×4:
  лакуны, метрологически несостоятельные формулировки, нарушения иерархии
  факторов и открытые вопросы стейкхолдерам.
- Скилл не правит артефакты и возвращает отчёт `aif-gate-result`
  (`pass`/`warn`/`fail`); исправления вносите через `/sdd`.

---

## Карта проекта VEDO Core

> Актуальная структура репозитория и точки входа. Обновляйте при значимых изменениях структуры.


> Auto-generated project structure map for AI agents. Keep updated when project structure changes significantly.

## Project Overview

VEDO Core is a web platform for multi-user ontology (knowledge graph) editing with Git-like versioning, real-time collaboration, and REST/GraphQL APIs for integration. It replaces desktop Protégé with a cloud-based ontology editor supporting up to 1 million axioms.

See `.ai-factory/DESCRIPTION.md` for detailed project specification.

## Tech Stack

- **Frontend:** Vue 3 + TypeScript, Vite, Apollo Client, Vue Flow
- **Backend:** Go (API Gateway, Auth, Ticket services), Rust (Ontology, Versioning, Publisher), Python (Metrics, Classifier, Document Extractor)
- **Databases:** Neo4j, PostgreSQL, Redis, RabbitMQ
- **Authentication:** Keycloak (OIDC/OAuth2)
- **Observability:** OpenTelemetry, Grafana (Tempo, Prometheus, Loki)
- **Infrastructure:** Docker Compose, Helm, GitLab CI
- **Git Hooks & Developer Tooling:** Lefthook 2.1.x (`lefthook.yml`, pre-commit/pre-push, `make install-hooks`), uv/uvx, pnpm/Biome

## Project Structure

```
.
├── .ai-factory/          # AI Factory configuration and artifacts
├── .agents/              # AI Factory agent skills (installed via npx skills)
├── apps/                 # Application source code
│   ├── services/         #   Microservices (15 services)
│   │   ├── api-gateway/         # Go — REST API Gateway
│   │   ├── auth-service/        # Go — Authentication & authorization
│   │   ├── commenting-service/  # Go — Commenting & collaboration
│   │   ├── document-extractor/   # Python — AI document extraction & NL→OWL
│   │   ├── ai-orchestration-service/ # Go — LLM orchestration, policy, audit, templates
│   │   ├── frontend/            # Vue 3 — Web UI
│   │   ├── metrics-service/     # Python — Metrics & analytics
│   │   ├── ontology-service/    # Rust — Ontology CRUD & Neo4j
│   │   ├── public-browse-api/   # Rust — Public API
│   │   ├── publish-browse-ui/   # Vue 3 — Published ontology viewer
│   │   ├── publisher-service/   # Rust — Ontology publishing
│   │   ├── shared/              # Shared libraries (polyglot)
│   │   │   ├── llm/             #   Go — LLM provider abstraction, templates, observability
│   │   │   │   ├── providers/   #     OpenAI-compatible & Anthropic adapters
│   │   │   │   └── templates/  #     Prompt templates (.tmpl)
│   │   │   ├── proto/           #   gRPC protobuf definitions (buf)
│   │   │   └── src/             #   Rust shared library (health, metrics, tracing, protos)
│   │   ├── support-service/     # Go — Support operations
│   │   ├── ticket-api/          # Go — Ticket management API
│   │   ├── ticket-telemetry-listener/ # Go — Telemetry ingestion
│   │   └── versioning-service/  # Rust — Git-like versioning engine
│   └── vedo-cli/         #   vedo-cli Go module (operator CLI tool)
│       ├── cmd/vedo-cli/ #     Main CLI entrypoint (diagnose, backup, restore)
│       ├── cmd/ticket/   #     Ticket management commands
│       ├── commands/     #     Command implementations
│       └── internal/     #     Internal packages (audit, auth, backup, diagnostics)
├── config/               # Environment configuration
│   ├── .env.dev          #   Dev environment — default ports
│   ├── .env.test         #   Test environment — ports +10000
│   └── .env.staging      #   Staging environment — ports +20000
├── deploy/               # Deployment configuration
│   ├── ci/               #   GitLab CI pipeline (gitlab-ci.yml)
│   ├── helm/             #   Helm chart values
│   ├── keycloak/         #   Keycloak realm configuration
│   ├── observability/    #   Grafana, Loki, Prometheus, Tempo, OTEL configs
│   └── postgres/         #   PostgreSQL init scripts (org database)
├── design/               # UI/UX design contract (contract-first, ADR-DES.UI.design-system-contract)
│   ├── tokens.json       #   Canonical DTCG-style design tokens
│   ├── manifest.json     #   Generated component manifest (props/slots/events/states)
│   ├── gui-tree.yaml     #   Pages/routes/components structure
│   ├── direction/        #   Pinned ui-ux-pro-max direction (dark/light)
│   ├── UI-ACCEPTANCE.md  #   UI acceptance criteria and review rules
│   └── archive/pen/      #   Read-only historical design archive
├── docs/                 # Documentation
│   ├── runbooks/         #   Offline operator runbooks (.md)
│   └── antora/           #   Antora documentation source
├── specs/                # SDD specification corpus (git submodule, @ai-dev-workflow/sdd-template)
│   ├── adr/              #   ADR-<LEVEL>.<AREA>.<tag>.md
│   ├── fun-req/          #   REQ-FR-<domain>.<qualifier>.<action>.yaml
│   ├── nonfun-req/       #   REQ-NFR-<area>.<qualifier>.<attribute>.yaml
│   ├── business-rules/   #   BR-<type>.<tag>.yaml|.dmn
│   ├── user-stories/     #   US-<l1>.<l2>.<action>.feature (Russian Gherkin)
│   ├── use-cases/        #   UC-<l1>.<l2>.<action>.puml (PlantUML sequence)
│   ├── domain/           #   domain-model.puml, behavior.puml, schema.dbml, ontology.ttl, domain-events.yaml
│   ├── c4/               #   workspace.dsl (Structurizr)
│   ├── contracts/        #   INDEX.yaml + rest/grpc/events/schemas/graphql
│   ├── qa/               #   gates.yaml, TC-*.feature, security/*.threat-model.yaml
│   ├── index/            #   Generated machine index (build_index.py)
│   ├── traceability.yaml #   Typed relations (source of truth after TTL cutover)
│   └── manifest.json     #   Generated corpus manifest
├── tests/                # Test suites
│   ├── gates/            #   CI quality gates
│   ├── suites/           #   Integration test suites
│   ├── e2e/playwright/   #   Playwright end-to-end tests
│   ├── security/         #   Authorization test suites (BOLA/BFLA)
│   └── specs/            #   Spec artifact validation (ADR/TTL structure)
├── tools/                # Build and development tools
│   ├── build/            #   Makefile build includes (docker.mk, go.mk, rust.mk, etc.)
│   ├── dockerfiles/      #   Multi-stage Dockerfile templates by language
│   ├── scaffolds/        #   Service scaffolds by language
│   └── sdd-migration/    #   Legacy→SDD converters, validators, migration register
├── scripts/ci/           # SDD validators, manifest/index generators (from sdd-template)
├── package.json          # Root Node package: specs:* scripts, SDD template deps
├── lefthook.yml          # Git hooks (incl. specs-fast task)
├── .sdd-template.lock.json # SDD scaffold provenance hashes
├── .mcp.json             # sdd-specs MCP servers (read-only / write)
├── .ai-factory.json      # Codex agent configuration (installed skills, MCP)
├── .dockerignore         # Docker build context exclusions
├── .gitignore            # Git ignore rules
├── .gitmodules           # Git submodule (specs repo)
└── LICENSE               # Project license
```

## Frontend Review UI Surface

- Pages (`apps/services/frontend/src/pages/`): `OntologyWorkspace.vue` (revision context, commit dialog, deep links), `MergeRequestsPage.vue`, `MergeRequestDetailPage.vue`, `InboxPage.vue`, `OntologyOverviewPage.vue`, `ReleasesPage.vue`, `PublicOntologyPage.vue`.
- Core review organisms (`apps/services/frontend/src/components/organisms/`): `RevisionContextSwitcher`, `CommitChangesDialog`, `SemanticDiffView`, `DiffEntityTree`, `DiffEntityDetail`, `DiffCommentThread`, `MergeRequestHeader`, `MergeRequestSidebar`, `MergeRequestTimeline`, `ChecksList`, `ReviewActions`, `InboxList`, `CommandPalette`, `EntityHistoryPanel`, `OnboardingChecklist`, `ReleaseList`.
- Typed API clients: `apps/services/frontend/src/api/` (`versioning.ts`, `merge-requests.ts`, `validation.ts`, `notifications.ts`, `releases.ts`, `ontology.ts`, `metrics.ts`, `org.ts`); shared error mapping and UI event logging in `utils/`.
- Design contract: `design/component-states.md` + `design/gui-tree.yaml` + `design/manifest.json` (regenerate via `pnpm manifest:generate`; validate via `pnpm design:validate`).

## Key Entry Points

| File | Purpose |
|------|---------|
| `apps/services/api-gateway/main.go` | API Gateway entry point — routes all external requests |
| `apps/services/frontend/index.html` | Frontend app entry point |
| `apps/services/ontology-service/src/main.rs` | Ontology service — core graph operations |
| `apps/services/versioning-service/src/main.rs` | Versioning engine — Git-like commits/branches |
| `apps/services/document-extractor/main.py` | Document extractor — AI-assisted ontology extraction from documents |
| `apps/services/metrics-service/main.py` | Metrics & analytics service |
|`apps/vedo-cli/cmd/vedo-cli/main.go`|Operator CLI entry point (diagnose trace/compose, backup create/verify/schedule, restore)|
|`apps/vedo-cli/command.go`|CLI command dispatcher|
| `Makefile` | Root build orchestrator |
| `deploy/docker-compose.yml` | All-services Docker Compose (28 services) |
| `deploy/ci/gitlab-ci.yml` | GitLab CI pipeline definition |

## Documentation

Antora documentation source in `docs/antora/`. Build with `cd docs/antora && npx antora antora-playbook.yml`.

| Document | Path | Description |
|----------|------|-------------|
| README | `README.md` | Project landing page |
| Deployment | `docs/antora/developer-guide/modules/ROOT/pages/deployment.adoc` | Docker setup, environments, compose |
| Development | `docs/antora/developer-guide/modules/ROOT/pages/development.adoc` | Native builds, linting, dev tools |
| Configuration | `docs/antora/developer-guide/modules/ROOT/pages/configuration.adoc` | Environment variables, ports, LLM |
| Architecture | `docs/antora/developer-guide/modules/ROOT/pages/architecture.adoc` | Project structure, microservices |
| Testing | `docs/antora/developer-guide/modules/ROOT/pages/testing.adoc` | Unit, integration, E2E, CI |
| User Guide | `docs/antora/user-guide/` | Quick start, ontology editing, versioning |
| Developer Guide (home) | `docs/antora/developer-guide/modules/ROOT/pages/index.adoc` | Developer documentation hub |
| Org Model | `docs/antora/developer-guide/modules/ROOT/pages/organization-model.adoc` | Multi-team organization model |
| Admin Guide | `docs/antora/admin-guide/` | Deployment, port reference, observability, security |
| Integrator Guide | `docs/antora/integrator-guide/` | API reference, authentication, integration config |
| Antora Playbook | `docs/antora/antora-playbook.yml` | Site build configuration |
| Env: dev | `config/.env.dev` | Dev environment — default ports |
| Env: test | `config/.env.test` | Test environment — ports +10000 |
| Env: staging | `config/.env.staging` | Staging environment — ports +20000 |
| License | `LICENSE` | Project license |

## AI Context Files

| File | Purpose |
|------|---------|
| AGENTS.md | This file — structural map for AI agents |
| .ai-factory/DESCRIPTION.md | Project specification and tech stack |
| .ai-factory/ARCHITECTURE.md | Architecture patterns and guidelines |
| .ai-factory/config.yaml | AI Factory runtime configuration |
| .ai-factory/rules/base.md | Codebase conventions and rules |
| .ai-factory.json | Codex agent configuration (installed skills, MCP servers) |

## Agent Rules

- Decompose shell commands into separate steps for reliability: do not chain `cd` and `git` operations with `&&`.
  - ❌ Incorrect: `git checkout main && git pull`
  - ✅ Correct: First `git checkout main`, then `git pull origin main`
- Read relevant files before making changes — understand the full context before editing.
- Run tests associated with changed code after making modifications.
- Use `$aif-plan` for new features and `$aif-fix` for bug fixes before implementation.
