//! Ontology fork support for versioning data.
//!
//! Copies the source ontology's branches and commit history into a new
//! ontology id so a forked project owns independent branches and commits, then
//! materializes the copied main branch into Neo4j when the ontology sync client
//! is configured.

use std::collections::HashMap;
use std::sync::Arc;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{PgPool, Postgres, Row, Transaction};
use uuid::Uuid;

use crate::error::VersionError;
use crate::services::state_service::StateService;
use crate::services::sync_client::SyncClient;
use crate::AppState;

#[derive(Debug, Deserialize)]
pub struct ForkOntologyRequest {
    pub target_ontology_id: Uuid,
}

#[derive(Debug, Serialize)]
pub struct ForkOntologyResponse {
    pub source_ontology_id: Uuid,
    pub target_ontology_id: Uuid,
    pub branches_copied: usize,
    pub commits_copied: usize,
    pub main_branch_id: Option<Uuid>,
    pub materialized: bool,
}

struct BranchCopy {
    new_id: Uuid,
    name: String,
    old_head: Option<Uuid>,
}

/// `POST /api/v1/versioning/ontologies/{source_ontology_id}/fork`
pub async fn fork_ontology_handler(
    State(state): State<Arc<AppState>>,
    Path(source_ontology_id): Path<Uuid>,
    Json(req): Json<ForkOntologyRequest>,
) -> Result<(StatusCode, Json<ForkOntologyResponse>), VersionError> {
    if source_ontology_id == req.target_ontology_id {
        return Err(VersionError::InvalidRequest(
            "source and target ontology ids must differ".to_string(),
        ));
    }
    let Some(pg) = state.pg.as_ref() else {
        return Err(VersionError::PgNotConfigured);
    };

    let mut tx = pg.pool().begin().await?;
    let (branch_map, branches) =
        copy_branches(&mut tx, source_ontology_id, req.target_ontology_id).await?;
    if branches.is_empty() {
        tx.commit().await?;
        tracing::warn!(
            source_ontology_id = %source_ontology_id,
            target_ontology_id = %req.target_ontology_id,
            "[FIX] fork source has no branches; no versioning state copied"
        );
        return Ok((
            StatusCode::OK,
            Json(ForkOntologyResponse {
                source_ontology_id,
                target_ontology_id: req.target_ontology_id,
                branches_copied: 0,
                commits_copied: 0,
                main_branch_id: None,
                materialized: false,
            }),
        ));
    }

    let commit_map = copy_commits(&mut tx, source_ontology_id, &branch_map).await?;
    let main_branch_id = update_branch_heads(&mut tx, &branches, &commit_map).await?;
    let main_branch_id = main_branch_id.or_else(|| branches.first().map(|branch| branch.new_id));
    let branch_count = branches.len();
    let commit_count = commit_map.len();
    tx.commit().await?;

    let materialized = materialize_main_branch(pg.pool().clone(), main_branch_id).await;
    tracing::info!(
        source_ontology_id = %source_ontology_id,
        target_ontology_id = %req.target_ontology_id,
        branches = branch_count,
        commits = commit_count,
        materialized,
        "[FIX] Ontology fork versioning data copied"
    );
    Ok((
        StatusCode::CREATED,
        Json(ForkOntologyResponse {
            source_ontology_id,
            target_ontology_id: req.target_ontology_id,
            branches_copied: branch_count,
            commits_copied: commit_count,
            main_branch_id,
            materialized,
        }),
    ))
}

async fn copy_branches(
    tx: &mut Transaction<'_, Postgres>,
    source_ontology_id: Uuid,
    target_ontology_id: Uuid,
) -> Result<(HashMap<Uuid, Uuid>, Vec<BranchCopy>), VersionError> {
    let rows = sqlx::query(
        "SELECT id, name, head_commit_id, is_protected, created_at \
         FROM branches WHERE ontology_id = $1 ORDER BY created_at ASC",
    )
    .bind(source_ontology_id)
    .fetch_all(&mut **tx)
    .await?;

    let mut branch_map = HashMap::with_capacity(rows.len());
    let mut branches = Vec::with_capacity(rows.len());
    for row in &rows {
        let old_id: Uuid = row.try_get("id")?;
        let new_id = Uuid::new_v4();
        let name: String = row.try_get("name")?;
        let is_protected: bool = row.try_get("is_protected")?;
        let created_at: DateTime<Utc> = row.try_get("created_at")?;
        let old_head: Option<Uuid> = row.try_get("head_commit_id")?;
        sqlx::query(
            "INSERT INTO branches (id, name, ontology_id, head_commit_id, created_at, is_protected) \
             VALUES ($1, $2, $3, NULL, $4, $5)",
        )
        .bind(new_id)
        .bind(&name)
        .bind(target_ontology_id)
        .bind(created_at)
        .bind(is_protected)
        .execute(&mut **tx)
        .await?;
        branch_map.insert(old_id, new_id);
        branches.push(BranchCopy {
            new_id,
            name,
            old_head,
        });
    }
    Ok((branch_map, branches))
}

