//! Axum handler for ontology import endpoints.
//!
//! Provides:
//! - `POST /api/v1/ontologies/{ontology_id}/import` — upload Turtle or RDF/XML

#![allow(clippy::unused_self, clippy::if_same_then_else)]

use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::{header, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use tracing::{debug, warn};

use crate::mutations::{self, MutationParams};
use crate::services::import_service::{ImportError, ImportService};
use crate::AppState;

/// Query parameters for the import endpoint.
#[derive(Debug, Deserialize)]
pub struct ImportParams {
    /// Import format: "turtle", "rdf-xml", or "owl-xml".
    /// If omitted, auto-detected from Content-Type header.
    #[serde(default)]
    pub format: Option<String>,
    /// Import strategy: "replace", "merge", or "version".
    /// - replace: delete existing ontology then import
    /// - merge: add new triples, skip existing (default)
    /// - version: import to a new branch
    #[serde(default = "default_strategy")]
    pub strategy: String,
    #[serde(flatten)]
    pub mutation: MutationParams,
}

fn default_strategy() -> String {
    "merge".to_string()
}

/// Handles `POST /api/v1/ontologies/{ontology_id}/import`.
///
/// Accepts Turtle (`text/turtle`) or RDF/XML (`application/rdf+xml`) content
/// in the request body. The format can be specified via the `format` query
/// parameter or auto-detected from the `Content-Type` header.
pub async fn import_ontology_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<ImportParams>,
    headers: axum::http::HeaderMap,
    body: String,
) -> axum::response::Response {
    debug!(ontology_id, body_bytes = body.len(), "Import requested");

    let pool = if let Some(pool) = &state.neo4j {
        pool.clone()
    } else {
        warn!("Import failed: Neo4j not configured");
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            [(header::CONTENT_TYPE, "application/json")],
            Json(serde_json::json!({
                "error": "NEO4J_NOT_CONFIGURED",
                "detail": "Neo4j database is not configured",
            })),
        )
            .into_response();
    };

    // Determine format: query param > Content-Type header
    let format = params
        .format
        .or_else(|| {
            headers
                .get(axum::http::header::CONTENT_TYPE)
                .and_then(|v| v.to_str().ok())
                .map(|ct| {
                    if ct.contains("turtle") {
                        "turtle"
                    } else if ct.contains("rdf+xml") {
                        "rdf-xml"
                    } else if ct.contains("owl+xml") {
                        "owl-xml"
                    } else {
                        // Fall back to turtle by default
                        "turtle"
                    }
                })
                .map(String::from)
        })
        .unwrap_or_else(|| "turtle".to_string());

    let service = ImportService::new(pool);

    debug!(
        ontology_id,
        format = %format,
        strategy = %params.strategy,
        "Import with strategy"
    );

    let format = match format.as_str() {
        "turtle" | "rdf-xml" | "owl-xml" => format,
        other => {
            warn!(format = %other, "Unsupported import format");
            return (
                StatusCode::BAD_REQUEST,
                [(header::CONTENT_TYPE, "application/json")],
                Json(serde_json::json!({
                    "error": "UNSUPPORTED_FORMAT",
                    "detail": format!(
                        "Unsupported import format: {other}. Supported values: turtle, rdf-xml, owl-xml"
                    ),
                })),
            )
                .into_response();
        }
    };
    let result = service
        .build_import_delta(&ontology_id, &body, &format, &params.strategy)
        .await;

    match result {
        Ok((report, delta)) => {
            let commit_id = match mutations::record_commit(
                &state.versioning,
                &ontology_id,
                &params.mutation,
                "Ontology import:",
                &format!("{} entities", report.entities_created),
                &delta,
            )
            .await
            {
                Ok(commit_id) => commit_id,
                Err(error) => {
                    return (
                        StatusCode::SERVICE_UNAVAILABLE,
                        [(header::CONTENT_TYPE, "application/json")],
                        Json(serde_json::json!({
                            "error": "VERSIONING_UNAVAILABLE",
                            "detail": format!("Import was not applied: {error}"),
                        })),
                    )
                        .into_response();
                }
            };
            debug!(
                ontology_id,
                commit_id = %commit_id,
                created = report.entities_created,
                skipped = report.entities_skipped,
                errors = report.errors.len(),
                "Import committed (Neo4j materialization deferred to merge)"
            );
            let has_errors = !report.errors.is_empty();
            let response = (
                StatusCode::OK,
                [(header::CONTENT_TYPE, "application/json")],
                Json(serde_json::json!({
                    "status": if has_errors { "partial" } else { "success" },
                    "commit_id": commit_id,
                    "entities_created": report.entities_created,
                    "entities_updated": report.entities_updated,
                    "entities_skipped": report.entities_skipped,
                    "triple_count": report.triple_count,
                    "warnings": report.warnings,
                    "errors": report.errors,
                })),
            )
                .into_response();
            mutations::attach_commit_header(response, &commit_id)
        }
        Err(e) => {
            let (status, code) = match &e {
                ImportError::ParseError(_) => (StatusCode::BAD_REQUEST, "PARSE_ERROR"),
                ImportError::Database(_) => (StatusCode::INTERNAL_SERVER_ERROR, "DATABASE_ERROR"),
            };

            warn!(ontology_id, error = %e, "Import failed");

            (
                status,
                [(header::CONTENT_TYPE, "application/json")],
                Json(serde_json::json!({
                    "error": code,
                    "detail": e.to_string(),
                })),
            )
                .into_response()
        }
    }
}
