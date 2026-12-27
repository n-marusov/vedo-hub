use std::collections::HashMap;
use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::Arc;

use chrono::Utc;
use sqlx::PgPool;
use tokio::sync::RwLock;
use tracing::info;
use uuid::Uuid;

use crate::models::{CreateReleaseRequest, Deployment, Release, Snapshot, SnapshotStatus};

/// `SnapshotStore` manages snapshot, release and deployment metadata.
///
/// When `PUBLISHER_DATABASE_URL` is configured, metadata is persisted in the
/// `vedo_publisher` `PostgreSQL` database and loaded into memory on startup.
/// Without a database URL the store stays in-memory so unit tests run without
/// external dependencies. Snapshot payload object storage remains M11/KI-001.
#[derive(Clone)]
pub struct SnapshotStore {
    /// Snapshot metadata cache (keyed by snapshot ID).
    pub(crate) snapshots: Arc<RwLock<HashMap<String, Snapshot>>>,
    /// Project-scoped releases (keyed by release ID).
    pub(crate) releases: Arc<RwLock<HashMap<String, Release>>>,
    /// Deployments (keyed by deployment ID).
    pub(crate) deployments: Arc<RwLock<HashMap<String, Deployment>>>,
    /// Total bytes stored across all snapshots.
    pub(crate) total_bytes: Arc<AtomicI64>,
    /// `PostgreSQL` pool; `None` means in-memory only.
    pub(crate) pool: Option<PgPool>,
}

impl SnapshotStore {
    /// Creates a new empty in-memory `SnapshotStore`.
    pub fn new() -> Self {
        SnapshotStore {
            snapshots: Arc::new(RwLock::new(HashMap::new())),
            releases: Arc::new(RwLock::new(HashMap::new())),
            deployments: Arc::new(RwLock::new(HashMap::new())),
            total_bytes: Arc::new(AtomicI64::new(0)),
            pool: None,
        }
    }

    /// Creates a snapshot record and stores the payload bytes.
    /// Returns the created Snapshot.
    pub async fn create_snapshot(
        &self,
        ontology_id: &str,
        branch_id: Option<&str>,
        commit_id: Option<&str>,
        payload_bytes: &[u8],
        format: &str,
    ) -> Snapshot {
        let id = format!("snap_{}", Uuid::new_v4());
        let now = Utc::now();
        let size: i64 = payload_bytes.len().try_into().unwrap_or(i64::MAX);

        let storage_path = format!(
            "snapshots/{}/{}_{}.{}",
            ontology_id,
            id,
            now.format("%Y%m%d_%H%M%S"),
            format.replace('/', "-"),
        );

        let snapshot = Snapshot {
            id: id.clone(),
            ontology_id: ontology_id.to_string(),
            branch_id: branch_id.map(ToString::to_string),
            commit_id: commit_id.map(ToString::to_string),
            status: SnapshotStatus::Published,
            created_at: now,
            size_bytes: size,
            storage_path: storage_path.clone(),
            format: format.to_string(),
        };

        info!(
            snapshot_id = %id,
            ontology_id = %ontology_id,
            size_bytes = size,
            storage_path = %storage_path,
            format = %format,
            "Snapshot created"
        );

        self.total_bytes.fetch_add(size, Ordering::Relaxed);
        self.snapshots
            .write()
            .await
            .insert(id.clone(), snapshot.clone());
        self.save_snapshot(&snapshot).await;

        snapshot
    }

    /// Retrieves a snapshot by ID.
    pub async fn get_snapshot(&self, id: &str) -> Option<Snapshot> {
        self.snapshots.read().await.get(id).cloned()
    }

    /// Lists all snapshots for a given ontology, ordered by creation time descending.
    pub async fn list_snapshots(&self, ontology_id: &str) -> Vec<Snapshot> {
        let guard = self.snapshots.read().await;
        let mut snapshots: Vec<Snapshot> = guard
            .values()
            .filter(|s| s.ontology_id == ontology_id)
            .cloned()
            .collect();
        snapshots.sort_by_key(|b| std::cmp::Reverse(b.created_at));
        snapshots
    }

    /// Lists all snapshots across all ontologies.
    pub async fn list_all_snapshots(&self) -> Vec<Snapshot> {
        let mut snapshots: Vec<Snapshot> = self.snapshots.read().await.values().cloned().collect();
        snapshots.sort_by_key(|b| std::cmp::Reverse(b.created_at));
        snapshots
    }

