//! Merge request branch-validation integration tests (require PostgreSQL).
//!
//! Validates: ADR-DES.API.rest-gitlab-alignment
//! Validates: ADR-DES.API.write-path-invariant
//! Validates: REQ-FR-agent.assist.propose-changes

mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use serde_json::{json, Value};
use tower::ServiceExt;
use uuid::Uuid;

fn req(method: Method, uri: &str, body: Option<&str>) -> Request<Body> {
    let mut builder = Request::builder().method(method).uri(uri);
    if let Some(body) = body {
        builder = builder.header("Content-Type", "application/json");
        builder.body(Body::from(body.to_string())).unwrap()
    } else {
        builder.body(Body::empty()).unwrap()
    }
}

async fn post_json(app: &axum::Router, uri: &str, body: Value) -> (StatusCode, Value) {
    let resp = app
        .clone()
        .oneshot(req(Method::POST, uri, Some(&body.to_string())))
        .await
        .unwrap();
    let status = resp.status();
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

async fn get_json(app: &axum::Router, uri: &str) -> (StatusCode, Value) {
    let resp = app
        .clone()
        .oneshot(req(Method::GET, uri, None))
        .await
        .unwrap();
    let status = resp.status();
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    let json: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, json)
}

/// Creates a branch through the project-scoped endpoint.
async fn create_project_branch(app: &axum::Router, project_id: &Uuid, name: &str) -> Uuid {
    let uri = format!("/api/v1/projects/{project_id}/repository/branches");
    let (status, body) = post_json(
        app,
        &uri,
        json!({ "name": name, "ontology_id": project_id.to_string() }),
    )
    .await;
    assert!(
        status.is_success(),
        "create branch {name} failed with {status}: {body}"
    );
    Uuid::parse_str(body["id"].as_str().expect("branch id")).expect("branch id uuid")
}

async fn create_mr(
    app: &axum::Router,
    project_id: &Uuid,
    source_branch: &str,
    target_branch: &str,
) -> (StatusCode, Value) {
    let uri = format!("/api/v1/projects/{project_id}/merge_requests");
    post_json(
        app,
        &uri,
        json!({
            "source_branch": source_branch,
            "target_branch": target_branch,
            "title": "Validation test MR",
            "description": "branch validation test",
            "author_id": "test-author",
            "author_name": "Test Author",
        }),
    )
    .await
}

async fn list_mrs(app: &axum::Router, project_id: &Uuid) -> Value {
    let uri = format!("/api/v1/projects/{project_id}/merge_requests");
    let (status, body) = get_json(app, &uri).await;
    assert_eq!(status, StatusCode::OK, "list MRs failed: {body}");
    body
}

#[tokio::test]
async fn should_reject_mr_when_source_branch_missing() {
    // given: a project with only a main branch
    common::require_pg();
    let pool = common::connect_test_pg().await;
    let app = common::build_test_app(pool);
    let project_id = Uuid::new_v4();
    create_project_branch(&app, &project_id, "main").await;

    // when: an MR is opened from a nonexistent source branch
    let (status, body) = create_mr(&app, &project_id, "branches/agent-x/missing", "main").await;

    // then: the request is rejected with VER-BRANCH-NOT-FOUND and no MR is persisted
    assert_eq!(status, StatusCode::NOT_FOUND, "body: {body}");
    assert_eq!(body["error"], "VER-BRANCH-NOT-FOUND");
    let list = list_mrs(&app, &project_id).await;
    assert_eq!(
        list["total"], 0,
        "rejected MR must not be persisted: {list}"
    );
}

