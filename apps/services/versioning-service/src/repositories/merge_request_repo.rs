//! Merge request repository — `PostgreSQL` data access.

use chrono::Utc;
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::error::VersionError;
use crate::models::{
    CreateMergeRequestRequest, CreateNoteRequest, ListMergeRequestsParams, MergeRequest,
    MergeRequestApproval, MergeRequestNote, UpdateMergeRequestRequest,
};

pub struct MergeRequestRepository {
    pool: PgPool,
}

impl MergeRequestRepository {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    pub async fn list(
        &self,
        project_id: Option<Uuid>,
        params: &ListMergeRequestsParams,
    ) -> Result<(Vec<MergeRequest>, u64), VersionError> {
        let page = params.page.unwrap_or(0);
        let per_page = params.per_page.unwrap_or(20).clamp(1, 100);
        let offset = page * per_page;
        let state = params.state.as_deref().filter(|v| !v.is_empty());
        let search = params.search.as_deref().filter(|v| !v.is_empty());

        let total: i64 = sqlx::query_scalar(
            r"
            SELECT COUNT(*) FROM merge_requests
            WHERE ($1::uuid IS NULL OR project_id = $1)
              AND ($2::text IS NULL OR ($2 = 'open' AND state IN ('open', 'opened')) OR state = $2)
              AND ($3::text IS NULL OR title ILIKE '%' || $3 || '%' OR description ILIKE '%' || $3 || '%')
            ",
        )
        .bind(project_id)
        .bind(state)
        .bind(search)
        .fetch_one(&self.pool)
        .await?;

        let rows = sqlx::query(
            r"
            SELECT id, project_id, iid, title, description, source_branch, target_branch,
                   author_id, author_name, state, merge_status, checks_status,
                   required_approvals, merge_commit_id, created_at, updated_at
            FROM merge_requests
            WHERE ($1::uuid IS NULL OR project_id = $1)
              AND ($2::text IS NULL OR ($2 = 'open' AND state IN ('open', 'opened')) OR state = $2)
              AND ($3::text IS NULL OR title ILIKE '%' || $3 || '%' OR description ILIKE '%' || $3 || '%')
            ORDER BY created_at DESC, iid DESC
            LIMIT $4 OFFSET $5
            ",
        )
        .bind(project_id)
        .bind(state)
        .bind(search)
        .bind(i64::try_from(per_page).unwrap_or(i64::MAX))
        .bind(i64::try_from(offset).unwrap_or(i64::MAX))
        .fetch_all(&self.pool)
        .await?;

        let items = rows
            .iter()
            .map(row_to_merge_request)
            .collect::<Result<Vec<_>, _>>()?;
        Ok((items, u64::try_from(total).unwrap_or(0)))
    }

    pub async fn get(&self, project_id: Uuid, iid: i64) -> Result<MergeRequest, VersionError> {
        let row = sqlx::query(
            r"
            SELECT id, project_id, iid, title, description, source_branch, target_branch,
                   author_id, author_name, state, merge_status, checks_status,
                   required_approvals, merge_commit_id, created_at, updated_at
            FROM merge_requests
            WHERE project_id = $1 AND iid = $2
            ",
        )
        .bind(project_id)
        .bind(iid)
        .fetch_optional(&self.pool)
        .await?
        .ok_or_else(|| VersionError::MergeRequestNotFound(format!("{project_id}!{iid}")))?;
        row_to_merge_request(&row)
    }