async fn copy_commits(
    tx: &mut Transaction<'_, Postgres>,
    source_ontology_id: Uuid,
    branch_map: &HashMap<Uuid, Uuid>,
) -> Result<HashMap<Uuid, Uuid>, VersionError> {
    let mut pending = sqlx::query(
        "SELECT c.id, c.branch_id, c.parent_commit_id, c.message, c.author_id, \
                c.author_name, c.delta, c.created_at \
         FROM commits c INNER JOIN branches b ON b.id = c.branch_id \
         WHERE b.ontology_id = $1 ORDER BY c.created_at ASC",
    )
    .bind(source_ontology_id)
    .fetch_all(&mut **tx)
    .await?;

    let mut commit_map = HashMap::with_capacity(pending.len());
    while !pending.is_empty() {
        let mut progressed = false;
        let mut next = Vec::new();
        for row in pending {
            let old_id: Uuid = row.try_get("id")?;
            let old_branch_id: Uuid = row.try_get("branch_id")?;
            let old_parent: Option<Uuid> = row.try_get("parent_commit_id")?;
            if let Some(parent) = old_parent {
                if !commit_map.contains_key(&parent) {
                    next.push(row);
                    continue;
                }
            }
            let new_branch_id = branch_map.get(&old_branch_id).copied().ok_or_else(|| {
                VersionError::Database("fork branch map missing commit branch".to_string())
            })?;
            let new_id = Uuid::new_v4();
            let new_parent = old_parent.and_then(|parent| commit_map.get(&parent).copied());
            let message: String = row.try_get("message")?;
            let author_id: String = row.try_get("author_id")?;
            let author_name: String = row.try_get("author_name")?;
            let delta: serde_json::Value = row.try_get("delta")?;
            let created_at: DateTime<Utc> = row.try_get("created_at")?;
            sqlx::query(
                "INSERT INTO commits (id, branch_id, parent_commit_id, message, author_id, author_name, delta, created_at) \
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
            )
            .bind(new_id)
            .bind(new_branch_id)
            .bind(new_parent)
            .bind(&message)
            .bind(&author_id)
            .bind(&author_name)
            .bind(delta)
            .bind(created_at)
            .execute(&mut **tx)
            .await?;
            commit_map.insert(old_id, new_id);
            progressed = true;
        }
        if !progressed {
            return Err(VersionError::InvalidRequest(
                "source commit history contains a cycle or missing parent".to_string(),
            ));
        }
        pending = next;
    }
    Ok(commit_map)
}

async fn update_branch_heads(
    tx: &mut Transaction<'_, Postgres>,
    branches: &[BranchCopy],
    commit_map: &HashMap<Uuid, Uuid>,
) -> Result<Option<Uuid>, VersionError> {
    let mut main_branch_id = None;
    for branch in branches {
        if let Some(old_head) = branch.old_head {
            if let Some(new_head) = commit_map.get(&old_head).copied() {
                sqlx::query("UPDATE branches SET head_commit_id = $1 WHERE id = $2")
                    .bind(new_head)
                    .bind(branch.new_id)
                    .execute(&mut **tx)
                    .await?;
            }
        }
        if main_branch_id.is_none() && branch.name == "main" {
            main_branch_id = Some(branch.new_id);
        }
    }
    Ok(main_branch_id)
}

async fn materialize_main_branch(pool: PgPool, main_branch_id: Option<Uuid>) -> bool {
    let Some(branch_id) = main_branch_id else {
        return false;
    };
    let sync_client = SyncClient::new(std::env::var("ONTOLOGY_SERVICE_URL").ok());
    let state_service = StateService::new(pool, Some(sync_client));
    match state_service.checkout(branch_id, None).await {
        Ok(result) => {
            tracing::info!(
                branch_id = %branch_id,
                triple_count = result.triple_count,
                "[FIX] Forked ontology state materialized"
            );
            true
        }
        Err(error) => {
            tracing::warn!(
                branch_id = %branch_id,
                error = %error,
                "[FIX] Forked ontology state materialization failed"
            );
            false
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn fork_without_database_returns_pg_not_configured() {
        let state = Arc::new(AppState {
            pg: None,
            branch_repo: None,
            commit_repo: None,
        });
        let result = fork_ontology_handler(
            State(state),
            Path(Uuid::new_v4()),
            Json(ForkOntologyRequest {
                target_ontology_id: Uuid::new_v4(),
            }),
        )
        .await;
        assert!(matches!(result, Err(VersionError::PgNotConfigured)));
    }
}
