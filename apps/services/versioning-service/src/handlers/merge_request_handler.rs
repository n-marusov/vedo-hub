//! HTTP handlers for merge requests (GitLab-aligned, project-scoped).

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;
use std::sync::Arc;
use uuid::Uuid;

use crate::error::VersionError;
use crate::models::{
    CreateMergeRequestRequest, CreateNoteRequest, ListMergeRequestsParams, MergeBranchesRequest,
    MergeRequest, MergeRequestApproval, MergeRequestListResponse, MergeRequestNote,
    SubmitReviewRequest, UpdateMergeRequestRequest,
};
use crate::repositories::{BranchRepository, BranchRepositoryTrait, MergeRequestRepository};
use crate::AppState;

#[derive(Debug, Default, Deserialize)]
pub struct MergeActionRequest {
    pub author_id: Option<String>,
    pub author_name: Option<String>,
}

fn repo_from_state(state: &AppState) -> Result<MergeRequestRepository, VersionError> {
    let pg = state.pg.as_ref().ok_or(VersionError::PgNotConfigured)?;
    Ok(MergeRequestRepository::new(pg.pool().clone()))
}

fn parse_uuid(value: &str, label: &str) -> Result<Uuid, VersionError> {
    Uuid::parse_str(value)
        .map_err(|_| VersionError::InvalidRequest(format!("invalid {label}: {value}")))
}

fn header_string(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToOwned::to_owned)
}

fn resolve_author(
    headers: &HeaderMap,
    author_id: Option<String>,
    author_name: Option<String>,
) -> (String, String) {
    let id = author_id
        .or_else(|| header_string(headers, "x-user-id"))
        .unwrap_or_else(|| "system".to_string());
    let name = author_name
        .or_else(|| header_string(headers, "x-user-name"))
        .unwrap_or_else(|| id.clone());
    (id, name)
}

fn note_to_json(note: &MergeRequestNote) -> Value {
    json!({
        "id": note.id,
        "merge_request_id": note.merge_request_id,
        "author": note.author_name,
        "author_id": note.author_id,
        "author_name": note.author_name,
        "body": note.body,
        "parent_note_id": note.parent_note_id,
        "parent_comment_id": note.parent_note_id,
        "created_at": note.created_at,
        "updated_at": note.updated_at,
    })
}

fn approval_to_json(approval: &MergeRequestApproval) -> Value {
    json!({
        "merge_request_id": approval.merge_request_id,
        "user_id": approval.user_id,
        "user_name": approval.user_name,
        "state": approval.state,
        "created_at": approval.created_at,
    })
}

fn checks_to_json(mr: &MergeRequest) -> Vec<Value> {
    vec![json!({
        "id": "ontology-validation",
        "name": "Ontology validation",
        "status": mr.checks_status,
        "blocking": true,
        "message": if mr.checks_status == "passed" {
            "Validation passed"
        } else {
            "Validation requires attention"
        },
    })]
}

async fn branch_commits(
    repo: &MergeRequestRepository,
    project_id: Uuid,
    branch_name: &str,
    descending: bool,
) -> Result<
    Vec<(
        Uuid,
        Uuid,
        Option<Uuid>,
        String,
        String,
        String,
        Value,
        chrono::DateTime<chrono::Utc>,
    )>,
    VersionError,
> {
    let Some(branch_id) = repo.branch_id_by_name(project_id, branch_name).await? else {
        return Ok(Vec::new());
    };
    let order = if descending { "DESC" } else { "ASC" };
    let sql = format!(
        r"
        SELECT id, branch_id, parent_commit_id, message, author_id, author_name, delta, created_at
        FROM commits
        WHERE branch_id = $1
        ORDER BY created_at {order}
        LIMIT 100
        "
    );
    let rows = sqlx::query(&sql)
        .bind(branch_id)
        .fetch_all(repo.pool())
        .await?;
    let mut out = Vec::with_capacity(rows.len());
    for row in rows {
        out.push((
            row.try_get("id")?,
            row.try_get("branch_id")?,
            row.try_get("parent_commit_id")?,
            row.try_get("message")?,
            row.try_get("author_id")?,
            row.try_get("author_name")?,
            row.try_get("delta")?,
            row.try_get("created_at")?,
        ));
    }
    Ok(out)
}

