//! Route definitions for the versioning service API.
//!
//! All versioning-specific endpoints are grouped under `/api/v1/versioning/`.

use std::sync::Arc;

use axum::{
    routing::{get, post, put},
    Router,
};

use crate::handlers::{
    approve_merge_request_handler,
    checkout_commit_handler,
    create_branch_handler,
    create_commit_handler,
    create_merge_request_handler,
    create_merge_request_note_handler,
    // Project-scoped (GitLab-aligned) handlers
    create_project_branch_handler,
    create_project_commit_handler,
    delete_branch_handler,
    delete_project_branch_handler,
    fork_ontology_handler,
    get_branch_handler,
    get_commit_delta_handler,
    get_commit_handler,
    get_commit_semantic_diff_handler,
    get_entity_blame_handler,
    get_entity_history_handler,
    get_merge_request_approvals_handler,
    get_merge_request_checks_handler,
    get_merge_request_diffs_handler,
    get_merge_request_handler,
    get_project_branch_handler,
    get_project_commit_diff_handler,
    get_project_commit_handler,
    list_all_merge_requests_handler,
    list_branches_handler,
    list_commits_handler,
    list_merge_request_notes_handler,
    list_project_branches_handler,
    list_project_commits_handler,
    list_project_merge_requests_handler,
    merge_branches_handler,
    merge_merge_request_handler,
    rerun_merge_request_checks_handler,
    rollback_commit_handler,
    submit_merge_request_review_handler,
    switch_branch_handler,
    update_merge_request_handler,
};
use crate::AppState;

