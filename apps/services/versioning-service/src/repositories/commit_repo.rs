//! Commit repository — `PostgreSQL` data access for commits.
//!
//! Provides SQL queries for commit CRUD, history listing, and delta
//! persistence using `sqlx`.

use chrono::{DateTime, Utc};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::error::VersionError;
use crate::models::{
    Commit, CommitDelta, CommitSummary, CreateCommitRequest, ListCommitsParams, PaginatedResponse,
};

// ── Trait ────────────────────────────────────────────────────────────────

/// Trait for commit repository operations. Allows mocking in unit tests.
#[async_trait::async_trait]
pub trait CommitRepositoryTrait: Send + Sync {
    /// Creates a new commit with the given delta.
    async fn create(&self, req: &CreateCommitRequest) -> Result<Commit, VersionError>;

    /// Retrieves a single commit by its ID, including the full delta.
    async fn get_by_id(&self, id: Uuid) -> Result<Commit, VersionError>;

    /// Lists commits with optional branch filtering, pagination, and sorting.
    async fn list(
        &self,
        params: &ListCommitsParams,
    ) -> Result<PaginatedResponse<CommitSummary>, VersionError>;

    /// Retrieves the delta for a specific commit.
    async fn get_delta(&self, id: Uuid) -> Result<CommitDelta, VersionError>;

    /// Checks whether `target_commit_id` is an ancestor of `head_commit_id`.
    async fn is_ancestor_of(
        &self,
        head_commit_id: Uuid,
        target_commit_id: Uuid,
    ) -> Result<bool, VersionError>;

    /// Returns the number of commits on a given branch.
    async fn count_by_branch(&self, branch_id: Uuid) -> Result<i64, VersionError>;

    /// Lists commits for a project whose delta touches the given entity.
    ///
    /// Commits are returned newest-first. When `ref_name` names a branch (or
    /// resolves to one via a commit/branch UUID), results are scoped to that
    /// branch; otherwise all branches of the project are searched.
    async fn list_entity_commits(
        &self,
        ontology_id: Uuid,
        entity_id: &str,
        ref_name: Option<&str>,
    ) -> Result<Vec<Commit>, VersionError>;
}

/// Repository for commit operations against `PostgreSQL`.
pub struct CommitRepository {
    pool: PgPool,
}

impl CommitRepository {
    /// Creates a new `CommitRepository` with the given connection pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// Returns a reference to the inner pool (useful for transactions).
    pub fn pool(&self) -> &PgPool {
        &self.pool
    }
}

#[async_trait::async_trait]
impl CommitRepositoryTrait for CommitRepository {
    // ── Create ────────────────────────────────────────────────────────────

    /// Creates a new commit with the given delta.
    async fn create(&self, req: &CreateCommitRequest) -> Result<Commit, VersionError> {
        if req.delta.is_empty() {
            return Err(VersionError::EmptyDelta);
        }

        tracing::debug!(
            branch_id = %req.branch_id,
            author_id = %req.author_id,
            "Creating commit"
        );

        // Use a transaction so the commit INSERT and branch head UPDATE are
        // atomic. If either query fails, neither change is persisted.
        let mut tx = self.pool().begin().await?;

        // [FIX] Verify branch exists and get current head with FOR UPDATE lock
        // to prevent concurrent commit races on the same branch.
        let row: Option<Option<Uuid>> =
            sqlx::query_scalar("SELECT head_commit_id FROM branches WHERE id = $1 FOR UPDATE")
                .bind(req.branch_id)
                .fetch_optional(&mut *tx)
                .await?;

        let Some(head_commit_id) = row else {
            tracing::error!(
                branch_id = %req.branch_id,
                "[FIX] Branch not found during commit creation"
            );
            return Err(VersionError::BranchNotFound(req.branch_id.to_string()));
        };

        let parent_id = head_commit_id;

        let delta_json =
            serde_json::to_value(&req.delta).map_err(|e| VersionError::Database(e.to_string()))?;

        let row = sqlx::query(
            r"
            INSERT INTO commits (branch_id, parent_commit_id, message, author_id, author_name, delta)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id, branch_id, parent_commit_id, message, author_id, author_name, delta, created_at
            ",
        )
        .bind(req.branch_id)
        .bind(parent_id)
        .bind(&req.message)
        .bind(&req.author_id)
        .bind(&req.author_name)
        .bind(&delta_json)
        .fetch_one(&mut *tx)
        .await?;

        let commit = row_to_commit(&row)?;

        // Update branch head to point to this new commit
        sqlx::query("UPDATE branches SET head_commit_id = $1 WHERE id = $2")
            .bind(commit.id)
            .bind(req.branch_id)
            .execute(&mut *tx)
            .await?;

        // Commit the transaction — both INSERT and UPDATE are now persisted.
        tx.commit().await?;

        tracing::info!(
            commit_id = %commit.id,
            branch_id = %req.branch_id,
            total_changes = %commit.delta.total_changes(),
            "Commit created"
        );

        Ok(commit)
    }