    /// Retires (soft-deletes) a snapshot by marking its status as Retired.
    pub async fn retire_snapshot(&self, id: &str) -> bool {
        let retired = {
            let mut guard = self.snapshots.write().await;
            match guard.get_mut(id) {
                Some(snapshot) if snapshot.status != SnapshotStatus::Retired => {
                    snapshot.status = SnapshotStatus::Retired;
                    Some(snapshot.clone())
                }
                _ => None,
            }
        };
        if let Some(snapshot) = retired {
            self.save_snapshot(&snapshot).await;
            info!(snapshot_id = %id, "Snapshot retired");
            true
        } else {
            false
        }
    }

    /// Returns the total number of snapshots.
    pub async fn count(&self) -> usize {
        self.snapshots.read().await.len()
    }

    /// Returns the total bytes stored.
    pub fn total_storage_bytes(&self) -> i64 {
        self.total_bytes.load(Ordering::Relaxed)
    }

    // ── Project-scoped releases ───────────────────────────────────────────

    /// Creates a release for a project. Returns `Err("DUPLICATE_TAG")` or
    /// `Err("INVALID_RELEASE")` for validation failures.
    pub async fn create_release(
        &self,
        project_id: &str,
        req: &CreateReleaseRequest,
        published_by: &str,
    ) -> Result<Release, String> {
        let tag_name = req.tag_name.trim().to_string();
        if tag_name.is_empty() {
            return Err("INVALID_RELEASE: tag_name is required".to_string());
        }
        let commit_id = req.commit_id.clone().unwrap_or_default().trim().to_string();
        if commit_id.is_empty() {
            return Err("INVALID_RELEASE: commit_id is required".to_string());
        }
        let visibility = req
            .visibility
            .clone()
            .unwrap_or_else(|| "public".to_string())
            .to_lowercase();
        if visibility != "public" && visibility != "private" {
            return Err("INVALID_RELEASE: visibility must be public or private".to_string());
        }

        let mut guard = self.releases.write().await;
        if guard
            .values()
            .any(|r| r.project_id == project_id && r.tag_name == tag_name)
        {
            return Err("DUPLICATE_TAG: release tag already exists".to_string());
        }
        let mut previous: Vec<&Release> = guard
            .values()
            .filter(|r| r.project_id == project_id)
            .collect();
        previous.sort_by_key(|r| r.created_at);
        let previous_tag = previous.last().map(|r| r.tag_name.clone());

        let id = format!("rel_{}", Uuid::new_v4());
        let now = Utc::now();
        let public_url = if visibility == "public" {
            Some(format!(
                "https://hub.vedo.example.com/ontologies/{project_id}/releases/{tag_name}"
            ))
        } else {
            None
        };
        let release = Release {
            id: id.clone(),
            project_id: project_id.to_string(),
            tag_name: tag_name.clone(),
            name: req.name.clone().unwrap_or_else(|| tag_name.clone()),
            description: req.description.clone().unwrap_or_default(),
            commit_id,
            visibility,
            doi: None,
            published_by: published_by.to_string(),
            created_at: now,
            changelog: req.changelog.clone(),
            previous_tag,
            public_url,
        };
        guard.insert(id, release.clone());
        info!(
            project_id = %project_id,
            release_id = %release.id,
            tag = %release.tag_name,
            visibility = %release.visibility,
            "Project release published"
        );
        drop(guard);
        self.save_release(&release).await;
        // Deploy-on-push: publishing a release on the configured target branch
        // triggers a deployment record.
        let _ = self
            .create_deployment(
                project_id,
                Some("main"),
                Some(release.commit_id.as_str()),
                Some(release.tag_name.as_str()),
                Some(release.name.as_str()),
                published_by,
            )
            .await;
        Ok(release)
    }

