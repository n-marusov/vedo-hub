//! HTTP client for the versioning service used by ontology write handlers.
//!
//! Every ABox mutation records a commit through the versioning service so the
//! write path follows branch → commit → Merge Request → merge instead of
//! living only in Neo4j (ADR-DES.API.write-path-invariant).

use reqwest::Client;
use serde_json::{json, Value};
use std::time::Duration;
use tracing::{debug, warn};
use uuid::Uuid;

/// Result of recording a commit.
#[derive(Debug, Clone)]
pub struct RecordedCommit {
    pub commit_id: String,
    pub branch_name: String,
}

/// Thin client around the versioning service REST API.
#[derive(Debug, Clone)]
pub struct VersioningClient {
    client: Client,
    base_url: String,
}

impl VersioningClient {
    pub fn new() -> Self {
        let base_url = std::env::var("VERSIONING_SERVICE_URL")
            .unwrap_or_else(|_| "http://versioning-service:8083".to_string());
        Self::with_base_url(base_url)
    }

    /// Creates a client targeting an explicit versioning-service base URL.
    pub fn with_base_url(base_url: impl Into<String>) -> Self {
        let base_url = base_url.into();
        Self {
            client: Client::builder()
                .timeout(Duration::from_secs(10))
                .build()
                .unwrap_or_else(|_| Client::new()),
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    /// Records a commit on `branch_name` for `ontology_id`.
    ///
    /// Creates the branch when it does not exist yet. Returns an error when
    /// the versioning service rejects the request; callers decide whether to
    /// degrade (with a WARN) or fail.
    pub async fn record_commit(
        &self,
        ontology_id: &str,
        branch_name: &str,
        author_id: &str,
        author_name: &str,
        message: &str,
        delta: Value,
    ) -> Result<RecordedCommit, String> {
        let branch_id = self.ensure_branch(ontology_id, branch_name).await?;
        let body = json!({
            "branch_id": branch_id,
            "message": message,
            "author_id": author_id,
            "author_name": author_name,
            "delta": delta,
        });
        let resp = self
            .client
            .post(format!("{}/api/v1/versioning/commits", self.base_url))
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("versioning commit request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "versioning commit rejected with status {}",
                resp.status()
            ));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("invalid versioning commit response: {e}"))?;
        let commit_id = payload
            .get("id")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| "versioning response missing commit id".to_string())?;
        debug!(ontology_id, branch_name, commit_id = %commit_id, "Recorded ABox commit");
        Ok(RecordedCommit {
            commit_id,
            branch_name: branch_name.to_string(),
        })
    }

    async fn ensure_branch(&self, ontology_id: &str, branch_name: &str) -> Result<String, String> {
        // 1) Try to create the branch (legacy endpoint accepts ontology_id UUID).
        if let Ok(ontology_uuid) = Uuid::parse_str(ontology_id) {
            let body = json!({ "name": branch_name, "ontology_id": ontology_uuid });
            if let Ok(resp) = self
                .client
                .post(format!("{}/api/v1/versioning/branches", self.base_url))
                .json(&body)
                .send()
                .await
            {
                if resp.status().is_success() {
                    if let Ok(payload) = resp.json::<Value>().await {
                        if let Some(id) = payload.get("id").and_then(Value::as_str) {
                            return Ok(id.to_string());
                        }
                    }
                }
            }
        }

        // 2) Branch already exists (or ontology_id is a project slug): look it up.
        let lookup = format!(
            "{}/api/v1/projects/{}/repository/branches/{}",
            self.base_url, ontology_id, branch_name
        );
        let resp = self
            .client
            .get(&lookup)
            .send()
            .await
            .map_err(|e| format!("versioning branch lookup failed: {e}"))?;
        if !resp.status().is_success() {
            warn!(ontology_id, branch_name, status = %resp.status(), "Versioning branch lookup failed");
            return Err(format!(
                "versioning branch {branch_name} not found (status {})",
                resp.status()
            ));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("invalid versioning branch response: {e}"))?;
        payload
            .get("id")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| "versioning branch response missing id".to_string())
    }
}

impl Default for VersioningClient {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{routing::post, Json, Router};
    use std::sync::{Arc, Mutex};

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_record_commit_when_versioning_service_accepts() {
        // given: a mock versioning service that accepts branch + commit
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let captured = Arc::new(Mutex::new(Vec::<Value>::new()));
        let captured_clone = captured.clone();
        let app = Router::new()
            .route(
                "/api/v1/versioning/branches",
                post(|| async {
                    Json(json!({"id": "11111111-1111-1111-1111-111111111111", "name": "feature/test"}))
                }),
            )
            .route(
                "/api/v1/versioning/commits",
                post(move |Json(body): Json<Value>| {
                    let captured = captured_clone.clone();
                    async move {
                        captured.lock().unwrap().push(body);
                        Json(json!({"id": "22222222-2222-2222-2222-222222222222"}))
                    }
                }),
            );
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        let client = VersioningClient {
            client: Client::new(),
            base_url: format!("http://{addr}"),
        };

        // when: a commit is recorded for an ontology branch
        let result = client
            .record_commit(
                "33333333-3333-3333-3333-333333333333",
                "feature/test",
                "user-1",
                "User One",
                "ABox edit",
                json!({"added_triples": []}),
            )
            .await;

        // then: the versioning service receives the commit and its id is returned
        let commit = result.expect("commit should succeed");
        assert_eq!(commit.commit_id, "22222222-2222-2222-2222-222222222222");
        let bodies = captured.lock().unwrap();
        assert_eq!(bodies.len(), 1);
        assert_eq!(
            bodies[0]["branch_id"],
            "11111111-1111-1111-1111-111111111111"
        );
        assert_eq!(bodies[0]["message"], "ABox edit");
    }
}
