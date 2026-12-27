//! `PostgreSQL` persistence for publisher-service metadata.
//!
//! Keeps snapshot, release and deployment metadata in the `vedo_publisher`
//! database and loads it into `SnapshotStore`'s in-memory maps on startup.
//! Snapshot payload object storage remains M11/KI-001.

use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

use sqlx::postgres::PgPoolOptions;
use sqlx::{PgPool, Row};
use tokio::sync::RwLock;
use tracing::{debug, error, info};

use crate::models::{Deployment, Release, Snapshot, SnapshotStatus};
use crate::storage::SnapshotStore;

/// Publisher metadata schema (snapshots, releases, deployments).
const PUBLISHER_MIGRATION: &str = include_str!("../migrations/001_publisher_store.sql");

impl SnapshotStore {
    /// Connects to `PostgreSQL`, applies the publisher schema migration and
    /// loads persisted snapshots, releases and deployments into memory.
    pub async fn connect(database_url: &str) -> Result<Self, sqlx::Error> {
        let target = database_target(database_url);
        let pool = match PgPoolOptions::new()
            .max_connections(5)
            .connect(database_url)
            .await
        {
            Ok(pool) => pool,
            Err(err) => {
                error!(target = %target, error = %err, "Publisher PostgreSQL connection failed");
                return Err(err);
            }
        };
        info!(target = %target, "Publisher PostgreSQL connected");

        if let Err(err) = sqlx::raw_sql(PUBLISHER_MIGRATION).execute(&pool).await {
            error!(
                target = %target,
                migration = "001_publisher_store.sql",
                error = %err,
                "Publisher schema migration failed"
            );
            return Err(err);
        }
        info!(
            target = %target,
            migration = "001_publisher_store.sql",
            "Publisher schema migration applied"
        );

        let store = SnapshotStore::with_pool(pool);
        if let Err(err) = store.load_persisted_metadata().await {
            error!(target = %target, error = %err, "Publisher persistence load failed");
            return Err(err);
        }
        Ok(store)
    }

    /// Builds an empty store backed by the given `PostgreSQL` pool.
    fn with_pool(pool: PgPool) -> Self {
        SnapshotStore {
            snapshots: Arc::new(RwLock::new(HashMap::new())),
            releases: Arc::new(RwLock::new(HashMap::new())),
            deployments: Arc::new(RwLock::new(HashMap::new())),
            total_bytes: Arc::new(AtomicI64::new(0)),
            pool: Some(pool),
        }
    }