fn delta_total_changes(delta: &Value) -> usize {
    ["added_triples", "removed_triples", "modified_triples"]
        .iter()
        .map(|key| {
            delta
                .get(*key)
                .and_then(Value::as_array)
                .map_or(0, Vec::len)
        })
        .sum()
}

async fn commits_for_mr(
    repo: &MergeRequestRepository,
    mr: &MergeRequest,
) -> Result<Vec<Value>, VersionError> {
    let rows = branch_commits(repo, mr.project_id, &mr.source_branch, true).await?;
    Ok(rows
        .into_iter()
        .map(
            |(id, branch_id, parent, message, author_id, author_name, delta, created_at)| {
                json!({
                    "id": id,
                    "branchId": branch_id,
                    "parentCommitId": parent,
                    "message": message,
                    "authorId": author_id,
                    "authorName": author_name,
                    "totalChanges": delta_total_changes(&delta),
                    "createdAt": created_at,
                })
            },
        )
        .collect())
}

async fn diffs_for_mr(
    repo: &MergeRequestRepository,
    mr: &MergeRequest,
) -> Result<Vec<Value>, VersionError> {
    let rows = branch_commits(repo, mr.project_id, &mr.source_branch, false).await?;
    let mut changes = Vec::new();
    for (_, _, _, _, _, _, delta, _) in rows {
        for triple in delta
            .get("added_triples")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            changes.push(json!({
                "entityId": triple.get("s").and_then(Value::as_str).unwrap_or(""),
                "entityType": "entity",
                "entityLabel": triple.get("o").and_then(Value::as_str).unwrap_or(""),
                "changeType": "added",
                "field": triple.get("p").and_then(Value::as_str).unwrap_or(""),
                "oldValue": Value::Null,
                "newValue": triple.get("o").and_then(Value::as_str),
            }));
        }
        for triple in delta
            .get("removed_triples")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            changes.push(json!({
                "entityId": triple.get("s").and_then(Value::as_str).unwrap_or(""),
                "entityType": "entity",
                "entityLabel": triple.get("o").and_then(Value::as_str).unwrap_or(""),
                "changeType": "removed",
                "field": triple.get("p").and_then(Value::as_str).unwrap_or(""),
                "oldValue": triple.get("o").and_then(Value::as_str),
                "newValue": Value::Null,
            }));
        }
        for modified in delta
            .get("modified_triples")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            changes.push(json!({
                "entityId": modified.get("s").and_then(Value::as_str).unwrap_or(""),
                "entityType": "entity",
                "entityLabel": modified.get("new_o").and_then(Value::as_str).unwrap_or(""),
                "changeType": "modified",
                "field": modified.get("p").and_then(Value::as_str).unwrap_or(""),
                "oldValue": modified.get("old_o").and_then(Value::as_str),
                "newValue": modified.get("new_o").and_then(Value::as_str),
            }));
        }
    }
    Ok(changes)
}

// ── List ────────────────────────────────────────────────────────────────

pub async fn list_all_merge_requests_handler(
    State(state): State<Arc<AppState>>,
    Query(params): Query<ListMergeRequestsParams>,
) -> Result<Json<MergeRequestListResponse>, VersionError> {
    let repo = repo_from_state(&state)?;
    let (items, total) = repo.list(None, &params).await?;
    Ok(Json(MergeRequestListResponse {
        items,
        total,
        page: params.page.unwrap_or(0),
        per_page: params.per_page.unwrap_or(20).clamp(1, 100),
    }))
}

pub async fn list_project_merge_requests_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
    Query(params): Query<ListMergeRequestsParams>,
) -> Result<Json<MergeRequestListResponse>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let (items, total) = repo.list(Some(project_id), &params).await?;
    Ok(Json(MergeRequestListResponse {
        items,
        total,
        page: params.page.unwrap_or(0),
        per_page: params.per_page.unwrap_or(20).clamp(1, 100),
    }))
}

