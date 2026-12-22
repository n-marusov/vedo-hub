# Parity-аудит `.pen` → contract-first

Дата: 2026-12-22. Источник: `design/pages/*.pen` и `design/ui-kit.lib.pen` (до переноса в `design/archive/pen/`). Цель — зафиксировать соответствие каждой страницы маршруту, компоненту или исключению до архивирования.

| `.pen` страница | Маршрут / владелец | Компоненты и состояния | Решение |
|---|---|---|---|
| `auth-callback.pen` | `AuthCallbackPage` `/auth/callback` | Spinner, error state OIDC | Перенесено в contract-first |
| `branches.pen` | `VersioningPage` `/project/:id/versioning/branches` | BranchList, filter row | Перенесено |
| `comments.pen` | `CommentsPage` `/comments`; group/project comments | Comments, CommentsThread, CommentItem | Перенесено |
| `commits.pen` | `VersioningPage` `/project/:id/versioning/commits` | CommitHistory, CommitItem | Перенесено |
| `compare-revisions.pen` | `VersioningPage` `/project/:id/versioning/compare` | DiffView, compare controls | Перенесено |
| `create-group.pen` | `CreateGroupPage` `/dashboard/groups/new` | form, validation errors | Перенесено |
| `create-project.pen` | `CreateProjectPage` `/dashboard/projects/new` | form, validation errors | Перенесено |
| `dashboard.pen` | `DashboardPage` `/dashboard/home` | widgets, recent ontologies, activity | Перенесено |
| `deployments.pen` | `DeploymentsPage` `/dashboard/deployments` | Deployments, DeploymentCard | Перенесено |
| `dialogs.pen` | modal components | CreateClassDialog, CreatePropertyDialog, CreateIndividualDialog, AnnotationDialog, PublishSnapshotDialog, MfaChallengeDialog, ForkDemoDialog, Import | Перенесено в component manifest |
| `groups.pen` | `GroupsPage` `/dashboard/groups` | widgets, group list | Перенесено |
| `landing.pen` | `publish-browse-ui` (отдельное приложение) | hero, demo cards, roles, trust, footer | Вне frontend-пилота; archived reference |
| `llm-ai-states.pen` | `LlmAiStatesPage` (design/spec surface) | AI panel, consent dialog, override, degradation, status matrix | Перенесено в direction/manifest; UI-реализация по `REQ-FR-ui.experience.*` |
| `llm-provider-settings.pen` | `LlmProviderSettingsPage` `/organization/settings/llm-provider` | configured, not configured, read-only RBAC | Перенесено в direction/manifest; UI-реализация по `REQ-FR-infra.platform.byo-llm-provider` |
| `login.pen` | `LoginPage` `/login` | OAuthButton ×5, error state | Перенесено |
| `members.pen` | `MembersPage` `/project/:id/members` | MembersPanel, roles, row actions | Перенесено |
| `merge-requests.pen` | `MergeRequestsPage` `/dashboard/merge_requests` | MergeRequests, MergeRequestCard | Перенесено |
| `metrics-dashboard.pen` | `MetricsPage` `/metrics` | MetricsDashboard, KPI, charts | Перенесено |
| `not-found.pen` | `NotFoundPage` `/:pathMatch(.*)` | 404, go-to-dashboard | Перенесено |
| `ontology-workspace.pen` | `OntologyWorkspace` `/project/:id/workspace` | ClassTree, GraphVisualization, PropertyPanel, OntologyToolbar, GroupSidebar | Перенесено |
| `projects.pen` | `ProjectsPage` `/dashboard/projects` | widgets, project list | Перенесено |
| `public-ontology.pen` | `PublicOntologyPage` `/public/:id` | read-only header, ClassTree, GraphVisualization, PropertyPanel, footer | Перенесено |
| `recent-commits.pen` | `RecentCommitsPage` `/recent-commits`, `/commits` | commit list, pagination | Перенесено |
| `repository-graph.pen` | `VersioningPage` `/project/:id/versioning/graph` | RepositoryGraph | Перенесено |
| `shacl-rule-builder.pen` | `ShaclPage` `/project/:id/shacl` | SHACLRuleBuilder | Перенесено |
| `sparql-editor.pen` | `SPARQLPage` `/project/:id/query` | SPARQLQueryEditor, results table | Перенесено |
| `tags.pen` | `VersioningPage` `/project/:id/versioning/tags` | TagList | Перенесено |
| `validation-report.pen` | `ValidationPage` `/project/:id/validation` | ValidationReport, summary, table | Перенесено |

## Компонентная библиотека

`design/ui-kit.lib.pen` содержал 18 `ui-kit`-компонентов и организмы/молекулы. После миграции их контракт фиксируется в `design/manifest.json` и `design/component-states.md`; исходный `.pen` перенесён в `design/archive/pen/ui-kit.lib.pen` только как исторический read-only артефакт.

## Известные расхождения (не блокируют архивирование)

- `landing.pen` относится к `publish-browse-ui`, а не к `apps/services/frontend`; его реализация отслеживается отдельно в `ADR-DES.UI.public-landing-architecture`.
- `llm-provider-settings.pen` и `llm-ai-states.pen` — поведенческие спецификации; UI-компоненты для них добавляются в manifest как `feature`/`page` по мере реализации.
- `design/frontend.pen` в репозитории отсутствует; исторические ссылки на него заменяются на `design/tokens.json`, `design/manifest.json` и `design/gui-tree.yaml`.
