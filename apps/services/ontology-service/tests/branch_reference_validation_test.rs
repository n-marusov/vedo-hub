//! Branch-aware reference validation integration tests (require Neo4j).
//!
//! Validates: REQ-FR-agent.assist.propose-changes
//! Validates: ADR-DES.API.write-path-invariant
//! Validates: ADR-DES.SECURITY.agent-autonomy-boundary
//! Validates: BR-integrity.agent-autonomy-boundary

mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
    routing::get,
    Router,
};
use ontology_service::clients::auth_client::AuthClient;
use ontology_service::versioning_client::VersioningClient;
use ontology_service::{build_app, AppState};
use std::sync::Arc;
use tower::ServiceExt;

const BRANCH: &str = "branches/agent-x/draft";

fn post_json(uri: &str, body: &str) -> Request<Body> {
    Request::builder()
        .method(Method::POST)
        .uri(uri)
        .header("Content-Type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap()
}

async fn body_text(response: axum::response::Response) -> String {
    String::from_utf8_lossy(
        &axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .to_string()
}

async fn create_on_branch(
    app: &Router,
    ontology_id: &str,
    path: &str,
    body: &str,
) -> (StatusCode, String) {
    let uri = format!("/api/v1/ontologies/{ontology_id}{path}?ref={BRANCH}");
    let response = app.clone().oneshot(post_json(&uri, body)).await.unwrap();
    let status = response.status();
    let text = body_text(response).await;
    (status, text)
}

/// Validates: REQ-FR-agent.assist.propose-changes
#[tokio::test]
async fn should_validate_references_within_the_same_branch_when_scaffolding_is_created() {
    // given: a fresh ontology on a slash branch with no main-state entities
    let (app, pool, versioning) = common::create_test_app_with_versioning().await;
    let oid = uuid::Uuid::new_v4().to_string();
    let classes = format!("/classes");

    // when: a base class is created on the branch
    let (status, body) =
        create_on_branch(&app, &oid, &classes, r#"{"id":"Person","label":"Person"}"#).await;

    // then: the branch is created once and the commit is recorded
    assert_eq!(status, StatusCode::CREATED, "body: {body}");
    assert_eq!(versioning.commits().len(), 1);

    // when: a subclass references the branch-created parent
    let (status, body) = create_on_branch(
        &app,
        &oid,
        &classes,
        r#"{"id":"Employee","label":"Employee","parents":["Person"]}"#,
    )
    .await;
    // then: the branch-aware parent check passes
    assert_eq!(status, StatusCode::CREATED, "body: {body}");

    // when: the same class id is proposed again on the branch
    let (status, body) = create_on_branch(
        &app,
        &oid,
        &classes,
        r#"{"id":"Person","label":"Person Duplicate"}"#,
    )
    .await;
    // then: the branch-created id is treated as an existing duplicate
    assert_eq!(status, StatusCode::CONFLICT, "body: {body}");
    assert!(body.contains("ONT-CLASS-ALREADY-EXISTS"), "body: {body}");

    // when: a class references an unknown parent
    let (status, body) = create_on_branch(
        &app,
        &oid,
        &classes,
        r#"{"id":"Orphan","label":"Orphan","parents":["Ghost"]}"#,
    )
    .await;
    // then: unknown references still fail
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "body: {body}");
    assert!(body.contains("ONT-CLASS-PARENT-NOT-FOUND"), "body: {body}");

    // when: a property uses branch-created classes as domain and range
    let (status, body) = create_on_branch(
        &app,
        &oid,
        "/properties",
        r#"{"id":"manages","label":"manages","property_type":"object","domains":["Employee"],"ranges":["Person"]}"#,
    )
    .await;
    // then: the property is created on the branch
    assert_eq!(status, StatusCode::CREATED, "body: {body}");

    // when: the same property id is proposed again
    let (status, body) = create_on_branch(
        &app,
        &oid,
        "/properties",
        r#"{"id":"manages","label":"manages","property_type":"object","domains":["Employee"],"ranges":["Person"]}"#,
    )
    .await;
    // then: duplicate detection sees the branch-created property
    assert_eq!(status, StatusCode::CONFLICT, "body: {body}");
    assert!(body.contains("ONT-PROPERTY-ALREADY-EXISTS"), "body: {body}");

    // when: an individual instantiates a branch-created class
    let (status, body) = create_on_branch(
        &app,
        &oid,
        "/individuals",
        r#"{"id":"e1","label":"Employee One","class_id":"Employee"}"#,
    )
    .await;
    // then: the individual is created on the branch
    assert_eq!(status, StatusCode::CREATED, "body: {body}");

    // when: the same individual id is proposed again
    let (status, body) = create_on_branch(
        &app,
        &oid,
        "/individuals",
        r#"{"id":"e1","label":"Employee Duplicate","class_id":"Employee"}"#,
    )
    .await;
    // then: duplicate detection sees the branch-created individual
    assert_eq!(status, StatusCode::CONFLICT, "body: {body}");
    assert!(
        body.contains("ONT-INDIVIDUAL-ALREADY-EXISTS"),
        "body: {body}"
    );

    // when: an individual references a missing class
    let (status, body) = create_on_branch(
        &app,
        &oid,
        "/individuals",
        r#"{"id":"e2","label":"Broken","class_id":"MissingClass"}"#,
    )
    .await;
    // then: unknown class references still fail
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "body: {body}");
    assert!(
        body.contains("ONT-INDIVIDUAL-CLASS-NOT-FOUND"),
        "body: {body}"
    );

    // when: the main branch tries to create the same class id
    let uri = format!("/api/v1/ontologies/{oid}/classes");
    let response = app
        .clone()
        .oneshot(post_json(&uri, r#"{"id":"Person","label":"Main Person"}"#))
        .await
        .unwrap();
    // then: main-state behavior is unchanged (branch entities are invisible on main)
    assert_eq!(response.status(), StatusCode::CREATED);

    // when: main references the branch-only class as parent
    let response = app
        .clone()
        .oneshot(post_json(
            &uri,
            r#"{"id":"MainChild","label":"Main Child","parents":["Employee"]}"#,
        ))
        .await
        .unwrap();
    let status = response.status();
    let body = body_text(response).await;
    // then: main does not see branch-created classes
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "body: {body}");
    assert!(body.contains("ONT-CLASS-PARENT-NOT-FOUND"), "body: {body}");

    common::clean_ontology(&pool, &oid).await;
}

/// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
#[tokio::test]
async fn should_fail_closed_when_versioning_lookup_fails_on_non_main_branch() {
    // given: an app whose versioning service fails branch listing
    let pool = common::connect_to_neo4j().await;
    let failing_app = Router::new().route(
        "/api/v1/projects/:pid/repository/branches",
        get(|| async { StatusCode::INTERNAL_SERVER_ERROR }),
    );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        let _ = axum::serve(listener, failing_app).await;
    });
    let state = Arc::new(AppState {
        neo4j: Some(pool.clone()),
        auth_client: AuthClient::new(None),
        versioning: VersioningClient::with_base_url(format!("http://{addr}")),
    });
    let app = build_app(state);
    let oid = uuid::Uuid::new_v4().to_string();

    // when: a class is created on a non-main branch
    let uri = format!("/api/v1/ontologies/{oid}/classes?ref=branches/agent-x/draft");
    let response = app
        .clone()
        .oneshot(post_json(&uri, r#"{"id":"Person","label":"Person"}"#))
        .await
        .unwrap();

    // then: the lookup failure fails closed with 503 and no Neo4j write
    let status = response.status();
    let body = body_text(response).await;
    assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "body: {body}");
    assert!(body.contains("ONT-VERSIONING-UNAVAILABLE"), "body: {body}");
    common::clean_ontology(&pool, &oid).await;
}