// ── Create / Update ─────────────────────────────────────────────────────

pub async fn create_merge_request_handler(
    State(state): State<Arc<AppState>>,
    Path(project_id): Path<String>,
    headers: HeaderMap,
    Json(req): Json<CreateMergeRequestRequest>,
) -> Result<(StatusCode, Json<MergeRequest>), VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    if req.source_branch.trim().is_empty() || req.target_branch.trim().is_empty() {
        return Err(VersionError::InvalidRequest(
            "source_branch and target_branch are required".to_string(),
        ));
    }
    let repo = repo_from_state(&state)?;
    tracing::debug!(
        project_id = %project_id,
        source_branch = %req.source_branch,
        target_branch = %req.target_branch,
        "merge_request.create.validating"
    );
    for branch_name in [&req.source_branch, &req.target_branch] {
        if repo
            .branch_id_by_name(project_id, branch_name)
            .await?
            .is_none()
        {
            tracing::warn!(
                project_id = %project_id,
                branch = %branch_name,
                "merge_request.create.branch_not_found"
            );
            return Err(VersionError::BranchNotFound(branch_name.clone()));
        }
    }
    let (author_id, author_name) =
        resolve_author(&headers, req.author_id.clone(), req.author_name.clone());
    let mr = repo
        .create(project_id, &req, &author_id, &author_name)
        .await?;
    tracing::info!(
        project_id = %project_id,
        iid = mr.iid,
        source_branch = %mr.source_branch,
        target_branch = %mr.target_branch,
        "merge_request.created"
    );
    Ok((StatusCode::CREATED, Json(mr)))
}

pub async fn get_merge_request_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Value>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let commits = commits_for_mr(&repo, &mr).await?;
    let diffs = diffs_for_mr(&repo, &mr).await?;
    let notes = repo.list_notes(mr.id).await?;
    let approvals = repo.list_approvals(mr.id).await?;
    let approved_by: Vec<String> = approvals
        .iter()
        .filter(|approval| approval.state == "approved")
        .map(|approval| approval.user_id.clone())
        .collect();
    let notes_json: Vec<Value> = notes.iter().map(note_to_json).collect();
    let approvals_json: Vec<Value> = approvals.iter().map(approval_to_json).collect();
    let mut value =
        serde_json::to_value(&mr).map_err(|error| VersionError::Database(error.to_string()))?;
    if let Some(object) = value.as_object_mut() {
        object.insert("commits".to_string(), Value::Array(commits));
        object.insert("diffs".to_string(), Value::Array(diffs));
        object.insert("comments".to_string(), Value::Array(notes_json.clone()));
        object.insert("notes".to_string(), Value::Array(notes_json));
        object.insert("checks".to_string(), Value::Array(checks_to_json(&mr)));
        object.insert("approvals".to_string(), Value::Array(approvals_json));
        object.insert("approvedBy".to_string(), json!(approved_by));
        object.insert("comment_count".to_string(), json!(notes.len()));
    }
    Ok(Json(value))
}

pub async fn update_merge_request_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
    Json(req): Json<UpdateMergeRequestRequest>,
) -> Result<Json<MergeRequest>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.update(project_id, iid, &req).await?;
    Ok(Json(mr))
}

// ── Merge ───────────────────────────────────────────────────────────────

