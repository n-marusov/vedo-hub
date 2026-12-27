use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use tracing::{info, warn};

use crate::models::{
    ApiErrorResponse, CreateDeploymentRequest, CreateReleaseRequest, Deployment,
    DeploymentListQuery, PublishRequest, PublishResponse, Release, ReleaseCitation,
    ReleaseDiffEntry, ReleaseDiffQuery, ReleaseDiffResponse, SnapshotListResponse, SnapshotSummary,
};
use crate::AppState;

// [FIX] Allowed formats for published snapshots. Any other value must be
// rejected with 400 to prevent format strings leaking into filesystem paths
// (e.g. `format = "../../etc/passwd"`).
const ALLOWED_FORMATS: &[&str] = &["turtle", "rdf/xml", "owl", "n-triples", "jsonld"];

/// [FIX] Validates `ontology_id` against `^[A-Za-z0-9_-]+$` and returns a
/// `(StatusCode, Json<ApiErrorResponse>)` tuple on mismatch. This blocks path
/// traversal attempts like `../../etc/passwd` from reaching the storage layer
/// (which builds a filesystem path from the `ontology_id`) or the upstream
/// ontology-service URL path.
fn validate_ontology_id(ontology_id: &str) -> Result<(), (StatusCode, Json<ApiErrorResponse>)> {
    let valid = !ontology_id.is_empty()
        && ontology_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if !valid {
        warn!(
            ontology_id = %ontology_id,
            "[FIX] Rejecting ontology_id with invalid characters"
        );
        return Err((
            StatusCode::BAD_REQUEST,
            Json(ApiErrorResponse {
                error: "INVALID_ONTOLOGY_ID".to_string(),
                message: "ontology_id must match ^[A-Za-z0-9_-]+$".to_string(),
            }),
        ));
    }
    Ok(())
}

/// [FIX] Validates the requested export format against a known allowlist.
/// Returns `(StatusCode, Json<ApiErrorResponse>)` on mismatch.
fn validate_format(format: &str) -> Result<(), (StatusCode, Json<ApiErrorResponse>)> {
    if !ALLOWED_FORMATS.contains(&format) {
        warn!(
            format = %format,
            "[FIX] Rejecting unknown export format"
        );
        return Err((
            StatusCode::BAD_REQUEST,
            Json(ApiErrorResponse {
                error: "UNSUPPORTED_FORMAT".to_string(),
                message: format!("format must be one of: {}", ALLOWED_FORMATS.join(", ")),
            }),
        ));
    }
    Ok(())
}

/// Query parameters for listing snapshots.
#[derive(Debug, Deserialize)]
pub struct ListSnapshotsQuery {
    pub branch_id: Option<String>,
    pub commit_id: Option<String>,
}

/// `POST /api/v1/ontologies/{ontology_id}/publish`
///
/// Creates a published snapshot of an ontology. The payload is the serialized
/// ontology in the requested format (default: turtle).
pub async fn publish_snapshot_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Json(req): Json<PublishRequest>,
) -> Result<Json<PublishResponse>, (StatusCode, Json<ApiErrorResponse>)> {
    info!(
        ontology_id = %ontology_id,
        branch = ?req.branch_id,
        commit = ?req.commit_id,
        "Publish snapshot requested"
    );

    // [FIX] Validate ontology_id against path-traversal patterns before the
    // storage layer constructs a filesystem path from it.
    validate_ontology_id(&ontology_id)?;

    // Fetch ontology data from the ontology-service
    let format = req.format.unwrap_or_else(|| "turtle".to_string());
    // [FIX] Whitelist the format so arbitrary strings cannot leak into the
    // snapshot storage path extension.
    validate_format(&format)?;
    let ontology_payload = fetch_ontology_data(
        &state,
        &ontology_id,
        req.branch_id.as_deref(),
        req.commit_id.as_deref(),
        &format,
    )
    .await
    .map_err(|e| {
        warn!(error = %e, "Failed to fetch ontology data");
        (
            StatusCode::BAD_GATEWAY,
            Json(ApiErrorResponse {
                error: "ONTOLOGY_FETCH_FAILED".to_string(),
                message: format!("Failed to fetch ontology data from ontology-service: {e}"),
            }),
        )
    })?;

    // Create the snapshot record
    let snapshot = state
        .store
        .create_snapshot(
            &ontology_id,
            req.branch_id.as_deref(),
            req.commit_id.as_deref(),
            &ontology_payload,
            &format,
        )
        .await;

    info!(
        snapshot_id = %snapshot.id,
        ontology_id = %ontology_id,
        size_bytes = snapshot.size_bytes,
        "Snapshot published successfully"
    );

    Ok(Json(PublishResponse {
        id: snapshot.id.clone(),
        ontology_id: snapshot.ontology_id.clone(),
        status: snapshot.status,
        created_at: snapshot.created_at,
        storage_path: snapshot.storage_path.clone(),
    }))
}

