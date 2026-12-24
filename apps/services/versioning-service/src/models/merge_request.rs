//! Merge request domain models and request/response types.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct MergeRequest {
    pub id: Uuid,
    pub project_id: Uuid,
    pub iid: i64,
    pub title: String,
    pub description: String,
    pub source_branch: String,
    pub target_branch: String,
    pub author_id: String,
    pub author_name: String,
    pub state: String,
    pub merge_status: String,
    pub checks_status: String,
    pub required_approvals: i32,
    pub merge_commit_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct MergeRequestNote {
    pub id: Uuid,
    pub merge_request_id: Uuid,
    pub author_id: String,
    pub author_name: String,
    pub body: String,
    pub parent_note_id: Option<Uuid>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, sqlx::FromRow)]
pub struct MergeRequestApproval {
    pub merge_request_id: Uuid,
    pub user_id: String,
    pub user_name: String,
    pub state: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Default, Deserialize)]
pub struct ListMergeRequestsParams {
    pub state: Option<String>,
    pub scope: Option<String>,
    pub search: Option<String>,
    pub page: Option<u64>,
    pub per_page: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct CreateMergeRequestRequest {
    pub source_branch: String,
    pub target_branch: String,
    pub title: String,
    #[serde(default)]
    pub description: String,
    pub author_id: Option<String>,
    pub author_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct UpdateMergeRequestRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub target_branch: Option<String>,
    pub state_event: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateNoteRequest {
    #[serde(alias = "text")]
    pub body: String,
    pub parent_note_id: Option<Uuid>,
    pub parent_comment_id: Option<Uuid>,
    pub author_id: Option<String>,
    pub author_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SubmitReviewRequest {
    pub decision: String,
    #[serde(alias = "comment")]
    pub body: Option<String>,
    pub author_id: Option<String>,
    pub author_name: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct MergeRequestListResponse {
    pub items: Vec<MergeRequest>,
    pub total: u64,
    pub page: u64,
    pub per_page: u64,
}
