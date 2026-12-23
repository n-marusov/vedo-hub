//! Integration tests for project-scoped releases and DOI metadata.
//! References: US-io.publish.snapshot, US-social.doi.register-doi,
//! REQ-FR-ui.experience.release-publishing.

use std::sync::Arc;

use axum::{
    body::Body,
    http::{HeaderValue, Method, Request, StatusCode},
    Router,
};
use publisher_service::storage::SnapshotStore;
use publisher_service::{build_app, AppState};
use tower::ServiceExt;

fn build_test_app() -> Router {
    let store = SnapshotStore::new();
    let state = Arc::new(AppState {
        store,
        ontology_service_url: "http://ontology-service:8082".to_string(),
        http_client: reqwest::Client::new(),
    });
    build_app(state)
}

fn req(method: Method, uri: &str, body: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method(method).uri(uri);
    if body.is_some() {
        builder = builder.header("Content-Type", "application/json");
    }
    builder
        .body(match body {
            Some(body) => Body::from(body.to_string()),
            None => Body::empty(),
        })
        .unwrap()
}

async fn body_json(resp: axum::response::Response) -> serde_json::Value {
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

/// Validates: US-io.publish.snapshot
#[tokio::test]
async fn should_publish_and_list_project_release_when_maintainer_requests() {
    // given: a publisher app and a maintainer role header
    let app = build_test_app();
    let mut request = req(
        Method::POST,
        "/api/v1/projects/proj-1/releases",
        Some(
            r#"{"tag_name":"v1.0.0","commit_id":"abc123","visibility":"public","changelog":["initial"]}"#,
        ),
    );
    request
        .headers_mut()
        .insert("X-User-Roles", HeaderValue::from_static("maintainer"));
    request
        .headers_mut()
        .insert("X-User-Id", HeaderValue::from_static("dave"));

    // when: a release is published
    let resp = app.clone().oneshot(request).await.unwrap();

    // then: 201 with release metadata and public URL
    assert_eq!(resp.status(), StatusCode::CREATED);
    let created = body_json(resp).await;
    assert_eq!(created["tag_name"], "v1.0.0");
    assert_eq!(created["visibility"], "public");
    assert!(created["public_url"].as_str().unwrap().contains("v1.0.0"));

    // when: releases are listed
    let list_resp = app
        .clone()
        .oneshot(req(Method::GET, "/api/v1/projects/proj-1/releases", None))
        .await
        .unwrap();

    // then: the published release is returned
    assert_eq!(list_resp.status(), StatusCode::OK);
    let list = body_json(list_resp).await;
    assert_eq!(list["total"], 1);
    assert_eq!(list["releases"][0]["tag_name"], "v1.0.0");
}

/// Validates: US-io.publish.snapshot
#[tokio::test]
async fn should_reject_publish_when_role_is_not_maintainer() {
    // given: a viewer role header
    let app = build_test_app();
    let mut request = req(
        Method::POST,
        "/api/v1/projects/proj-1/releases",
        Some(r#"{"tag_name":"v1.0.0","commit_id":"abc123"}"#),
    );
    request
        .headers_mut()
        .insert("X-User-Roles", HeaderValue::from_static("viewer"));

    // when: publish is attempted
    let resp = app.oneshot(request).await.unwrap();

    // then: 403 is returned
    assert_eq!(resp.status(), StatusCode::FORBIDDEN);
}

/// Validates: US-io.publish.snapshot
#[tokio::test]
async fn should_reject_duplicate_release_tag_when_same_project() {
    // given: an existing release
    let app = build_test_app();
    let body = r#"{"tag_name":"v1.0.0","commit_id":"abc123"}"#;
    let first = app
        .clone()
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/releases",
            Some(body),
        ))
        .await
        .unwrap();
    assert_eq!(first.status(), StatusCode::CREATED);

    // when: the same tag is published again
    let second = app
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/releases",
            Some(body),
        ))
        .await
        .unwrap();

    // then: 409 conflict
    assert_eq!(second.status(), StatusCode::CONFLICT);
}

/// Validates: US-social.doi.register-doi
#[tokio::test]
async fn should_register_doi_and_return_citation_when_release_exists() {
    // given: a published release
    let app = build_test_app();
    let created_resp = app
        .clone()
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/releases",
            Some(r#"{"tag_name":"v1.0.0","commit_id":"abc123","visibility":"public"}"#),
        ))
        .await
        .unwrap();
    let created = body_json(created_resp).await;
    let release_id = created["id"].as_str().unwrap().to_string();

    // when: a DOI is registered
    let doi_resp = app
        .clone()
        .oneshot(req(
            Method::POST,
            &format!("/api/v1/projects/proj-1/releases/{release_id}/doi"),
            None,
        ))
        .await
        .unwrap();

    // then: the release carries a DOI and the citation includes it
    assert_eq!(doi_resp.status(), StatusCode::OK);
    let updated = body_json(doi_resp).await;
    let doi = updated["doi"].as_str().unwrap().to_string();
    assert!(doi.starts_with("10.5555/vedo."));

    let citation_resp = app
        .oneshot(req(
            Method::GET,
            &format!("/api/v1/projects/proj-1/releases/{release_id}/citation"),
            None,
        ))
        .await
        .unwrap();
    assert_eq!(citation_resp.status(), StatusCode::OK);
    let citation = body_json(citation_resp).await;
    assert_eq!(citation["doi"], doi);
    assert!(citation["citation"].as_str().unwrap().contains(&doi));
}

