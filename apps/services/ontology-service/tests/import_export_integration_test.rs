//! Integration tests for import/export operations.
//! NOTE: violates ADR-DES.API.write-path-invariant; to be migrated in M10 — import/export must become commit-producing operations.
//!
//! Validates: REQ-FUN.DATA.ontology-import-export
//!
//! Requires running Neo4j. Run via `make test-integration-rust` (auto-starts Neo4j via Docker Compose).
//! Set NEO4J_TEST_URI env var to run manually.

mod common;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode},
};
use tower::ServiceExt;

fn get(uri: &str) -> Request<Body> {
    Request::builder()
        .method(Method::GET)
        .uri(uri)
        .body(Body::empty())
        .unwrap()
}

fn post_body(uri: &str, content_type: &str, body: &str) -> Request<Body> {
    Request::builder()
        .method(Method::POST)
        .uri(uri)
        .header("Content-Type", content_type)
        .body(Body::from(body.to_string()))
        .unwrap()
}

#[tokio::test]
async fn test_export_turtle_returns_content() {
    let (app, pool) = common::create_test_app().await;
    let oid = common::test_ontology_id("export_ttl");

    common::execute_query(
        &pool,
        neo4rs::query("CREATE (c:Class {ontology_id:$id,id:'Person',label:'Person',iri:$iri})")
            .param("id", oid.clone())
            .param("iri", format!("http://example.org/{oid}#Person")),
    )
    .await;

    let resp = app
        .clone()
        .oneshot(get(&format!(
            "/api/v1/ontologies/{oid}/export?format=turtle"
        )))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let text = String::from_utf8_lossy(
        &axum::body::to_bytes(resp.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .to_string();
    assert!(!text.is_empty());
    common::clean_ontology(&pool, &oid).await;
}

#[tokio::test]
async fn test_export_rdfxml_returns_content() {
    let (app, pool) = common::create_test_app().await;
    let oid = common::test_ontology_id("export_rdf");

    common::execute_query(
        &pool,
        neo4rs::query("CREATE (c:Class {ontology_id:$id,id:'Test',label:'Test Class'})")
            .param("id", oid.clone()),
    )
    .await;

    let resp = app
        .clone()
        .oneshot(get(&format!(
            "/api/v1/ontologies/{oid}/export?format=rdf-xml"
        )))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let text = String::from_utf8_lossy(
        &axum::body::to_bytes(resp.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .to_string();
    assert!(!text.is_empty());
    common::clean_ontology(&pool, &oid).await;
}

#[tokio::test]
async fn test_import_invalid_format_returns_error() {
    let (app, _pool) = common::create_test_app().await;
    let oid = common::test_ontology_id("import_bad");

    let resp = app
        .clone()
        .oneshot(post_body(
            &format!("/api/v1/ontologies/{oid}/import?format=turtle"),
            "text/turtle",
            "@@@invalid@@@",
        ))
        .await
        .unwrap();
    assert!(resp.status().is_client_error());
}

#[tokio::test]
async fn test_import_creates_commit_and_materializes_after_merge() {
    let (app, pool, versioning) = common::create_test_app_with_versioning().await;
    let oid = common::test_ontology_id("import_commit");
    let turtle = format!(
        "@prefix ex: <http://vedo.dev/ontology/{oid}#> .\n\
         @prefix owl: <http://www.w3.org/2002/07/owl#> .\n\
         @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .\n\
         ex:Person a owl:Class ; rdfs:label \"Person\" .\n"
    );

    let resp = app
        .clone()
        .oneshot(post_body(
            &format!("/api/v1/ontologies/{oid}/import?format=turtle"),
            "text/turtle",
            &turtle,
        ))
        .await
        .unwrap();
    assert_eq!(resp.status(), StatusCode::OK);
    let body = String::from_utf8_lossy(
        &axum::body::to_bytes(resp.into_body(), usize::MAX)
            .await
            .unwrap(),
    )
    .to_string();
    assert!(body.contains("commit_id"));
    assert_eq!(
        versioning.commits().len(),
        1,
        "import must create one commit"
    );

    // Not in Neo4j before merge/checkout.
    let mut before = pool
        .graph()
        .execute(
            neo4rs::query("MATCH (c:Class {ontology_id:$id,id:'Person'}) RETURN count(c) AS cnt")
                .param("id", oid.clone()),
        )
        .await
        .unwrap();
    let before_row = before.next().await.unwrap().unwrap();
    assert_eq!(before_row.get::<i64>("cnt").unwrap(), 0);

    versioning.materialize(&app, &oid).await;

    let mut after = pool
        .graph()
        .execute(
            neo4rs::query("MATCH (c:Class {ontology_id:$id,id:'Person'}) RETURN count(c) AS cnt")
                .param("id", oid.clone()),
        )
        .await
        .unwrap();
    let after_row = after.next().await.unwrap().unwrap();
    assert_eq!(after_row.get::<i64>("cnt").unwrap(), 1);
    common::clean_ontology(&pool, &oid).await;
}