    // ── Read ──────────────────────────────────────────────────────────────

    /// Retrieves a single commit by its ID, including the full delta.
    async fn get_by_id(&self, id: Uuid) -> Result<Commit, VersionError> {
        tracing::debug!(commit_id = %id, "Fetching commit by ID");

        let row = sqlx::query(
            r"
            SELECT id, branch_id, parent_commit_id, message, author_id, author_name,
                   delta, created_at
            FROM commits
            WHERE id = $1
            ",
        )
        .bind(id)
        .fetch_optional(self.pool())
        .await?
        .ok_or_else(|| VersionError::CommitNotFound(id.to_string()))?;

        let commit = row_to_commit(&row)?;
        tracing::debug!(commit_id = %id, total_changes = %commit.delta.total_changes(), "Commit found");
        Ok(commit)
    }

    /// Lists commits with optional branch filtering, pagination, and sorting.
    #[allow(clippy::cast_possible_wrap, clippy::cast_sign_loss)]
    async fn list(
        &self,
        params: &ListCommitsParams,
    ) -> Result<PaginatedResponse<CommitSummary>, VersionError> {
        tracing::debug!(
            branch_id = ?params.branch_id,
            page = params.page,
            per_page = params.per_page,
            "Listing commits"
        );

        let limit = params.per_page.min(100);
        let offset = params.page * limit;
        let search = params.search.as_deref().filter(|value| !value.is_empty());
        let author = params.author.as_deref().filter(|value| !value.is_empty());
        let branch = params.branch.as_deref().filter(|value| !value.is_empty());
        let count_query = r"
            SELECT COUNT(*)
            FROM commits c
            WHERE ($1::uuid IS NULL OR c.branch_id IN (SELECT id FROM branches WHERE ontology_id = $1))
              AND ($2::uuid IS NULL OR c.branch_id = $2)
              AND ($3::text IS NULL OR c.message ILIKE '%' || $3 || '%' OR c.author_name ILIKE '%' || $3 || '%')
              AND ($4::text IS NULL OR c.author_name ILIKE '%' || $4 || '%')
              AND ($5::text IS NULL OR c.branch_id IN (SELECT id FROM branches WHERE name = $5))
        ";
        let data_query = r"
            SELECT c.id, c.branch_id, c.parent_commit_id, c.message, c.author_id, c.author_name,
                   c.delta, c.created_at
            FROM commits c
            WHERE ($1::uuid IS NULL OR c.branch_id IN (SELECT id FROM branches WHERE ontology_id = $1))
              AND ($2::uuid IS NULL OR c.branch_id = $2)
              AND ($3::text IS NULL OR c.message ILIKE '%' || $3 || '%' OR c.author_name ILIKE '%' || $3 || '%')
              AND ($4::text IS NULL OR c.author_name ILIKE '%' || $4 || '%')
              AND ($5::text IS NULL OR c.branch_id IN (SELECT id FROM branches WHERE name = $5))
            ORDER BY c.created_at DESC
            LIMIT $6 OFFSET $7
        ";
        let total: i64 = sqlx::query_scalar(count_query)
            .bind(params.ontology_id)
            .bind(params.branch_id)
            .bind(search)
            .bind(author)
            .bind(branch)
            .fetch_one(self.pool())
            .await?;
        let rows = sqlx::query(data_query)
            .bind(params.ontology_id)
            .bind(params.branch_id)
            .bind(search)
            .bind(author)
            .bind(branch)
            .bind(limit as i64)
            .bind(offset as i64)
            .fetch_all(self.pool())
            .await?;

        let include_delta = params.include_delta.unwrap_or(false);
        let mut items = Vec::with_capacity(rows.len());
        for row in &rows {
            let commit = row_to_commit(row)?;
            let delta = if include_delta {
                Some(commit.delta.clone())
            } else {
                None
            };
            let mut summary = CommitSummary::from(commit);
            summary.delta = delta;
            items.push(summary);
        }

        tracing::info!(
            total = %total,
            returned = items.len(),
            "Commit list retrieved"
        );

        Ok(PaginatedResponse {
            items,
            total: total as u64,
            page: params.page,
            per_page: limit,
        })
    }