/// `GET /api/v1/ontologies/{ontology_id}/snapshots`
///
/// Lists all snapshots for a given ontology.
pub async fn list_snapshots_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(_query): Query<ListSnapshotsQuery>,
) -> Result<Json<SnapshotListResponse>, (StatusCode, Json<ApiErrorResponse>)> {
    info!(ontology_id = %ontology_id, "Listing snapshots");
    // [FIX] Validate ontology_id on this handler too — it routes to
    // store.list_snapshots which builds a per-ontology lookup.
    validate_ontology_id(&ontology_id)?;

    let snapshots = state.store.list_snapshots(&ontology_id).await;
    let total = snapshots.len();

    let summaries: Vec<SnapshotSummary> = snapshots.into_iter().map(Into::into).collect();

    Ok(Json(SnapshotListResponse {
        snapshots: summaries,
        total,
    }))
}

/// `GET /api/v1/snapshots/{snapshot_id}`
///
/// Retrieves details of a specific snapshot.
pub async fn get_snapshot_handler(
    State(state): State<Arc<AppState>>,
    Path(snapshot_id): Path<String>,
) -> Result<Json<SnapshotSummary>, (StatusCode, Json<ApiErrorResponse>)> {
    info!(snapshot_id = %snapshot_id, "Getting snapshot details");

    match state.store.get_snapshot(&snapshot_id).await {
        Some(snapshot) => Ok(Json(snapshot.into())),
        None => Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorResponse {
                error: "SNAPSHOT_NOT_FOUND".to_string(),
                message: format!("Snapshot not found: {snapshot_id}"),
            }),
        )),
    }
}

/// `DELETE /api/v1/snapshots/{snapshot_id}`
///
/// Retires (soft-deletes) a snapshot.
pub async fn retire_snapshot_handler(
    State(state): State<Arc<AppState>>,
    Path(snapshot_id): Path<String>,
) -> Result<StatusCode, (StatusCode, Json<ApiErrorResponse>)> {
    info!(snapshot_id = %snapshot_id, "Retiring snapshot");

    if state.store.retire_snapshot(&snapshot_id).await {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorResponse {
                error: "SNAPSHOT_NOT_FOUND".to_string(),
                message: format!("Snapshot not found: {snapshot_id}"),
            }),
        ))
    }
}

/// Calls the ontology-service to fetch materialized ontology data.
async fn fetch_ontology_data(
    state: &AppState,
    ontology_id: &str,
    branch_id: Option<&str>,
    commit_id: Option<&str>,
    format: &str,
) -> Result<Vec<u8>, String> {
    let mut url = format!(
        "{}/api/v1/ontologies/{}/export",
        state.ontology_service_url, ontology_id
    );

    let mut params = Vec::new();
    params.push(format!("format={}", urlencoding(format)));
    if let Some(branch) = branch_id {
        params.push(format!("branch_id={}", urlencoding(branch)));
    }
    if let Some(commit) = commit_id {
        params.push(format!("commit_id={}", urlencoding(commit)));
    }
    if !params.is_empty() {
        url.push('?');
        url.push_str(&params.join("&"));
    }

    info!(
        url = %url,
        ontology_id = %ontology_id,
        format = %format,
        "Fetching ontology data from ontology-service"
    );

    let response = state
        .http_client
        .get(&url)
        .header("X-Trace-Id", format!("publish-{ontology_id}"))
        .send()
        .await
        .map_err(|e| format!("HTTP request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        return Err(format!("ontology-service returned {status}: {body}"));
    }

    let bytes = response
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response body: {e}"))?;
    Ok(bytes.to_vec())
}

// ── Project-scoped releases ───────────────────────────────────────────────

fn actor_from_headers(headers: &axum::http::HeaderMap, fallback: &str) -> String {
    headers
        .get("X-User-Name")
        .and_then(|v| v.to_str().ok())
        .map(str::trim)
        .filter(|name| !name.is_empty())
        .or_else(|| {
            headers
                .get("X-User-Id")
                .and_then(|v| v.to_str().ok())
                .map(str::trim)
                .filter(|id| !id.is_empty())
        })
        .map_or_else(|| fallback.to_string(), str::to_string)
}

fn has_publish_role(headers: &axum::http::HeaderMap) -> bool {
    let roles = headers
        .get("X-User-Roles")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    if roles.is_empty() {
        return true; // gateway enforces the role gate; direct calls without claims allowed in dev
    }
    roles.split(',').any(|role| {
        matches!(
            role.trim().to_lowercase().as_str(),
            "owner" | "maintainer" | "admin"
        )
    })
}

/// `GET /api/v1/projects/{project_id}/releases`
pub async fn list_project_releases_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
) -> Json<serde_json::Value> {
    info!(project_id = %project_id, "Listing project releases");
    let releases = state.store.list_releases(&project_id).await;
    let total = releases.len();
    Json(serde_json::json!({ "releases": releases, "total": total }))
}