/// Validates: US-social.doi.register-doi
#[tokio::test]
async fn should_return_not_found_when_doi_registered_for_unknown_release() {
    // given: a publisher app with no releases
    let app = build_test_app();

    // when: DOI registration targets an unknown release
    let resp = app
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/releases/missing/doi",
            None,
        ))
        .await
        .unwrap();

    // then: 404 is returned
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);
}

/// Validates: US-io.publish.snapshot
#[tokio::test]
async fn should_return_diff_between_releases() {
    // given: two releases
    let app = build_test_app();
    for (tag, commit) in [("v1.0.0", "abc111"), ("v1.1.0", "abc222")] {
        let resp = app
            .clone()
            .oneshot(req(
                Method::POST,
                "/api/v1/projects/proj-1/releases",
                Some(&format!(r#"{{"tag_name":"{tag}","commit_id":"{commit}"}}"#)),
            ))
            .await
            .unwrap();
        assert_eq!(resp.status(), StatusCode::CREATED);
    }

    // when: the diff for the newer release is requested
    let resp = app
        .oneshot(req(
            Method::GET,
            "/api/v1/projects/proj-1/releases/v1.1.0/diff",
            None,
        ))
        .await
        .unwrap();

    // then: the previous commit and diff entry are returned
    assert_eq!(resp.status(), StatusCode::OK);
    let diff = body_json(resp).await;
    assert_eq!(diff["from_commit"], "abc111");
    assert_eq!(diff["to_commit"], "abc222");
    assert!(!diff["entries"].as_array().unwrap().is_empty());
}

/// Validates: US-social.cicd.deploy-on-push
#[tokio::test]
async fn should_create_deployment_when_release_is_published() {
    // given: a project with a published release
    let app = build_test_app();
    let release_resp = app
        .clone()
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/releases",
            Some(r#"{"tag_name":"v1.0.0","commit_id":"abc123","visibility":"public"}"#),
        ))
        .await
        .unwrap();
    assert_eq!(release_resp.status(), StatusCode::CREATED);

    // when: deployments are listed
    let resp = app
        .oneshot(req(Method::GET, "/api/v1/deployments", None))
        .await
        .unwrap();

    // then: a deployment record references the release commit
    assert_eq!(resp.status(), StatusCode::OK);
    let payload = body_json(resp).await;
    assert_eq!(payload["total"], 1);
    let deployment = &payload["deployments"][0];
    assert_eq!(deployment["status"], "active");
    assert_eq!(deployment["commit_id"], "abc123");
    assert_eq!(deployment["version"], "v1.0.0");
}

/// Validates: US-social.cicd.deploy-on-push
#[tokio::test]
async fn should_fail_deployment_and_keep_previous_version_when_commit_missing() {
    // given: an existing active deployment
    let app = build_test_app();
    let ok = app
        .clone()
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/deployments",
            Some(r#"{"branch":"main","commit_id":"abc111","tag_name":"v1.0.0"}"#),
        ))
        .await
        .unwrap();
    assert_eq!(ok.status(), StatusCode::CREATED);

    // when: a deployment without a commit is triggered
    let failed = app
        .clone()
        .oneshot(req(
            Method::POST,
            "/api/v1/projects/proj-1/deployments",
            Some(r#"{"branch":"main"}"#),
        ))
        .await
        .unwrap();

    // then: it is failed with a reason and the previous version stays available
    assert_eq!(failed.status(), StatusCode::UNPROCESSABLE_ENTITY);
    let body = body_json(failed).await;
    assert_eq!(body["status"], "failed");
    assert!(body["failure_reason"]
        .as_str()
        .unwrap()
        .contains("commit_id"));
    assert_eq!(body["previous_version"], "v1.0.0");
    assert_eq!(body["previous_available"], true);

    // when: stopped filter is applied
    let list = app
        .oneshot(req(
            Method::GET,
            "/api/v1/projects/proj-1/deployments?include_stopped=true",
            None,
        ))
        .await
        .unwrap();
    let list_body = body_json(list).await;
    assert_eq!(list_body["total"], 2);
}