    /// Retrieves the delta for a specific commit (returns the raw delta).
    async fn get_delta(&self, id: Uuid) -> Result<CommitDelta, VersionError> {
        let commit = self.get_by_id(id).await?;
        Ok(commit.delta)
    }

    /// Checks whether `target_commit_id` is an ancestor of `head_commit_id`
    /// by walking the `parent_commit_id` chain using a recursive CTE.
    /// Returns `true` when the target commit is reachable from the head.
    async fn is_ancestor_of(
        &self,
        head_commit_id: Uuid,
        target_commit_id: Uuid,
    ) -> Result<bool, VersionError> {
        if head_commit_id == target_commit_id {
            return Ok(true);
        }
        let exists: Option<bool> = sqlx::query_scalar(
            r"
            WITH RECURSIVE ancestors AS (
                SELECT id, parent_commit_id FROM commits WHERE id = $1
                UNION ALL
                SELECT c.id, c.parent_commit_id
                FROM commits c
                INNER JOIN ancestors a ON c.id = a.parent_commit_id
            )
            SELECT EXISTS(SELECT 1 FROM ancestors WHERE id = $2)
            ",
        )
        .bind(head_commit_id)
        .bind(target_commit_id)
        .fetch_one(self.pool())
        .await?;
        Ok(exists.unwrap_or(false))
    }

    /// Returns the number of commits on a given branch.
    async fn count_by_branch(&self, branch_id: Uuid) -> Result<i64, VersionError> {
        let count: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM commits WHERE branch_id = $1")
            .bind(branch_id)
            .fetch_one(self.pool())
            .await?;
        Ok(count.0)
    }

    /// Lists commits for a project whose delta touches the given entity.
    ///
    /// Matching is tolerant of local IDs vs. full IRIs: the entity matches when
    /// a triple subject/object equals it or ends with `#entity`, `/entity`, or
    /// `:entity`. Commit deltas are bounded to 200 newest matches.
    async fn list_entity_commits(
        &self,
        ontology_id: Uuid,
        entity_id: &str,
        ref_name: Option<&str>,
    ) -> Result<Vec<Commit>, VersionError> {
        let branch_id = resolve_ref_branch(self.pool(), ontology_id, ref_name).await?;
        let rows = sqlx::query(
            r"
            SELECT c.id, c.branch_id, c.parent_commit_id, c.message,
                   c.author_id, c.author_name, c.delta, c.created_at
            FROM commits c
            INNER JOIN branches b ON b.id = c.branch_id
            WHERE b.ontology_id = $1
              AND ($3::uuid IS NULL OR c.branch_id = $3)
              AND (
                EXISTS (
                  SELECT 1 FROM jsonb_array_elements(COALESCE(c.delta->'added_triples', '[]'::jsonb)) t
                  WHERE t->>'s' = $2 OR t->>'o' = $2
                     OR t->>'s' LIKE '%#' || $2 OR t->>'o' LIKE '%#' || $2
                     OR t->>'s' LIKE '%/' || $2 OR t->>'o' LIKE '%/' || $2
                     OR t->>'s' LIKE '%:' || $2 OR t->>'o' LIKE '%:' || $2
                )
                OR EXISTS (
                  SELECT 1 FROM jsonb_array_elements(COALESCE(c.delta->'removed_triples', '[]'::jsonb)) t
                  WHERE t->>'s' = $2 OR t->>'o' = $2
                     OR t->>'s' LIKE '%#' || $2 OR t->>'o' LIKE '%#' || $2
                     OR t->>'s' LIKE '%/' || $2 OR t->>'o' LIKE '%/' || $2
                     OR t->>'s' LIKE '%:' || $2 OR t->>'o' LIKE '%:' || $2
                )
                OR EXISTS (
                  SELECT 1 FROM jsonb_array_elements(COALESCE(c.delta->'modified_triples', '[]'::jsonb)) t
                  WHERE t->>'s' = $2 OR t->>'old_o' = $2 OR t->>'new_o' = $2
                     OR t->>'s' LIKE '%#' || $2 OR t->>'old_o' LIKE '%#' || $2 OR t->>'new_o' LIKE '%#' || $2
                     OR t->>'s' LIKE '%/' || $2 OR t->>'old_o' LIKE '%/' || $2 OR t->>'new_o' LIKE '%/' || $2
                     OR t->>'s' LIKE '%:' || $2 OR t->>'old_o' LIKE '%:' || $2 OR t->>'new_o' LIKE '%:' || $2
                )
              )
            ORDER BY c.created_at DESC, c.id DESC
            LIMIT 200
            ",
        )
        .bind(ontology_id)
        .bind(entity_id)
        .bind(branch_id)
        .fetch_all(self.pool())
        .await?;

        let mut commits = Vec::with_capacity(rows.len());
        for row in &rows {
            commits.push(row_to_commit(row)?);
        }
        Ok(commits)
    }
}