/// Builds the API routes for the versioning service.
///
/// # Endpoints
///
/// ## Project-scoped (GitLab-aligned, target surface)
///
/// | Method | Path | Description |
/// |--------|------|-------------|
/// | POST   | `/api/v1/projects/:pid/repository/commits` | Create a new commit (VEDO extension) |
/// | GET    | `/api/v1/projects/:pid/repository/commits` | List commits (paginated) |
/// | GET    | `/api/v1/projects/:pid/repository/commits/:sha` | Get commit details |
/// | GET    | `/api/v1/projects/:pid/repository/commits/:sha/diff` | Get semantic diff (delta → diff) |
/// | POST   | `/api/v1/projects/:pid/repository/branches` | Create a new branch |
/// | GET    | `/api/v1/projects/:pid/repository/branches` | List branches (paginated) |
/// | GET    | `/api/v1/projects/:pid/repository/branches/:name` | Get branch by name |
/// | DELETE | `/api/v1/projects/:pid/repository/branches/:name` | Delete a branch by name |
///
/// `checkout`/`switch` are intentionally NOT exposed as REST endpoints
/// (internal-only per F3 / removed per GitLab alignment). `merge` is served
/// via the MR workflow (501 planned stub until M10).
///
/// ## Legacy (deprecated, kept during migration)
///
/// | Method | Path | Description |
/// |--------|------|-------------|
/// | POST   | `/api/v1/versioning/commits` | Create a new commit |
/// | GET    | `/api/v1/versioning/commits` | List commits (paginated) |
/// | GET    | `/api/v1/versioning/commits/:id` | Get commit details |
/// | GET    | `/api/v1/versioning/commits/:id/delta` | Get commit delta |
/// | POST   | `/api/v1/versioning/commits/:id/checkout` | Checkout a commit |
/// | POST   | `/api/v1/versioning/commits/:id/rollback` | Rollback to a commit |
/// | POST   | `/api/v1/versioning/branches` | Create a new branch |
/// | GET    | `/api/v1/versioning/branches` | List branches (paginated) |
/// | GET    | `/api/v1/versioning/branches/:id` | Get branch details |
/// | DELETE | `/api/v1/versioning/branches/:id` | Delete a branch |
/// | POST   | `/api/v1/versioning/branches/:id/switch` | Switch to a branch |
/// | POST   | `/api/v1/versioning/branches/merge` | Merge branches |
///
/// NOTE: axum 0.7 (matchit 0.7) uses the `:param` syntax; the `{param}` form
/// is treated as a literal path segment and returns 404 for any value.
pub fn build_routes() -> Router<Arc<AppState>> {
    let commits_routes = Router::new()
        .route("/", post(create_commit_handler).get(list_commits_handler))
        .route("/:id", get(get_commit_handler))
        .route("/:id/delta", get(get_commit_delta_handler))
        .route("/:id/semantic-diff", get(get_commit_semantic_diff_handler))
        .route("/:id/checkout", post(checkout_commit_handler))
        .route("/:id/rollback", post(rollback_commit_handler));

    let branches_routes = Router::new()
        .route("/", post(create_branch_handler).get(list_branches_handler))
        .route(
            "/:id",
            get(get_branch_handler).delete(delete_branch_handler),
        )
        .route("/:id/switch", post(switch_branch_handler))
        .route("/merge", post(merge_branches_handler));

    // Project-scoped, GitLab-aligned surface (ADR-DES.API.rest-gitlab-alignment §4).
    // checkout/switch are intentionally absent (internal-only / removed).
    let project_commits_routes = Router::new()
        .route(
            "/commits",
            post(create_project_commit_handler).get(list_project_commits_handler),
        )
        .route("/commits/:sha", get(get_project_commit_handler))
        .route("/commits/:sha/diff", get(get_project_commit_diff_handler))
        .route(
            "/entities/:entity_id/history",
            get(get_entity_history_handler),
        )
        .route("/entities/:entity_id/blame", get(get_entity_blame_handler));

    let project_branches_routes = Router::new()
        .route(
            "/branches",
            post(create_project_branch_handler).get(list_project_branches_handler),
        )
        .route(
            "/branches/:name",
            get(get_project_branch_handler).delete(delete_project_branch_handler),
        );

    Router::new()
        .nest("/api/v1/versioning/commits", commits_routes)
        .nest("/api/v1/versioning/branches", branches_routes)
        .nest(
            "/api/v1/projects/:pid/repository",
            project_commits_routes.merge(project_branches_routes),
        )
        .route(
            "/api/v1/versioning/ontologies/:source_ontology_id/fork",
            post(fork_ontology_handler),
        )
        .route(
            "/api/v1/merge_requests",
            get(list_all_merge_requests_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests",
            get(list_project_merge_requests_handler).post(create_merge_request_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid",
            get(get_merge_request_handler).put(update_merge_request_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/merge",
            put(merge_merge_request_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/diffs",
            get(get_merge_request_diffs_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/checks",
            get(get_merge_request_checks_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/checks/rerun",
            post(rerun_merge_request_checks_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/approvals",
            get(get_merge_request_approvals_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/approve",
            post(approve_merge_request_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/reviews",
            post(submit_merge_request_review_handler),
        )
        .route(
            "/api/v1/projects/:pid/merge_requests/:iid/notes",
            get(list_merge_request_notes_handler).post(create_merge_request_note_handler),
        )
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        body::Body,
        http::{Request, StatusCode},
    };
    use tower::ServiceExt;

    fn test_state() -> Arc<AppState> {
        Arc::new(AppState {
            pg: None,
            branch_repo: None,
            commit_repo: None,
        })
    }

    #[tokio::test]
    async fn test_unknown_route_returns_404() {
        let app = build_routes().with_state(test_state());
        let response = app
            .oneshot(
                Request::builder()
                    .uri("/api/v1/versioning/nonexistent")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn test_entity_history_and_blame_routes_registered() {
        let app = build_routes().with_state(test_state());
        let project = uuid::Uuid::new_v4();
        for suffix in ["history", "blame"] {
            let response = app
                .clone()
                .oneshot(
                    Request::builder()
                        .uri(format!(
                            "/api/v1/projects/{project}/repository/entities/Employee/{suffix}"
                        ))
                        .body(Body::empty())
                        .unwrap(),
                )
                .await
                .unwrap();
            // No DB — expect SERVICE_UNAVAILABLE (route exists, not 404).
            assert_eq!(
                response.status(),
                StatusCode::SERVICE_UNAVAILABLE,
                "entity {suffix} route should be registered"
            );
        }
    }

    #[tokio::test]
    async fn test_commits_list_route_registered() {
        let app = build_routes().with_state(test_state());
        let response = app
            .oneshot(
                Request::builder()
                    .uri("/api/v1/versioning/commits")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        // No DB - expect SERVICE_UNAVAILABLE (route exists)
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    }
}
