//! Create-only annotation endpoint integration tests (require Neo4j).
//!
//! Validates: REQ-FR-agent.assist.propose-changes
//! Validates: ADR-DES.API.write-path-invariant
//! Validates: ADR-DES.SECURITY.agent-autonomy-boundary

mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use serde_json::Value;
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

fn get_req(uri: &str) -> Request<Body> {
    Request::builder()
        .method(Method::GET)
        .uri(uri)
        .body(Body::empty())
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

/// Validates: REQ-FR-agent.assist.propose-changes
#[tokio::test]
async fn should_record_annotation_commit_and_materialize_on_all_entity_types() {
    // given: a fresh ontology with a class, individual and property on a branch
    let (app, pool, versioning) = common::create_test_app_with_versioning().await;
    let oid = uuid::Uuid::new_v4().to_string();

    for (path, body) in [
        (
            format!("/classes?ref={BRANCH}"),
            r#"{"id":"Person","label":"Person"}"#,
        ),
        (
            format!("/individuals?ref={BRANCH}"),
            r#"{"id":"p1","label":"Alice","class_id":"Person"}"#,
        ),
        (
            format!("/properties?ref={BRANCH}"),
            r#"{"id":"hasName","label":"has name","property_type":"datatype","domains":["Person"],"xsd_type":"string"}"#,
        ),
    ] {
        let response = app
            .clone()
            .oneshot(post_json(&format!("/api/v1/ontologies/{oid}{path}"), body))
            .await
            .unwrap();
        let status = response.status();
        let text = body_text(response).await;
        assert_eq!(status, StatusCode::CREATED, "seed {path} failed: {text}");
    }

    // when: an annotation is created on the class with ref/author params
    let uri = format!(
        "/api/v1/ontologies/{oid}/annotations?ref={BRANCH}&author_id=alice&author_name=Alice"
    );
    let response = app
        .clone()
        .oneshot(post_json(
            &uri,
            r#"{"target_id":"Person","property_iri":"skos:definition","value":"A human being"}"#,
        ))
        .await
        .unwrap();
    let status = response.status();
    let header_commit = response
        .headers()
        .get("x-commit-id")
        .and_then(|value| value.to_str().ok())
        .map(ToString::to_string);
    let body = body_text(response).await;

    // then: the response is 201 with commit_id and x-commit-id, and the commit
    // carries the annotation triple with the caller author
    assert_eq!(status, StatusCode::CREATED, "body: {body}");
    let parsed: Value = serde_json::from_str(&body).expect("annotation response json");
    let commit_id = parsed["commit_id"].as_str().unwrap_or_default().to_string();
    assert!(!commit_id.is_empty(), "commit_id missing: {body}");
    assert_eq!(header_commit.as_deref(), Some(commit_id.as_str()));
    assert_eq!(parsed["target_id"], "Person");
    assert_eq!(parsed["property_iri"], "skos:definition");
    assert_eq!(parsed["value"], "A human being");

    let commits = versioning.commits();
    assert_eq!(commits.len(), 4, "3 seed commits + 1 annotation commit");
    let annotation_commit = commits.last().unwrap();
    assert_eq!(annotation_commit["author_id"], "alice");
    assert_eq!(annotation_commit["author_name"], "Alice");
    assert!(
        annotation_commit["message"]
            .as_str()
            .unwrap_or_default()
            .contains("Annotation created: Person"),
        "message: {}",
        annotation_commit["message"]
    );
    let added = annotation_commit["delta"]["added_triples"]
        .as_array()
        .expect("added_triples array");
    assert!(
        added.iter().any(|triple| {
            triple["s"] == "Person"
                && triple["p"] == "vedo:annotation:skos:definition"
                && triple["o"] == "A human being"
        }),
        "annotation triple missing: {added:?}"
    );

    // when: annotations are requested for the individual and property too
    for (target, iri, value) in [
        ("p1", "skos:altLabel", "Ally"),
        ("hasName", "skos:scopeNote", "Display name"),
    ] {
        let response = app
            .clone()
            .oneshot(post_json(
                &uri,
                &format!(r#"{{"target_id":"{target}","property_iri":"{iri}","value":"{value}"}}"#),
            ))
            .await
            .unwrap();
        let status = response.status();
        let text = body_text(response).await;
        assert_eq!(status, StatusCode::CREATED, "{target}: {text}");
    }

    // then: state materialization keeps annotations on all three node types
    versioning.materialize(&app, &oid).await;

    for (entity_path, iri, value) in [
        ("classes/Person", "skos:definition", "A human being"),
        ("individuals/p1", "skos:altLabel", "Ally"),
        ("properties/hasName", "skos:scopeNote", "Display name"),
    ] {
        let response = app
            .clone()
            .oneshot(get_req(&format!("/api/v1/ontologies/{oid}/{entity_path}")))
            .await
            .unwrap();
        let status = response.status();
        let text = body_text(response).await;
        assert_eq!(status, StatusCode::OK, "{entity_path}: {text}");
        let entity: Value = serde_json::from_str(&text).expect("entity json");
        let annotations = entity["annotations"]
            .as_array()
            .cloned()
            .unwrap_or_default();
        assert!(
            annotations
                .iter()
                .any(|a| a["property_iri"] == iri && a["value"] == value),
            "{entity_path} annotations missing {iri}: {text}"
        );
    }

    common::clean_ontology(&pool, &oid).await;
}

/// Validates: REQ-FR-agent.assist.propose-changes
#[tokio::test]
async fn should_reject_annotation_when_target_missing_or_fields_empty() {
    // given: a fresh ontology with a class on a branch
    let (app, pool, _versioning) = common::create_test_app_with_versioning().await;
    let oid = uuid::Uuid::new_v4().to_string();
    let seed = app
        .clone()
        .oneshot(post_json(
            &format!("/api/v1/ontologies/{oid}/classes?ref={BRANCH}"),
            r#"{"id":"Person","label":"Person"}"#,
        ))
        .await
        .unwrap();
    assert_eq!(seed.status(), StatusCode::CREATED);

    // when: an annotation targets a missing entity
    let uri = format!("/api/v1/ontologies/{oid}/annotations?ref={BRANCH}");
    let response = app
        .clone()
        .oneshot(post_json(
            &uri,
            r#"{"target_id":"Ghost","property_iri":"skos:definition","value":"Missing"}"#,
        ))
        .await
        .unwrap();
    let status = response.status();
    let body = body_text(response).await;
    // then: the request is rejected with 422 ONT-ANNOTATION-TARGET-NOT-FOUND
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "body: {body}");
    assert!(
        body.contains("ONT-ANNOTATION-TARGET-NOT-FOUND"),
        "body: {body}"
    );

    // when: required fields are empty
    let response = app
        .clone()
        .oneshot(post_json(
            &uri,
            r#"{"target_id":"Person","property_iri":"","value":"No IRI"}"#,
        ))
        .await
        .unwrap();
    let status = response.status();
    let body = body_text(response).await;
    // then: the request fails validation with 400
    assert_eq!(status, StatusCode::BAD_REQUEST, "body: {body}");
    assert!(
        body.contains("ONT-ANNOTATION-INVALID-REQUEST"),
        "body: {body}"
    );

    common::clean_ontology(&pool, &oid).await;
}