    pub async fn create(
        &self,
        project_id: Uuid,
        req: &CreateMergeRequestRequest,
        author_id: &str,
        author_name: &str,
    ) -> Result<MergeRequest, VersionError> {
        let mut tx = self.pool.begin().await?;

        let next_iid: i64 = sqlx::query_scalar(
            "SELECT COALESCE(MAX(iid), 0) + 1 FROM merge_requests WHERE project_id = $1",
        )
        .bind(project_id)
        .fetch_one(&mut *tx)
        .await?;

        let row = sqlx::query(
            r"
            INSERT INTO merge_requests
                (project_id, iid, title, description, source_branch, target_branch,
                 author_id, author_name, state, merge_status, checks_status, required_approvals)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'opened', 'mergeable', 'passed', 1)
            RETURNING id, project_id, iid, title, description, source_branch, target_branch,
                      author_id, author_name, state, merge_status, checks_status,
                      required_approvals, merge_commit_id, created_at, updated_at
            ",
        )
        .bind(project_id)
        .bind(next_iid)
        .bind(&req.title)
        .bind(&req.description)
        .bind(&req.source_branch)
        .bind(&req.target_branch)
        .bind(author_id)
        .bind(author_name)
        .fetch_one(&mut *tx)
        .await?;

        tx.commit().await?;
        row_to_merge_request(&row)
    }

    pub async fn update(
        &self,
        project_id: Uuid,
        iid: i64,
        req: &UpdateMergeRequestRequest,
    ) -> Result<MergeRequest, VersionError> {
        let existing = self.get(project_id, iid).await?;
        let title = req.title.clone().unwrap_or(existing.title);
        let description = req.description.clone().unwrap_or(existing.description);
        let target_branch = req.target_branch.clone().unwrap_or(existing.target_branch);
        let state = match req.state_event.as_deref() {
            Some("close") => "closed",
            Some("reopen") => "opened",
            Some("merge") => "merged",
            _ => existing.state.as_str(),
        };

        let row = sqlx::query(
            r"
            UPDATE merge_requests
            SET title = $3, description = $4, target_branch = $5, state = $6, updated_at = $7
            WHERE project_id = $1 AND iid = $2
            RETURNING id, project_id, iid, title, description, source_branch, target_branch,
                      author_id, author_name, state, merge_status, checks_status,
                      required_approvals, merge_commit_id, created_at, updated_at
            ",
        )
        .bind(project_id)
        .bind(iid)
        .bind(title)
        .bind(description)
        .bind(target_branch)
        .bind(state)
        .bind(Utc::now())
        .fetch_one(&self.pool)
        .await?;
        row_to_merge_request(&row)
    }

    pub async fn mark_merged(
        &self,
        id: Uuid,
        merge_commit_id: Uuid,
    ) -> Result<MergeRequest, VersionError> {
        let row = sqlx::query(
            r"
            UPDATE merge_requests
            SET state = 'merged', merge_status = 'merged', merge_commit_id = $2, updated_at = $3
            WHERE id = $1
            RETURNING id, project_id, iid, title, description, source_branch, target_branch,
                      author_id, author_name, state, merge_status, checks_status,
                      required_approvals, merge_commit_id, created_at, updated_at
            ",
        )
        .bind(id)
        .bind(merge_commit_id)
        .bind(Utc::now())
        .fetch_one(&self.pool)
        .await?;
        row_to_merge_request(&row)
    }

    pub async fn list_notes(&self, mr_id: Uuid) -> Result<Vec<MergeRequestNote>, VersionError> {
        let rows = sqlx::query(
            r"
            SELECT id, merge_request_id, author_id, author_name, body, parent_note_id,
                   created_at, updated_at
            FROM merge_request_notes
            WHERE merge_request_id = $1
            ORDER BY created_at ASC
            ",
        )
        .bind(mr_id)
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                Ok(MergeRequestNote {
                    id: row.try_get("id")?,
                    merge_request_id: row.try_get("merge_request_id")?,
                    author_id: row.try_get("author_id")?,
                    author_name: row.try_get("author_name")?,
                    body: row.try_get("body")?,
                    parent_note_id: row.try_get("parent_note_id")?,
                    created_at: row.try_get("created_at")?,
                    updated_at: row.try_get("updated_at")?,
                })
            })
            .collect()
    }

    pub async fn create_note(
        &self,
        mr_id: Uuid,
        req: &CreateNoteRequest,
        author_id: &str,
        author_name: &str,
    ) -> Result<MergeRequestNote, VersionError> {
        let row = sqlx::query(
            r"
            INSERT INTO merge_request_notes
                (merge_request_id, author_id, author_name, body, parent_note_id)
            VALUES ($1, $2, $3, $4, $5)
            RETURNING id, merge_request_id, author_id, author_name, body, parent_note_id,
                      created_at, updated_at
            ",
        )
        .bind(mr_id)
        .bind(author_id)
        .bind(author_name)
        .bind(&req.body)
        .bind(req.parent_note_id.or(req.parent_comment_id))
        .fetch_one(&self.pool)
        .await?;
        Ok(MergeRequestNote {
            id: row.try_get("id")?,
            merge_request_id: row.try_get("merge_request_id")?,
            author_id: row.try_get("author_id")?,
            author_name: row.try_get("author_name")?,
            body: row.try_get("body")?,
            parent_note_id: row.try_get("parent_note_id")?,
            created_at: row.try_get("created_at")?,
            updated_at: row.try_get("updated_at")?,
        })
    }

    pub async fn list_approvals(
        &self,
        mr_id: Uuid,
    ) -> Result<Vec<MergeRequestApproval>, VersionError> {
        let rows = sqlx::query(
            r"
            SELECT merge_request_id, user_id, user_name, state, created_at
            FROM merge_request_approvals
            WHERE merge_request_id = $1
            ORDER BY created_at ASC
            ",
        )
        .bind(mr_id)
        .fetch_all(&self.pool)
        .await?;
        rows.iter()
            .map(|row| {
                Ok(MergeRequestApproval {
                    merge_request_id: row.try_get("merge_request_id")?,
                    user_id: row.try_get("user_id")?,
                    user_name: row.try_get("user_name")?,
                    state: row.try_get("state")?,
                    created_at: row.try_get("created_at")?,
                })
            })
            .collect()
    }

    pub async fn upsert_approval(
        &self,
        mr_id: Uuid,
        user_id: &str,
        user_name: &str,
        state: &str,
    ) -> Result<MergeRequestApproval, VersionError> {
        let row = sqlx::query(
            r"
            INSERT INTO merge_request_approvals (merge_request_id, user_id, user_name, state)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (merge_request_id, user_id)
            DO UPDATE SET state = EXCLUDED.state, user_name = EXCLUDED.user_name
            RETURNING merge_request_id, user_id, user_name, state, created_at
            ",
        )
        .bind(mr_id)
        .bind(user_id)
        .bind(user_name)
        .bind(state)
        .fetch_one(&self.pool)
        .await?;
        Ok(MergeRequestApproval {
            merge_request_id: row.try_get("merge_request_id")?,
            user_id: row.try_get("user_id")?,
            user_name: row.try_get("user_name")?,
            state: row.try_get("state")?,
            created_at: row.try_get("created_at")?,
        })
    }

    pub async fn branch_id_by_name(
        &self,
        project_id: Uuid,
        name: &str,
    ) -> Result<Option<Uuid>, VersionError> {
        let id: Option<Uuid> = sqlx::query_scalar(
            "SELECT id FROM branches WHERE ontology_id = $1 AND name = $2 LIMIT 1",
        )
        .bind(project_id)
        .bind(name)
        .fetch_optional(&self.pool)
        .await?;
        Ok(id)
    }
}

fn row_to_merge_request(row: &sqlx::postgres::PgRow) -> Result<MergeRequest, VersionError> {
    Ok(MergeRequest {
        id: row.try_get("id")?,
        project_id: row.try_get("project_id")?,
        iid: row.try_get("iid")?,
        title: row.try_get("title")?,
        description: row.try_get("description")?,
        source_branch: row.try_get("source_branch")?,
        target_branch: row.try_get("target_branch")?,
        author_id: row.try_get("author_id")?,
        author_name: row.try_get("author_name")?,
        state: row.try_get("state")?,
        merge_status: row.try_get("merge_status")?,
        checks_status: row.try_get("checks_status")?,
        required_approvals: row.try_get("required_approvals")?,
        merge_commit_id: row.try_get("merge_commit_id")?,
        created_at: row.try_get("created_at")?,
        updated_at: row.try_get("updated_at")?,
    })
}