    /// Loads all persisted publisher metadata into the in-memory maps.
    async fn load_persisted_metadata(&self) -> Result<(), sqlx::Error> {
        let Some(pool) = &self.pool else {
            return Ok(());
        };

        let snapshot_rows = sqlx::query(
            "SELECT id, ontology_id, branch_id, commit_id, status, created_at, \
             size_bytes, storage_path, format FROM snapshots",
        )
        .fetch_all(pool)
        .await?;
        let mut snapshots = HashMap::with_capacity(snapshot_rows.len());
        let mut total_bytes: i64 = 0;
        for row in snapshot_rows {
            let status: String = row.try_get("status")?;
            let snapshot = Snapshot {
                id: row.try_get("id")?,
                ontology_id: row.try_get("ontology_id")?,
                branch_id: row.try_get("branch_id")?,
                commit_id: row.try_get("commit_id")?,
                status: snapshot_status_from_db(&status),
                created_at: row.try_get("created_at")?,
                size_bytes: row.try_get("size_bytes")?,
                storage_path: row.try_get("storage_path")?,
                format: row.try_get("format")?,
            };
            total_bytes = total_bytes.saturating_add(snapshot.size_bytes);
            snapshots.insert(snapshot.id.clone(), snapshot);
        }

        let release_rows = sqlx::query(
            "SELECT id, project_id, tag_name, name, description, commit_id, visibility, \
             doi, published_by, created_at, changelog, previous_tag, public_url FROM releases",
        )
        .fetch_all(pool)
        .await?;
        let mut releases = HashMap::with_capacity(release_rows.len());
        for row in release_rows {
            let changelog_value: serde_json::Value = row.try_get("changelog")?;
            let changelog: Vec<String> =
                serde_json::from_value(changelog_value).unwrap_or_default();
            let release = Release {
                id: row.try_get("id")?,
                project_id: row.try_get("project_id")?,
                tag_name: row.try_get("tag_name")?,
                name: row.try_get("name")?,
                description: row.try_get("description")?,
                commit_id: row.try_get("commit_id")?,
                visibility: row.try_get("visibility")?,
                doi: row.try_get("doi")?,
                published_by: row.try_get("published_by")?,
                created_at: row.try_get("created_at")?,
                changelog,
                previous_tag: row.try_get("previous_tag")?,
                public_url: row.try_get("public_url")?,
            };
            releases.insert(release.id.clone(), release);
        }

        let deployment_rows = sqlx::query(
            "SELECT id, project_id, url, status, version, commit_id, ontology_id, \
             ontology_name, deployed_at, deployed_by, failure_reason, previous_version, \
             previous_available FROM deployments",
        )
        .fetch_all(pool)
        .await?;
        let mut deployments = HashMap::with_capacity(deployment_rows.len());
        for row in deployment_rows {
            let deployment = Deployment {
                id: row.try_get("id")?,
                project_id: row.try_get("project_id")?,
                url: row.try_get("url")?,
                status: row.try_get("status")?,
                version: row.try_get("version")?,
                commit_id: row.try_get("commit_id")?,
                ontology_id: row.try_get("ontology_id")?,
                ontology_name: row.try_get("ontology_name")?,
                deployed_at: row.try_get("deployed_at")?,
                deployed_by: row.try_get("deployed_by")?,
                failure_reason: row.try_get("failure_reason")?,
                previous_version: row.try_get("previous_version")?,
                previous_available: row.try_get("previous_available")?,
            };
            deployments.insert(deployment.id.clone(), deployment);
        }

        let snapshot_count = snapshots.len();
        let release_count = releases.len();
        let deployment_count = deployments.len();
        *self.snapshots.write().await = snapshots;
        *self.releases.write().await = releases;
        *self.deployments.write().await = deployments;
        self.total_bytes.store(total_bytes, Ordering::Relaxed);
        info!(
            snapshots = snapshot_count,
            releases = release_count,
            deployments = deployment_count,
            "Publisher persisted metadata loaded"
        );
        Ok(())
    }

    /// Persists a snapshot metadata row (no-op for the in-memory store).
    pub(crate) async fn save_snapshot(&self, snapshot: &Snapshot) {
        let Some(pool) = &self.pool else {
            return;
        };
        let result = sqlx::query(
            "INSERT INTO snapshots \
             (id, ontology_id, branch_id, commit_id, status, created_at, size_bytes, storage_path, format) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) \
             ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status",
        )
        .bind(&snapshot.id)
        .bind(&snapshot.ontology_id)
        .bind(snapshot.branch_id.as_deref())
        .bind(snapshot.commit_id.as_deref())
        .bind(snapshot_status_to_db(&snapshot.status))
        .bind(snapshot.created_at)
        .bind(snapshot.size_bytes)
        .bind(&snapshot.storage_path)
        .bind(&snapshot.format)
        .execute(pool)
        .await;
        match result {
            Ok(_) => debug!(snapshot_id = %snapshot.id, "Snapshot metadata saved"),
            Err(err) => error!(
                snapshot_id = %snapshot.id,
                operation = "save_snapshot",
                error = %err,
                "Publisher persistence save failed"
            ),
        }
    }

    /// Persists a release metadata row (no-op for the in-memory store).
    pub(crate) async fn save_release(&self, release: &Release) {
        let Some(pool) = &self.pool else {
            return;
        };
        let changelog = serde_json::json!(release.changelog);
        let result = sqlx::query(
            "INSERT INTO releases \
             (id, project_id, tag_name, name, description, commit_id, visibility, doi, \
              published_by, created_at, changelog, previous_tag, public_url) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) \
             ON CONFLICT (id) DO UPDATE SET \
              name = EXCLUDED.name, description = EXCLUDED.description, \
              visibility = EXCLUDED.visibility, doi = EXCLUDED.doi, \
              changelog = EXCLUDED.changelog, previous_tag = EXCLUDED.previous_tag, \
              public_url = EXCLUDED.public_url",
        )
        .bind(&release.id)
        .bind(&release.project_id)
        .bind(&release.tag_name)
        .bind(&release.name)
        .bind(&release.description)
        .bind(&release.commit_id)
        .bind(&release.visibility)
        .bind(release.doi.as_deref())
        .bind(&release.published_by)
        .bind(release.created_at)
        .bind(changelog)
        .bind(release.previous_tag.as_deref())
        .bind(release.public_url.as_deref())
        .execute(pool)
        .await;
        match result {
            Ok(_) => debug!(release_id = %release.id, "Release metadata saved"),
            Err(err) => error!(
                release_id = %release.id,
                operation = "save_release",
                error = %err,
                "Publisher persistence save failed"
            ),
        }
    }