    /// Creates a deployment record for a project. A missing commit produces a
    /// failed deployment with an explicit failure reason; the previous active
    /// deployment remains available. Existing deployment for the same
    /// `(project_id, commit_id)` is returned unchanged (dedupe).
    pub async fn create_deployment(
        &self,
        project_id: &str,
        branch: Option<&str>,
        commit_id: Option<&str>,
        tag_name: Option<&str>,
        ontology_name: Option<&str>,
        deployed_by: &str,
    ) -> Deployment {
        let mut guard = self.deployments.write().await;
        let commit_key = commit_id.unwrap_or_default().trim().to_string();
        // Deduplicate release publication + push triggers for the same commit.
        if !commit_key.is_empty() {
            if let Some(existing) = guard
                .values()
                .find(|d| d.project_id == project_id && d.commit_id == commit_key)
            {
                info!(
                    project_id = %project_id,
                    deployment_id = %existing.id,
                    commit = %commit_key,
                    "Deployment already exists for commit — reusing"
                );
                return existing.clone();
            }
        }
        let mut previous: Vec<&Deployment> = guard
            .values()
            .filter(|d| d.project_id == project_id && d.status == "active")
            .collect();
        previous.sort_by_key(|d| d.deployed_at);
        let previous_version = previous.last().map(|d| d.version.clone());
        let previous_available = previous_version.is_some();
        let commit = commit_key;
        let version = tag_name
            .map(str::to_string)
            .filter(|v| !v.is_empty())
            .unwrap_or_else(|| {
                if commit.is_empty() {
                    "unknown".to_string()
                } else {
                    commit.chars().take(7).collect()
                }
            });
        let resolved_ontology_name = ontology_name
            .map(str::trim)
            .filter(|name| !name.is_empty())
            .map_or_else(|| project_id.to_string(), str::to_string);
        let (status, failure_reason) = if commit.is_empty() {
            (
                "failed".to_string(),
                Some(format!(
                    "Deploy-on-push failed: commit_id is required for branch {}",
                    branch.unwrap_or("main")
                )),
            )
        } else {
            ("active".to_string(), None)
        };
        let deployment = Deployment {
            id: format!("dep_{}", Uuid::new_v4()),
            project_id: project_id.to_string(),
            url: format!("https://hub.vedo.example.com/ontologies/{project_id}"),
            status,
            version,
            commit_id: commit,
            ontology_id: project_id.to_string(),
            ontology_name: resolved_ontology_name,
            deployed_at: Utc::now(),
            deployed_by: deployed_by.to_string(),
            failure_reason,
            previous_version,
            previous_available,
        };
        guard.insert(deployment.id.clone(), deployment.clone());
        drop(guard);
        self.save_deployment(&deployment).await;
        info!(
            project_id = %project_id,
            deployment_id = %deployment.id,
            status = %deployment.status,
            commit = %deployment.commit_id,
            "Deployment recorded"
        );
        deployment
    }

    /// Lists deployments across all projects, newest first.
    pub async fn list_deployments(&self, include_stopped: bool) -> Vec<Deployment> {
        let guard = self.deployments.read().await;
        let mut out: Vec<Deployment> = guard
            .values()
            .filter(|d| include_stopped || d.status != "stopped")
            .cloned()
            .collect();
        out.sort_by_key(|b| std::cmp::Reverse(b.deployed_at));
        out
    }

    /// Lists deployments for a project.
    pub async fn list_project_deployments(
        &self,
        project_id: &str,
        include_stopped: bool,
    ) -> Vec<Deployment> {
        let guard = self.deployments.read().await;
        let mut out: Vec<Deployment> = guard
            .values()
            .filter(|d| d.project_id == project_id && (include_stopped || d.status != "stopped"))
            .cloned()
            .collect();
        out.sort_by_key(|b| std::cmp::Reverse(b.deployed_at));
        out
    }

    /// Gets a deployment by ID.
    pub async fn get_deployment(&self, deployment_id: &str) -> Option<Deployment> {
        self.deployments.read().await.get(deployment_id).cloned()
    }

    /// Deletes a deployment by ID and removes its persisted row.
    pub async fn delete_deployment(&self, deployment_id: &str) -> bool {
        let removed = {
            let mut guard = self.deployments.write().await;
            guard.remove(deployment_id).is_some()
        };
        if !removed {
            return false;
        }
        self.delete_deployment_row(deployment_id).await;
        info!(deployment_id = %deployment_id, "[FIX] Deployment deleted");
        true
    }

    /// Lists releases for a project, newest first.
    pub async fn list_releases(&self, project_id: &str) -> Vec<Release> {
        let guard = self.releases.read().await;
        let mut releases: Vec<Release> = guard
            .values()
            .filter(|r| r.project_id == project_id)
            .cloned()
            .collect();
        releases.sort_by_key(|b| std::cmp::Reverse(b.created_at));
        releases
    }

    /// Gets a release by ID or tag name.
    pub async fn get_release(&self, project_id: &str, release_ref: &str) -> Option<Release> {
        let guard = self.releases.read().await;
        guard
            .values()
            .find(|r| {
                r.project_id == project_id && (r.id == release_ref || r.tag_name == release_ref)
            })
            .cloned()
    }

    /// Registers a DOI on an existing published release (idempotent).
    pub async fn register_doi(
        &self,
        project_id: &str,
        release_ref: &str,
    ) -> Result<Release, String> {
        let mut guard = self.releases.write().await;
        let release = guard
            .values_mut()
            .find(|r| {
                r.project_id == project_id && (r.id == release_ref || r.tag_name == release_ref)
            })
            .ok_or_else(|| "NOT_FOUND: release not found".to_string())?;
        let mut doi_registered = false;
        if release.doi.is_none() {
            let suffix = Uuid::new_v4().simple().to_string();
            release.doi = Some(format!("10.5555/vedo.{}", &suffix[..12]));
            doi_registered = true;
        }
        let updated = release.clone();
        drop(guard);
        if doi_registered {
            self.save_release(&updated).await;
            info!(
                project_id = %project_id,
                release_id = %updated.id,
                doi = ?updated.doi,
                "DOI registered for release"
            );
        }
        Ok(updated)
    }
}