#[tokio::test]
async fn should_reject_mr_when_target_branch_missing() {
    // given: a project with a main branch only
    common::require_pg();
    let pool = common::connect_test_pg().await;
    let app = common::build_test_app(pool);
    let project_id = Uuid::new_v4();
    create_project_branch(&app, &project_id, "main").await;

    // when: an MR targets a nonexistent branch
    let (status, body) = create_mr(&app, &project_id, "main", "release/missing").await;

    // then: the request is rejected with VER-BRANCH-NOT-FOUND and no MR is persisted
    assert_eq!(status, StatusCode::NOT_FOUND, "body: {body}");
    assert_eq!(body["error"], "VER-BRANCH-NOT-FOUND");
    let list = list_mrs(&app, &project_id).await;
    assert_eq!(
        list["total"], 0,
        "rejected MR must not be persisted: {list}"
    );
}

#[tokio::test]
async fn should_reject_mr_when_branch_belongs_to_another_project() {
    // given: project A has main, project B owns a foreign branch
    common::require_pg();
    let pool = common::connect_test_pg().await;
    let app = common::build_test_app(pool);
    let project_a = Uuid::new_v4();
    let project_b = Uuid::new_v4();
    create_project_branch(&app, &project_a, "main").await;
    create_project_branch(&app, &project_b, "branches/agent-x/foreign").await;

    // when: project A opens an MR from project B's branch name
    let (source_status, source_body) =
        create_mr(&app, &project_a, "branches/agent-x/foreign", "main").await;
    // and when: project A opens an MR targeting project B's branch name
    let (target_status, target_body) =
        create_mr(&app, &project_a, "main", "branches/agent-x/foreign").await;

    // then: both are rejected because branch lookup is scoped to the path project
    assert_eq!(source_status, StatusCode::NOT_FOUND, "body: {source_body}");
    assert_eq!(source_body["error"], "VER-BRANCH-NOT-FOUND");
    assert_eq!(target_status, StatusCode::NOT_FOUND, "body: {target_body}");
    assert_eq!(target_body["error"], "VER-BRANCH-NOT-FOUND");
    let list = list_mrs(&app, &project_a).await;
    assert_eq!(
        list["total"], 0,
        "rejected MR must not be persisted: {list}"
    );
}

#[tokio::test]
async fn should_create_mr_when_branches_exist_in_project() {
    // given: a project with main and an agent branch
    common::require_pg();
    let pool = common::connect_test_pg().await;
    let app = common::build_test_app(pool);
    let project_id = Uuid::new_v4();
    create_project_branch(&app, &project_id, "main").await;
    create_project_branch(&app, &project_id, "branches/agent-x/draft-one").await;

    // when: an MR is opened from the agent branch into main
    let (status, body) = create_mr(&app, &project_id, "branches/agent-x/draft-one", "main").await;

    // then: the MR is created with project-scoped branch names
    assert_eq!(status, StatusCode::CREATED, "body: {body}");
    assert_eq!(body["source_branch"], "branches/agent-x/draft-one");
    assert_eq!(body["target_branch"], "main");
    assert_eq!(body["state"], "opened");
    assert_eq!(body["project_id"], project_id.to_string());
    assert!(
        body["iid"].as_i64().unwrap_or(0) >= 1,
        "iid missing: {body}"
    );

    let list = list_mrs(&app, &project_id).await;
    assert_eq!(list["total"], 1, "created MR must be listed: {list}");
}

#[tokio::test]
async fn should_reject_mr_when_branch_names_empty() {
    // given: a project with main
    common::require_pg();
    let pool = common::connect_test_pg().await;
    let app = common::build_test_app(pool);
    let project_id = Uuid::new_v4();
    create_project_branch(&app, &project_id, "main").await;

    // when: source or target branch names are empty
    let (source_status, source_body) = create_mr(&app, &project_id, "   ", "main").await;
    let (target_status, target_body) = create_mr(&app, &project_id, "main", "   ").await;

    // then: validation keeps rejecting empty branch names
    assert_eq!(
        source_status,
        StatusCode::BAD_REQUEST,
        "body: {source_body}"
    );
    assert_eq!(source_body["error"], "VER-INVALID-REQUEST");
    assert_eq!(
        target_status,
        StatusCode::BAD_REQUEST,
        "body: {target_body}"
    );
    assert_eq!(target_body["error"], "VER-INVALID-REQUEST");
}
