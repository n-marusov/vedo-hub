//! PostgreSQL persistence integration test for publisher-service metadata.
//!
//! Runs only when `PUBLISHER_TEST_DATABASE_URL` points at a disposable
//! PostgreSQL database (for example `vedo_publisher` in the test stack).
//! Without the variable the test returns early so `cargo test` stays hermetic.

use publisher_service::models::{CreateReleaseRequest, SnapshotStatus};
use publisher_service::storage::SnapshotStore;

/// Validates: ADR-DES.INFRA.ontology-publishing
/// Validates: US-io.publish.snapshot
#[tokio::test]
async fn should_reload_snapshot_release_and_deployment_when_store_reconnects() {
    let Ok(database_url) = std::env::var("PUBLISHER_TEST_DATABASE_URL") else {
        return;
    };
    let suffix = uuid::Uuid::new_v4().simple().to_string();
    let project_id = format!("persist-proj-{suffix}");
    let ontology_id = format!("persist-onto-{suffix}");
    let tag_name = format!("v-persist-{suffix}");

    // given: a first store connected to PostgreSQL with metadata written
    let first = SnapshotStore::connect(&database_url)
        .await
        .expect("connect first store");

    let snapshot = first
        .create_snapshot(
            &ontology_id,
            Some("main"),
            Some("commit-1"),
            b"@prefix",
            "turtle",
        )
        .await;
    let release = first
        .create_release(
            &project_id,
            &CreateReleaseRequest {
                tag_name: tag_name.clone(),
                name: Some("Persistence release".to_string()),
                description: Some("restart check".to_string()),
                commit_id: Some("commit-1".to_string()),
                visibility: Some("public".to_string()),
                changelog: vec!["initial".to_string(), "persisted".to_string()],
            },
            "alice",
        )
        .await
        .expect("create release");
    let release_with_doi = first
        .register_doi(&project_id, &tag_name)
        .await
        .expect("register doi");
    assert!(first.retire_snapshot(&snapshot.id).await);

    // when: a fresh store connects to the same database (simulated restart)
    let reopened = SnapshotStore::connect(&database_url)
        .await
        .expect("reconnect store");

    // then: snapshot, release, DOI and deployment metadata are intact
    let loaded_snapshot = reopened
        .get_snapshot(&snapshot.id)
        .await
        .expect("snapshot should survive reconnect");
    assert_eq!(loaded_snapshot.ontology_id, ontology_id);
    assert_eq!(loaded_snapshot.status, SnapshotStatus::Retired);
    assert_eq!(loaded_snapshot.size_bytes, snapshot.size_bytes);

    let loaded_release = reopened
        .get_release(&project_id, &tag_name)
        .await
        .expect("release should survive reconnect");
    assert_eq!(loaded_release.id, release.id);
    assert_eq!(loaded_release.changelog, vec!["initial", "persisted"]);
    assert_eq!(loaded_release.doi, release_with_doi.doi);
    assert!(loaded_release.doi.is_some());

    let deployments = reopened.list_project_deployments(&project_id, true).await;
    assert_eq!(deployments.len(), 1);
    assert_eq!(deployments[0].commit_id, "commit-1");
    assert_eq!(deployments[0].version, tag_name);

    // cleanup: remove rows created by this test so reruns stay isolated
    let pool = sqlx::PgPool::connect(&database_url)
        .await
        .expect("connect cleanup pool");
    sqlx::query("DELETE FROM snapshots WHERE ontology_id = $1")
        .bind(&ontology_id)
        .execute(&pool)
        .await
        .expect("cleanup snapshots");
    sqlx::query("DELETE FROM releases WHERE project_id = $1")
        .bind(&project_id)
        .execute(&pool)
        .await
        .expect("cleanup releases");
    sqlx::query("DELETE FROM deployments WHERE project_id = $1")
        .bind(&project_id)
        .execute(&pool)
        .await
        .expect("cleanup deployments");
    pool.close().await;
}
