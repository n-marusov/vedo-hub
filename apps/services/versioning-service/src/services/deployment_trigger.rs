//! Deploy-on-push trigger.
//!
//! When a commit lands on the configured target branch (default `main`), the
//! versioning service records a deployment through publisher-service. Release
//! publication already calls the same endpoint; publisher storage deduplicates
//! by `(project_id, commit_id)` so both paths yield exactly one deployment.

use uuid::Uuid;

const DEFAULT_TARGET_BRANCH: &str = "main";
const DEFAULT_PUBLISHER_URL: &str = "http://publisher-service:8086";

/// Triggers a deployment when `branch_name` matches the configured target.
pub async fn trigger_deploy_on_push(
    ontology_id: Uuid,
    branch_name: &str,
    commit_id: Uuid,
    author_id: &str,
) {
    let target_branch =
        std::env::var("DEPLOY_TARGET_BRANCH").unwrap_or_else(|_| DEFAULT_TARGET_BRANCH.to_string());
    let publisher_url = std::env::var("PUBLISHER_SERVICE_URL")
        .unwrap_or_else(|_| DEFAULT_PUBLISHER_URL.to_string());
    trigger_deploy_with_config(
        ontology_id,
        branch_name,
        commit_id,
        author_id,
        &target_branch,
        &publisher_url,
    )
    .await;
}

/// Same as [`trigger_deploy_on_push`] with explicit target branch and URL
/// (used by tests and configurable callers).
pub async fn trigger_deploy_with_config(
    ontology_id: Uuid,
    branch_name: &str,
    commit_id: Uuid,
    author_id: &str,
    target_branch: &str,
    publisher_url: &str,
) {
    if branch_name != target_branch {
        tracing::debug!(
            branch = %branch_name,
            target_branch = %target_branch,
            commit_id = %commit_id,
            "Deploy-on-push skipped: not target branch"
        );
        return;
    }

    let publisher_url = publisher_url.trim_end_matches('/');
    let client = reqwest::Client::new();
    let project_id = ontology_id.to_string();

    tracing::info!(
        project_id = %project_id,
        branch = %branch_name,
        commit_id = %commit_id,
        "Deploy-on-push start"
    );

    // Resolve a release tag for this commit when one exists.
    let tag_name: Option<String> = match client
        .get(format!(
            "{publisher_url}/api/v1/projects/{project_id}/releases"
        ))
        .send()
        .await
    {
        Ok(resp) if resp.status().is_success() => resp
            .json::<serde_json::Value>()
            .await
            .ok()
            .and_then(|body| {
                body.get("releases")
                    .and_then(|r| r.as_array())
                    .and_then(|releases| {
                        releases
                            .iter()
                            .find(|r| {
                                r.get("commit_id").and_then(|c| c.as_str())
                                    == Some(&commit_id.to_string())
                            })
                            .and_then(|r| {
                                r.get("tag_name")
                                    .and_then(|t| t.as_str())
                                    .map(ToString::to_string)
                            })
                    })
            }),
        _ => None,
    };

    let payload = serde_json::json!({
        "branch": branch_name,
        "commit_id": commit_id.to_string(),
        "tag_name": tag_name,
    });

    let result = client
        .post(format!(
            "{publisher_url}/api/v1/projects/{project_id}/deployments"
        ))
        .header("X-User-Id", author_id)
        .header("X-User-Roles", "maintainer")
        .json(&payload)
        .send()
        .await;

    match result {
        Ok(resp) if resp.status().is_success() => {
            tracing::info!(
                project_id = %project_id,
                branch = %branch_name,
                commit_id = %commit_id,
                "Deploy-on-push finish"
            );
        }
        Ok(resp) => {
            tracing::warn!(
                project_id = %project_id,
                branch = %branch_name,
                commit_id = %commit_id,
                status = %resp.status(),
                "Deploy-on-push failed"
            );
        }
        Err(error) => {
            tracing::warn!(
                project_id = %project_id,
                branch = %branch_name,
                commit_id = %commit_id,
                error = %error,
                "Deploy-on-push request failed"
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Arc;
    use tokio::sync::Mutex;

    async fn mock_publisher() -> (String, Arc<Mutex<Vec<serde_json::Value>>>) {
        let calls = Arc::new(Mutex::new(Vec::new()));
        let calls_clone = calls.clone();
        let app = axum::Router::new()
            .route(
                "/api/v1/projects/:pid/releases",
                axum::routing::get(|| async { axum::Json(serde_json::json!({"releases": []})) }),
            )
            .route(
                "/api/v1/projects/:pid/deployments",
                axum::routing::post(move |axum::Json(body): axum::Json<serde_json::Value>| {
                    let calls = calls_clone.clone();
                    async move {
                        calls.lock().await.push(body);
                        (
                            axum::http::StatusCode::CREATED,
                            axum::Json(serde_json::json!({"id": "dep-1"})),
                        )
                    }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        (format!("http://{addr}"), calls)
    }

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_trigger_deployment_when_commit_lands_on_target_branch() {
        let (url, calls) = mock_publisher().await;
        let ontology_id = Uuid::new_v4();
        let commit_id = Uuid::new_v4();

        trigger_deploy_with_config(ontology_id, "main", commit_id, "user-1", "main", &url).await;

        let calls = calls.lock().await;
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0]["commit_id"], commit_id.to_string());
        assert_eq!(calls[0]["branch"], "main");
    }

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_not_trigger_deployment_when_commit_is_on_non_target_branch() {
        let (url, calls) = mock_publisher().await;

        trigger_deploy_with_config(
            Uuid::new_v4(),
            "feature/x",
            Uuid::new_v4(),
            "u",
            "main",
            &url,
        )
        .await;

        assert!(calls.lock().await.is_empty());
    }
}