/// Resolves an optional ref name (branch name or UUID) to a branch id scoped
/// to the ontology. Unknown refs fall back to all branches (`None`).
async fn resolve_ref_branch(
    pool: &PgPool,
    ontology_id: Uuid,
    ref_name: Option<&str>,
) -> Result<Option<Uuid>, VersionError> {
    let Some(name) = ref_name.map(str::trim).filter(|value| !value.is_empty()) else {
        return Ok(None);
    };
    let by_name: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM branches WHERE ontology_id = $1 AND name = $2")
            .bind(ontology_id)
            .bind(name)
            .fetch_optional(pool)
            .await?;
    if by_name.is_some() {
        return Ok(by_name);
    }
    let Ok(id) = Uuid::parse_str(name) else {
        return Ok(None);
    };
    let by_branch_id: Option<Uuid> =
        sqlx::query_scalar("SELECT id FROM branches WHERE ontology_id = $1 AND id = $2")
            .bind(ontology_id)
            .bind(id)
            .fetch_optional(pool)
            .await?;
    if by_branch_id.is_some() {
        return Ok(by_branch_id);
    }
    let by_commit: Option<Uuid> = sqlx::query_scalar(
        r"
        SELECT c.branch_id FROM commits c
        INNER JOIN branches b ON b.id = c.branch_id
        WHERE b.ontology_id = $1 AND c.id = $2
        ",
    )
    .bind(ontology_id)
    .bind(id)
    .fetch_optional(pool)
    .await?;
    Ok(by_commit)
}

// ── Helpers ──────────────────────────────────────────────────────────────

/// Converts a `PostgreSQL` row into a `Commit` model.
pub fn row_to_commit(row: &sqlx::postgres::PgRow) -> Result<Commit, VersionError> {
    let id: Uuid = row.try_get("id")?;
    let branch_id: Uuid = row.try_get("branch_id")?;
    let parent_commit_id: Option<Uuid> = row.try_get("parent_commit_id")?;
    let message: String = row.try_get("message")?;
    let author_id: String = row.try_get("author_id")?;
    let author_name: String = row.try_get("author_name")?;
    let delta_json: serde_json::Value = row.try_get("delta")?;
    let created_at: DateTime<Utc> = row.try_get("created_at")?;

    let delta: CommitDelta = serde_json::from_value(delta_json)
        .map_err(|e| VersionError::Database(format!("Delta deserialization error: {e}")))?;

    Ok(Commit {
        id,
        branch_id,
        parent_commit_id,
        message,
        author_id,
        author_name,
        delta,
        created_at,
    })
}

// ── Mock for testing ───────────────────────────────────────────────────

#[cfg(test)]
pub(crate) mod mock {
    use super::*;
    use std::sync::Mutex;

    /// Mock implementation of `CommitRepositoryTrait` for unit tests.
    pub struct MockCommitRepository {
        pub create_result: Mutex<Option<Result<Commit, VersionError>>>,
        pub get_by_id_result: Mutex<Option<Result<Commit, VersionError>>>,
        pub list_result: Mutex<Option<Result<PaginatedResponse<CommitSummary>, VersionError>>>,
        pub get_delta_result: Mutex<Option<Result<CommitDelta, VersionError>>>,
        pub is_ancestor_of_result: Mutex<Option<Result<bool, VersionError>>>,
        pub count_by_branch_result: Mutex<Option<Result<i64, VersionError>>>,
        pub entity_commits_result: Mutex<Option<Result<Vec<Commit>, VersionError>>>,
    }

    impl MockCommitRepository {
        /// Creates a new `MockCommitRepository` with default error results.
        pub fn new() -> Self {
            Self {
                create_result: Mutex::new(None),
                get_by_id_result: Mutex::new(None),
                list_result: Mutex::new(None),
                get_delta_result: Mutex::new(None),
                is_ancestor_of_result: Mutex::new(None),
                count_by_branch_result: Mutex::new(None),
                entity_commits_result: Mutex::new(None),
            }
        }