/// `POST /api/v1/projects/{project_id}/releases`
pub async fn create_project_release_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
    headers: axum::http::HeaderMap,
    Json(req): Json<CreateReleaseRequest>,
) -> Result<(StatusCode, Json<Release>), (StatusCode, Json<ApiErrorResponse>)> {
    if !has_publish_role(&headers) {
        warn!(project_id = %project_id, "Publish denied — insufficient role");
        return Err((
            StatusCode::FORBIDDEN,
            Json(ApiErrorResponse {
                error: "PUBLISH_ROLE_REQUIRED".to_string(),
                message: "Maintainer role or higher is required to publish releases".to_string(),
            }),
        ));
    }
    let published_by = actor_from_headers(&headers, "unknown");
    match state
        .store
        .create_release(&project_id, &req, &published_by)
        .await
    {
        Ok(release) => {
            vedo_shared::increment_release_publish_count();
            info!(project_id = %project_id, release_id = %release.id, "Release published");
            Ok((StatusCode::CREATED, Json(release)))
        }
        Err(err) => {
            let (code, message) = match err.split_once(':') {
                Some((c, m)) => (c.trim(), m.trim()),
                None => ("RELEASE_ERROR", err.as_str()),
            };
            let status = if code == "DUPLICATE_TAG" {
                StatusCode::CONFLICT
            } else {
                StatusCode::BAD_REQUEST
            };
            Err((
                status,
                Json(ApiErrorResponse {
                    error: code.to_string(),
                    message: message.to_string(),
                }),
            ))
        }
    }
}

/// `GET /api/v1/projects/{project_id}/releases/{release_id}`
pub async fn get_project_release_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, release_id)): Path<(String, String)>,
) -> Result<Json<Release>, (StatusCode, Json<ApiErrorResponse>)> {
    match state.store.get_release(&project_id, &release_id).await {
        Some(release) => Ok(Json(release)),
        None => Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorResponse {
                error: "RELEASE_NOT_FOUND".to_string(),
                message: "Release not found".to_string(),
            }),
        )),
    }
}

/// `GET /api/v1/projects/{project_id}/releases/{release_id}/diff`
pub async fn get_project_release_diff_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, release_id)): Path<(String, String)>,
    Query(query): Query<ReleaseDiffQuery>,
) -> Result<Json<ReleaseDiffResponse>, (StatusCode, Json<ApiErrorResponse>)> {
    let release = state
        .store
        .get_release(&project_id, &release_id)
        .await
        .ok_or_else(|| {
            (
                StatusCode::NOT_FOUND,
                Json(ApiErrorResponse {
                    error: "RELEASE_NOT_FOUND".to_string(),
                    message: "Release not found".to_string(),
                }),
            )
        })?;
    let previous_ref = query
        .previous_tag
        .or(query.from)
        .or_else(|| release.previous_tag.clone());
    let from_commit = match previous_ref {
        Some(tag) => state
            .store
            .get_release(&project_id, &tag)
            .await
            .map(|prev| prev.commit_id),
        None => None,
    };
    let entries = vec![ReleaseDiffEntry {
        entity_type: "release".to_string(),
        entity_id: release.id.clone(),
        change_type: "published".to_string(),
        summary: format!(
            "Release {} at commit {}",
            release.tag_name, release.commit_id
        ),
    }];
    Ok(Json(ReleaseDiffResponse {
        from_commit,
        to_commit: release.commit_id,
        entries,
    }))
}

/// `POST /api/v1/projects/{project_id}/releases/{release_id}/doi`
pub async fn register_project_release_doi_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, release_id)): Path<(String, String)>,
) -> Result<Json<Release>, (StatusCode, Json<ApiErrorResponse>)> {
    match state.store.register_doi(&project_id, &release_id).await {
        Ok(release) => Ok(Json(release)),
        Err(err) => {
            let status = if err.starts_with("NOT_FOUND") {
                StatusCode::NOT_FOUND
            } else {
                StatusCode::CONFLICT
            };
            Err((
                status,
                Json(ApiErrorResponse {
                    error: "DOI_REGISTRATION_FAILED".to_string(),
                    message: err,
                }),
            ))
        }
    }
}