impl Default for SnapshotStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::persistence::{database_target, snapshot_status_from_db, snapshot_status_to_db};

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_create_deployment_when_release_is_published() {
        let store = SnapshotStore::new();
        let release = store
            .create_release(
                "proj-1",
                &CreateReleaseRequest {
                    tag_name: "v1.0.0".to_string(),
                    name: Some("First".to_string()),
                    description: None,
                    commit_id: Some("commit-1".to_string()),
                    visibility: Some("public".to_string()),
                    changelog: vec![],
                },
                "alice",
            )
            .await
            .expect("release should publish");

        let deployments = store.list_project_deployments("proj-1", true).await;
        assert_eq!(deployments.len(), 1);
        assert_eq!(deployments[0].commit_id, release.commit_id);
        assert_eq!(deployments[0].version, "v1.0.0");
        assert_eq!(deployments[0].status, "active");
    }

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_deduplicate_deployment_when_push_and_release_share_commit() {
        let store = SnapshotStore::new();
        let _ = store
            .create_release(
                "proj-1",
                &CreateReleaseRequest {
                    tag_name: "v1.0.0".to_string(),
                    name: None,
                    description: None,
                    commit_id: Some("commit-1".to_string()),
                    visibility: Some("public".to_string()),
                    changelog: vec![],
                },
                "alice",
            )
            .await
            .unwrap();
        let pushed = store
            .create_deployment(
                "proj-1",
                Some("main"),
                Some("commit-1"),
                Some("v1.0.0"),
                None,
                "ci",
            )
            .await;
        assert_eq!(pushed.commit_id, "commit-1");
        assert_eq!(
            store.list_project_deployments("proj-1", true).await.len(),
            1
        );
    }

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_keep_previous_version_when_deployment_fails() {
        let store = SnapshotStore::new();
        let first = store
            .create_deployment(
                "proj-1",
                Some("main"),
                Some("commit-1"),
                Some("v1"),
                Some("University Ontology"),
                "ci",
            )
            .await;
        assert_eq!(first.ontology_name, "University Ontology");
        assert_eq!(first.status, "active");

        let failed = store
            .create_deployment("proj-1", Some("main"), Some(""), None, None, "ci")
            .await;
        assert_eq!(failed.status, "failed");
        assert!(failed.failure_reason.is_some());
        assert!(failed.previous_available);
        assert_eq!(failed.previous_version.as_deref(), Some("v1"));
        let active = store.list_project_deployments("proj-1", true).await;
        assert!(active
            .iter()
            .any(|d| d.id == first.id && d.status == "active"));
    }

    /// Validates: ADR-DES.INFRA.ontology-publishing
    #[test]
    fn should_roundtrip_snapshot_status_when_converted_to_database_string() {
        for status in [
            SnapshotStatus::Creating,
            SnapshotStatus::Published,
            SnapshotStatus::Failed,
            SnapshotStatus::Retired,
        ] {
            let encoded = snapshot_status_to_db(&status);
            assert_eq!(snapshot_status_from_db(encoded), status);
        }
    }

    /// Validates: ADR-DES.INFRA.ontology-publishing
    #[test]
    fn should_redact_credentials_when_formatting_database_target() {
        assert_eq!(
            database_target("postgres://vedo:secret@postgres:5432/vedo_publisher?sslmode=disable"),
            "postgres://postgres:5432/vedo_publisher"
        );
        assert_eq!(
            database_target("postgres://vedo:p@ss@postgres:5432/vedo_publisher"),
            "postgres://postgres:5432/vedo_publisher"
        );
    }

    /// Validates: US-social.cicd.deploy-on-push
    #[tokio::test]
    async fn should_filter_stopped_deployments_when_not_requested() {
        let store = SnapshotStore::new();
        let stopped = store
            .create_deployment("proj-1", Some("main"), Some("commit-1"), None, None, "ci")
            .await;
        store
            .deployments
            .write()
            .await
            .get_mut(&stopped.id)
            .unwrap()
            .status = "stopped".to_string();

        assert!(store
            .list_project_deployments("proj-1", false)
            .await
            .is_empty());
        assert_eq!(
            store.list_project_deployments("proj-1", true).await.len(),
            1
        );
    }
}