        fn take_or_error<T>(
            cell: &Mutex<Option<Result<T, VersionError>>>,
        ) -> Result<T, VersionError>
        where
            T: std::fmt::Debug,
        {
            let mut guard = cell.lock().unwrap();
            guard
                .take()
                .unwrap_or_else(|| Err(VersionError::PgNotConfigured))
        }
    }

    impl Default for MockCommitRepository {
        fn default() -> Self {
            Self::new()
        }
    }

    #[async_trait::async_trait]
    impl CommitRepositoryTrait for MockCommitRepository {
        async fn create(&self, _req: &CreateCommitRequest) -> Result<Commit, VersionError> {
            Self::take_or_error(&self.create_result)
        }

        async fn get_by_id(&self, _id: Uuid) -> Result<Commit, VersionError> {
            Self::take_or_error(&self.get_by_id_result)
        }

        async fn list(
            &self,
            _params: &ListCommitsParams,
        ) -> Result<PaginatedResponse<CommitSummary>, VersionError> {
            Self::take_or_error(&self.list_result)
        }

        async fn get_delta(&self, _id: Uuid) -> Result<CommitDelta, VersionError> {
            Self::take_or_error(&self.get_delta_result)
        }

        async fn is_ancestor_of(
            &self,
            _head_commit_id: Uuid,
            _target_commit_id: Uuid,
        ) -> Result<bool, VersionError> {
            Self::take_or_error(&self.is_ancestor_of_result)
        }

        async fn count_by_branch(&self, _branch_id: Uuid) -> Result<i64, VersionError> {
            Self::take_or_error(&self.count_by_branch_result)
        }

        async fn list_entity_commits(
            &self,
            _ontology_id: Uuid,
            _entity_id: &str,
            _ref_name: Option<&str>,
        ) -> Result<Vec<Commit>, VersionError> {
            Self::take_or_error(&self.entity_commits_result)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::TripleRef;

    #[test]
    fn test_list_params_defaults() {
        let params = ListCommitsParams {
            branch_id: None,
            search: None,
            author: None,
            branch: None,
            ontology_id: None,
            page: 0,
            per_page: 20,
            include_delta: None,
        };
        assert_eq!(params.page, 0);
        assert_eq!(params.per_page, 20);
    }

    #[test]
    fn test_list_params_page_roundtrip() {
        let json = r#"{"page": 2, "per_page": 50}"#;
        let params: ListCommitsParams = serde_json::from_str(json).unwrap();
        assert_eq!(params.page, 2);
        assert_eq!(params.per_page, 50);
        assert!(params.branch_id.is_none());
    }

    #[test]
    fn test_list_params_include_delta() {
        let json = r#"{"page": 0, "include_delta": true}"#;
        let params: ListCommitsParams = serde_json::from_str(json).unwrap();
        assert_eq!(params.include_delta, Some(true));
    }

    #[test]
    fn test_list_params_branch_filter() {
        let bid = Uuid::new_v4();
        let json = format!(r#"{{"branch_id": "{}", "page": 0}}"#, bid);
        let params: ListCommitsParams = serde_json::from_str(&json).unwrap();
        assert_eq!(params.branch_id, Some(bid));
    }

    #[test]
    fn test_per_page_clamped_to_max() {
        let params = ListCommitsParams {
            branch_id: None,
            search: None,
            author: None,
            branch: None,
            ontology_id: None,
            page: 0,
            per_page: 200,
            include_delta: None,
        };
        assert_eq!(params.per_page.min(100), 100);
    }

    #[test]
    fn test_commit_delta_serde_roundtrip() {
        let delta = CommitDelta {
            added_triples: vec![TripleRef {
                s: "ClassA".into(),
                p: "rdfs:subClassOf".into(),
                o: "Thing".into(),
            }],
            removed_triples: vec![],
            modified_triples: vec![],
            merge_metadata: None,
        };
        let json = serde_json::to_value(&delta).unwrap();
        let deserialized: CommitDelta = serde_json::from_value(json).unwrap();
        assert_eq!(deserialized.added_triples.len(), 1);
    }

    #[test]
    fn test_create_request_validation_empty_delta() {
        let req = CreateCommitRequest {
            branch_id: Uuid::new_v4(),
            message: "test".to_string(),
            author_id: "user".to_string(),
            author_name: "User".to_string(),
            delta: CommitDelta::default(),
        };
        // The empty-delta check is at the repository level.
        // Verify the model allows empty delta (serialization test).
        let json = serde_json::to_value(&req).unwrap();
        let deserialized: CreateCommitRequest = serde_json::from_value(json).unwrap();
        assert!(deserialized.delta.is_empty());
    }
}