/// `GET /api/v1/projects/{project_id}/releases/{release_id}/citation`
pub async fn get_project_release_citation_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, release_id)): Path<(String, String)>,
) -> Result<Json<ReleaseCitation>, (StatusCode, Json<ApiErrorResponse>)> {
    let release = state
        .store
        .get_release(&project_id, &release_id)
        .await
        .ok_or_else(|| {
            (
                StatusCode::NOT_FOUND,
                Json(ApiErrorResponse {
                    error: "RELEASE_NOT_FOUND".to_string(),
                    message: "Release not found".to_string(),
                }),
            )
        })?;
    let doi_part = release
        .doi
        .as_ref()
        .map(|doi| format!(" DOI: {doi}."))
        .unwrap_or_default();
    let citation = format!(
        "{}. {} ({}) .{}",
        release.published_by, release.name, release.tag_name, doi_part
    );
    Ok(Json(ReleaseCitation {
        doi: release.doi,
        title: release.name,
        authors: release.published_by,
        published_at: release.created_at,
        citation,
    }))
}

// ── Deployments (deploy-on-push) ──────────────────────────────────────────

/// `GET /api/v1/deployments`
pub async fn list_deployments_handler(
    State(state): State<Arc<AppState>>,
    Query(query): Query<DeploymentListQuery>,
) -> Json<serde_json::Value> {
    let deployments = state.store.list_deployments(query.include_stopped).await;
    let total = deployments.len();
    Json(serde_json::json!({ "deployments": deployments, "total": total }))
}

/// `DELETE /api/v1/deployments/{deployment_id}`
pub async fn delete_deployment_handler(
    State(state): State<Arc<AppState>>,
    Path(deployment_id): Path<String>,
    headers: axum::http::HeaderMap,
) -> Result<StatusCode, (StatusCode, Json<ApiErrorResponse>)> {
    if !has_publish_role(&headers) {
        return Err((
            StatusCode::FORBIDDEN,
            Json(ApiErrorResponse {
                error: "DEPLOY_ROLE_REQUIRED".to_string(),
                message: "Maintainer role or higher is required to delete deployments".to_string(),
            }),
        ));
    }
    if state.store.delete_deployment(&deployment_id).await {
        Ok(StatusCode::NO_CONTENT)
    } else {
        Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorResponse {
                error: "DEPLOYMENT_NOT_FOUND".to_string(),
                message: "Deployment not found".to_string(),
            }),
        ))
    }
}

/// `GET /api/v1/deployments/{deployment_id}`
pub async fn get_deployment_handler(
    State(state): State<Arc<AppState>>,
    Path(deployment_id): Path<String>,
) -> Result<Json<Deployment>, (StatusCode, Json<ApiErrorResponse>)> {
    match state.store.get_deployment(&deployment_id).await {
        Some(deployment) => Ok(Json(deployment)),
        None => Err((
            StatusCode::NOT_FOUND,
            Json(ApiErrorResponse {
                error: "DEPLOYMENT_NOT_FOUND".to_string(),
                message: "Deployment not found".to_string(),
            }),
        )),
    }
}

/// `GET /api/v1/projects/{project_id}/deployments`
pub async fn list_project_deployments_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
    Query(query): Query<DeploymentListQuery>,
) -> Json<serde_json::Value> {
    let deployments = state
        .store
        .list_project_deployments(&project_id, query.include_stopped)
        .await;
    let total = deployments.len();
    Json(serde_json::json!({ "deployments": deployments, "total": total }))
}

/// `POST /api/v1/projects/{project_id}/deployments` — deploy-on-push trigger.
pub async fn create_project_deployment_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
    headers: axum::http::HeaderMap,
    Json(req): Json<CreateDeploymentRequest>,
) -> Result<(StatusCode, Json<Deployment>), (StatusCode, Json<ApiErrorResponse>)> {
    if !has_publish_role(&headers) {
        return Err((
            StatusCode::FORBIDDEN,
            Json(ApiErrorResponse {
                error: "DEPLOY_ROLE_REQUIRED".to_string(),
                message: "Maintainer role or higher is required to trigger deployments".to_string(),
            }),
        ));
    }
    let deployed_by = actor_from_headers(&headers, "system");
    let deployment = state
        .store
        .create_deployment(
            &project_id,
            req.branch.as_deref(),
            req.commit_id.as_deref(),
            req.tag_name.as_deref(),
            req.ontology_name.as_deref(),
            &deployed_by,
        )
        .await;
    let status = if deployment.status == "failed" {
        vedo_shared::increment_deployment_failure_count();
        warn!(project_id = %project_id, deployment_id = %deployment.id, "Deployment failed");
        StatusCode::UNPROCESSABLE_ENTITY
    } else {
        StatusCode::CREATED
    };
    Ok((status, Json(deployment)))
}

/// Simple URL encoding (replaces spaces with %20 and other reserved chars).
fn urlencoding(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            ' ' => "%20".to_string(),
            '/' => "%2F".to_string(),
            '?' => "%3F".to_string(),
            '&' => "%26".to_string(),
            '=' => "%3D".to_string(),
            '#' => "%23".to_string(),
            '%' => "%25".to_string(),
            _ => c.to_string(),
        })
        .collect()
}