pub async fn merge_merge_request_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
    headers: HeaderMap,
    Json(req): Json<MergeActionRequest>,
) -> Result<Json<MergeRequest>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    if mr.state == "merged" {
        return Ok(Json(mr));
    }
    let approvals = repo.list_approvals(mr.id).await?;
    validate_merge_preconditions(&mr, &approvals)?;
    let Some(source_branch_id) = repo
        .branch_id_by_name(project_id, &mr.source_branch)
        .await?
    else {
        return Err(VersionError::BranchNotFound(mr.source_branch.clone()));
    };
    let Some(target_branch_id) = repo
        .branch_id_by_name(project_id, &mr.target_branch)
        .await?
    else {
        return Err(VersionError::BranchNotFound(mr.target_branch.clone()));
    };
    let (author_id, author_name) = resolve_author(&headers, req.author_id, req.author_name);
    let pg = state.pg.as_ref().ok_or(VersionError::PgNotConfigured)?;
    let branch_repo = BranchRepository::new(pg.pool().clone());
    let merge_response = branch_repo
        .merge_branches(&MergeBranchesRequest {
            source_branch_id,
            target_branch_id,
            message: format!(
                "Merge branch '{}' into '{}'",
                mr.source_branch, mr.target_branch
            ),
            author_id: author_id.clone(),
            author_name: author_name.clone(),
            // Protected targets may only be merged through the MR workflow.
            allow_protected: true,
        })
        .await?;
    let updated = repo
        .mark_merged(mr.id, merge_response.merge_commit_id)
        .await?;
    tracing::info!(
        audit_event = "merge_request.merged",
        project_id = %project_id,
        iid = iid,
        merge_request_id = %mr.id,
        target_branch = %mr.target_branch,
        merge_commit_id = %merge_response.merge_commit_id,
        user_id = %author_id,
        "Merge request merged"
    );
    Ok(Json(updated))
}

/// Validates server-side merge preconditions (BR-action.merge-request-workflow):
/// all required approvals present and checks passed.
pub(crate) fn validate_merge_preconditions(
    mr: &MergeRequest,
    approvals: &[MergeRequestApproval],
) -> Result<(), VersionError> {
    if mr.checks_status != "passed" {
        return Err(VersionError::MergePreconditionFailed(format!(
            "checks_status={}",
            mr.checks_status
        )));
    }
    let approved = i32::try_from(
        approvals
            .iter()
            .filter(|approval| approval.state == "approved")
            .count(),
    )
    .unwrap_or(i32::MAX);
    let required = mr.required_approvals.max(0);
    if approved < required {
        return Err(VersionError::MergePreconditionFailed(format!(
            "insufficient approvals: {approved}/{required}"
        )));
    }
    Ok(())
}

// ── Diffs / Checks / Approvals ──────────────────────────────────────────

pub async fn get_merge_request_diffs_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Vec<Value>>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    Ok(Json(diffs_for_mr(&repo, &mr).await?))
}

pub async fn get_merge_request_checks_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Vec<Value>>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    Ok(Json(checks_to_json(&mr)))
}

pub async fn rerun_merge_request_checks_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Vec<Value>>, VersionError> {
    get_merge_request_checks_handler(State(state), Path((project_id, iid))).await
}

pub async fn get_merge_request_approvals_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Vec<Value>>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let approvals = repo.list_approvals(mr.id).await?;
    Ok(Json(approvals.iter().map(approval_to_json).collect()))
}

pub async fn approve_merge_request_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
    headers: HeaderMap,
) -> Result<Json<Value>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let (author_id, author_name) = resolve_author(&headers, None, None);
    let approval = repo
        .upsert_approval(mr.id, &author_id, &author_name, "approved")
        .await?;
    Ok(Json(json!({ "approval": approval_to_json(&approval) })))
}

pub async fn submit_merge_request_review_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
    headers: HeaderMap,
    Json(req): Json<SubmitReviewRequest>,
) -> Result<Json<Value>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let (author_id, author_name) =
        resolve_author(&headers, req.author_id.clone(), req.author_name.clone());
    let state_value = match req.decision.as_str() {
        "approve" => "approved",
        "request_changes" => "changes_requested",
        _ => "commented",
    };
    let approval = repo
        .upsert_approval(mr.id, &author_id, &author_name, state_value)
        .await?;
    if let Some(body) = req
        .body
        .as_deref()
        .map(str::trim)
        .filter(|body| !body.is_empty())
    {
        let _ = repo
            .create_note(
                mr.id,
                &CreateNoteRequest {
                    body: body.to_string(),
                    parent_note_id: None,
                    parent_comment_id: None,
                    author_id: Some(author_id),
                    author_name: Some(author_name),
                },
                &approval.user_id,
                &approval.user_name,
            )
            .await?;
    }
    Ok(Json(json!({ "approval": approval_to_json(&approval) })))
}