    /// Deletes a persisted deployment row (no-op for the in-memory store).
    pub(crate) async fn delete_deployment_row(&self, deployment_id: &str) {
        let Some(pool) = &self.pool else {
            return;
        };
        let result = sqlx::query("DELETE FROM deployments WHERE id = $1")
            .bind(deployment_id)
            .execute(pool)
            .await;
        match result {
            Ok(_) => debug!(deployment_id = %deployment_id, "Deployment row deleted"),
            Err(err) => error!(
                deployment_id = %deployment_id,
                operation = "delete_deployment",
                error = %err,
                "Publisher persistence delete failed"
            ),
        }
    }

    /// Persists a deployment metadata row (no-op for the in-memory store).
    pub(crate) async fn save_deployment(&self, deployment: &Deployment) {
        let Some(pool) = &self.pool else {
            return;
        };
        let result = sqlx::query(
            "INSERT INTO deployments \
             (id, project_id, url, status, version, commit_id, ontology_id, ontology_name, \
              deployed_at, deployed_by, failure_reason, previous_version, previous_available) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) \
             ON CONFLICT (id) DO UPDATE SET \
              status = EXCLUDED.status, failure_reason = EXCLUDED.failure_reason, \
              previous_version = EXCLUDED.previous_version, \
              previous_available = EXCLUDED.previous_available",
        )
        .bind(&deployment.id)
        .bind(&deployment.project_id)
        .bind(&deployment.url)
        .bind(&deployment.status)
        .bind(&deployment.version)
        .bind(&deployment.commit_id)
        .bind(&deployment.ontology_id)
        .bind(&deployment.ontology_name)
        .bind(deployment.deployed_at)
        .bind(&deployment.deployed_by)
        .bind(deployment.failure_reason.as_deref())
        .bind(deployment.previous_version.as_deref())
        .bind(deployment.previous_available)
        .execute(pool)
        .await;
        match result {
            Ok(_) => debug!(deployment_id = %deployment.id, "Deployment metadata saved"),
            Err(err) => error!(
                deployment_id = %deployment.id,
                operation = "save_deployment",
                error = %err,
                "Publisher persistence save failed"
            ),
        }
    }
}

pub(crate) fn snapshot_status_to_db(status: &SnapshotStatus) -> &'static str {
    match status {
        SnapshotStatus::Creating => "creating",
        SnapshotStatus::Published => "published",
        SnapshotStatus::Failed => "failed",
        SnapshotStatus::Retired => "retired",
    }
}

pub(crate) fn snapshot_status_from_db(status: &str) -> SnapshotStatus {
    match status {
        "creating" => SnapshotStatus::Creating,
        "published" => SnapshotStatus::Published,
        "failed" => SnapshotStatus::Failed,
        "retired" => SnapshotStatus::Retired,
        other => {
            error!(status = %other, "Unknown snapshot status in database; treating as failed");
            SnapshotStatus::Failed
        }
    }
}

/// Returns `scheme://host/db` without credentials or query string so
/// connection logs never leak passwords.
pub(crate) fn database_target(database_url: &str) -> String {
    let (scheme, rest) = match database_url.split_once("://") {
        Some((scheme, rest)) => (format!("{scheme}://"), rest),
        None => (String::new(), database_url),
    };
    let without_userinfo = rest.rsplit_once('@').map_or(rest, |(_, tail)| tail);
    let without_query = without_userinfo
        .split_once('?')
        .map_or(without_userinfo, |(head, _)| head);
    format!("{scheme}{without_query}")
}