// ── Notes ───────────────────────────────────────────────────────────────

pub async fn list_merge_request_notes_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
) -> Result<Json<Value>, VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let notes = repo.list_notes(mr.id).await?;
    let items: Vec<Value> = notes.iter().map(note_to_json).collect();
    Ok(Json(json!({ "comments": items, "total": items.len() })))
}

pub async fn create_merge_request_note_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, iid)): Path<(String, i64)>,
    headers: HeaderMap,
    Json(req): Json<CreateNoteRequest>,
) -> Result<(StatusCode, Json<Value>), VersionError> {
    let project_id = parse_uuid(&project_id, "project id")?;
    if req.body.trim().is_empty() {
        return Err(VersionError::InvalidRequest(
            "note body is required".to_string(),
        ));
    }
    let repo = repo_from_state(&state)?;
    let mr = repo.get(project_id, iid).await?;
    let (author_id, author_name) =
        resolve_author(&headers, req.author_id.clone(), req.author_name.clone());
    let note = repo
        .create_note(mr.id, &req, &author_id, &author_name)
        .await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({ "comment": note_to_json(&note) })),
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    fn merge_request(checks_status: &str, required_approvals: i32) -> MergeRequest {
        let now = Utc::now();
        MergeRequest {
            id: Uuid::new_v4(),
            project_id: Uuid::new_v4(),
            iid: 1,
            title: "MR".to_string(),
            description: String::new(),
            source_branch: "feature".to_string(),
            target_branch: "main".to_string(),
            author_id: "author".to_string(),
            author_name: "Author".to_string(),
            state: "open".to_string(),
            merge_status: "mergeable".to_string(),
            checks_status: checks_status.to_string(),
            required_approvals,
            merge_commit_id: None,
            created_at: now,
            updated_at: now,
        }
    }

    fn approval(state: &str) -> MergeRequestApproval {
        MergeRequestApproval {
            merge_request_id: Uuid::new_v4(),
            user_id: Uuid::new_v4().to_string(),
            user_name: "Reviewer".to_string(),
            state: state.to_string(),
            created_at: Utc::now(),
        }
    }

    // Validates: BR-action.merge-request-workflow
    #[test]
    fn failed_checks_merge_precondition_returns_error() {
        let mr = merge_request("failed", 1);
        let result = validate_merge_preconditions(&mr, &[approval("approved")]);
        assert!(matches!(
            result,
            Err(VersionError::MergePreconditionFailed(_))
        ));
    }

    // Validates: BR-action.merge-request-workflow
    #[test]
    fn insufficient_approvals_merge_precondition_returns_error() {
        let mr = merge_request("passed", 2);
        let result = validate_merge_preconditions(&mr, &[approval("approved")]);
        assert!(matches!(
            result,
            Err(VersionError::MergePreconditionFailed(_))
        ));
    }

    // Validates: BR-action.merge-request-workflow
    #[test]
    fn passed_checks_and_required_approvals_merge_precondition_succeeds() {
        let mr = merge_request("passed", 1);
        let result = validate_merge_preconditions(&mr, &[approval("approved")]);
        assert!(result.is_ok());
    }

    // Validates: BR-integrity.branch-protection
    #[test]
    fn direct_merge_request_defaults_allow_protected_false() {
        let json = serde_json::json!({
            "source_branch_id": Uuid::new_v4().to_string(),
            "target_branch_id": Uuid::new_v4().to_string(),
            "message": "merge",
            "author_id": "u",
            "author_name": "U",
        });
        let req: MergeBranchesRequest = serde_json::from_value(json).unwrap();
        assert!(!req.allow_protected);
    }
}
