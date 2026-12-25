//! Create-only annotation endpoint for ontology entities.
//!
//! Validates: REQ-FR-agent.assist.propose-changes
//! Validates: ADR-DES.API.write-path-invariant
//! Validates: ADR-DES.SECURITY.agent-autonomy-boundary
//!
//! An annotation is a single triple `target_id → vedo:annotation:{property_iri} → value`
//! recorded as a versioning commit. Neo4j is materialized only on merge/checkout.
//! Target existence accepts entities created earlier on the same branch as well
//! as entities already materialized in the main state.

use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;
use tracing::{debug, error, info, warn};

use crate::mutations::{self, MutationParams, VEDO_ANNOTATION_PREFIX};
use crate::neo4j::Neo4jPool;
use crate::AppState;

/// Request body for creating an annotation.
#[derive(Debug, Deserialize)]
pub struct AnnotationRequest {
    pub target_id: String,
    pub property_iri: String,
    pub value: String,
}

/// Response returned after the annotation commit is recorded.
#[derive(Debug, Serialize)]
pub struct AnnotationResponse {
    pub target_id: String,
    pub property_iri: String,
    pub value: String,
    pub commit_id: String,
}

/// Errors that can occur while creating an annotation.
#[derive(Debug, Error)]
pub enum AnnotationError {
    #[error("Invalid annotation request: {0}")]
    InvalidRequest(String),

    #[error("Annotation target not found: {0}")]
    TargetNotFound(String),

    #[error("Neo4j database is not configured")]
    Neo4jNotConfigured,

    #[error("Versioning service unavailable; mutation was not applied: {0}")]
    VersioningUnavailable(String),

    #[error("Database error: {0}")]
    Database(String),
}

impl IntoResponse for AnnotationError {
    fn into_response(self) -> axum::response::Response {
        let (status, code) = match &self {
            AnnotationError::InvalidRequest(_) => {
                (StatusCode::BAD_REQUEST, "ONT-ANNOTATION-INVALID-REQUEST")
            }
            AnnotationError::TargetNotFound(_) => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "ONT-ANNOTATION-TARGET-NOT-FOUND",
            ),
            AnnotationError::Neo4jNotConfigured => {
                (StatusCode::SERVICE_UNAVAILABLE, "ONT-NEO4J-NOT-CONFIGURED")
            }
            AnnotationError::VersioningUnavailable(_) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ONT-VERSIONING-UNAVAILABLE",
            ),
            AnnotationError::Database(_) => (
                StatusCode::INTERNAL_SERVER_ERROR,
                "ONT-ANNOTATION-DATABASE-ERROR",
            ),
        };
        let body = serde_json::json!({
            "error": code,
            "detail": self.to_string(),
        });
        (status, Json(body)).into_response()
    }
}

/// Validates that all annotation fields are non-empty.
pub fn validate_annotation_request(req: &AnnotationRequest) -> Result<(), AnnotationError> {
    if req.target_id.trim().is_empty() {
        return Err(AnnotationError::InvalidRequest(
            "target_id is required".to_string(),
        ));
    }
    if req.property_iri.trim().is_empty() {
        return Err(AnnotationError::InvalidRequest(
            "property_iri is required".to_string(),
        ));
    }
    if req.value.trim().is_empty() {
        return Err(AnnotationError::InvalidRequest(
            "value is required".to_string(),
        ));
    }
    Ok(())
}

/// Checks whether the target exists in the materialized main state as a
/// Class, Property or Individual.
async fn main_target_exists(
    pool: &Neo4jPool,
    ontology_id: &str,
    target_id: &str,
) -> Result<bool, String> {
    let query = "MATCH (n) \
        WHERE n.ontology_id = $ontology_id AND n.id = $target_id \
        AND (n:Class OR n:Property OR n:Individual) \
        RETURN count(n) AS count";
    let mut stream = pool
        .graph()
        .execute(
            neo4rs::query(query)
                .param("ontology_id", ontology_id.to_string())
                .param("target_id", target_id.to_string()),
        )
        .await
        .map_err(|e| e.to_string())?;
    match stream.next().await.map_err(|e| e.to_string())? {
        Some(row) => Ok(row.get::<i64>("count").unwrap_or_default() > 0),
        None => Ok(false),
    }
}

/// POST `/api/v1/ontologies/{ontology_id}/annotations`
pub async fn create_annotation_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<MutationParams>,
    headers: HeaderMap,
    Json(req): Json<AnnotationRequest>,
) -> Result<axum::response::Response, AnnotationError> {
    let trace_id = headers
        .get("x-trace-id")
        .and_then(|value| value.to_str().ok())
        .unwrap_or("");
    let branch = params.branch_name();
    debug!(
        ontology_id,
        target_id = %req.target_id,
        property_iri = %req.property_iri,
        ref_name = %branch,
        trace_id,
        "annotations.create.started"
    );

    if let Err(error) = validate_annotation_request(&req) {
        warn!(ontology_id, reason = %error, trace_id, "annotations.create.rejected");
        return Err(error);
    }
    let Some(pool) = &state.neo4j else {
        warn!(ontology_id, trace_id, "annotations.create.rejected");
        return Err(AnnotationError::Neo4jNotConfigured);
    };

    let target_id = req.target_id.trim().to_string();
    let property_iri = req.property_iri.trim().to_string();
    let value = req.value.trim().to_string();

    let branch_ids = mutations::load_branch_entity_ids(&state.versioning, &ontology_id, &branch)
        .await
        .map_err(|error| {
            error!(
                ontology_id,
                target_id = %target_id,
                branch = %branch,
                error = %error,
                trace_id,
                "annotations.create.versioning_failed"
            );
            AnnotationError::VersioningUnavailable(error)
        })?;
    let mut exists = branch_ids
        .as_ref()
        .is_some_and(|ids| ids.contains(&target_id));
    if !exists {
        exists = main_target_exists(pool, &ontology_id, &target_id)
            .await
            .map_err(|error| {
                error!(
                    ontology_id,
                    target_id = %target_id,
                    branch = %branch,
                    error = %error,
                    trace_id,
                    "annotations.create.database_failed"
                );
                AnnotationError::Database(error)
            })?;
    }
    if !exists {
        warn!(
            ontology_id,
            target_id = %target_id,
            branch = %branch,
            trace_id,
            "annotations.create.rejected"
        );
        return Err(AnnotationError::TargetNotFound(target_id));
    }

    let delta = mutations::annotation_delta(&target_id, &property_iri, &value);
    debug!(
        ontology_id,
        target_id = %target_id,
        property_iri = %property_iri,
        triple_predicate = %format!("{VEDO_ANNOTATION_PREFIX}{property_iri}"),
        "annotations.create.delta_built"
    );
    let commit_id = mutations::record_commit(
        &state.versioning,
        &ontology_id,
        &params,
        "Annotation created:",
        &target_id,
        &delta,
    )
    .await
    .map_err(|error| {
        error!(
            ontology_id,
            target_id = %target_id,
            branch = %branch,
            error = %error,
            trace_id,
            "annotations.create.versioning_failed"
        );
        AnnotationError::VersioningUnavailable(error)
    })?;

    info!(
        ontology_id,
        target_id = %target_id,
        property_iri = %property_iri,
        branch = %branch,
        commit_id = %commit_id,
        "annotations.create.committed"
    );
    let response = (
        StatusCode::CREATED,
        Json(AnnotationResponse {
            target_id,
            property_iri,
            value,
            commit_id: commit_id.clone(),
        }),
    )
        .into_response();
    Ok(mutations::attach_commit_header(response, &commit_id))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mutations::TripleRef;

    /// Validates: REQ-FR-agent.assist.propose-changes
    #[test]
    fn should_accept_annotation_when_all_fields_present() {
        // given: a complete annotation request
        let req = AnnotationRequest {
            target_id: "Person".to_string(),
            property_iri: "skos:definition".to_string(),
            value: "A human being".to_string(),
        };

        // when: the request is validated
        let result = validate_annotation_request(&req);

        // then: validation passes
        assert!(result.is_ok(), "valid request must pass: {result:?}");
    }

    /// Validates: REQ-FR-agent.assist.propose-changes
    #[test]
    fn should_reject_annotation_when_any_field_is_empty() {
        // given: requests missing each required field in turn
        let cases = [
            AnnotationRequest {
                target_id: " ".to_string(),
                property_iri: "skos:definition".to_string(),
                value: "A human being".to_string(),
            },
            AnnotationRequest {
                target_id: "Person".to_string(),
                property_iri: "".to_string(),
                value: "A human being".to_string(),
            },
            AnnotationRequest {
                target_id: "Person".to_string(),
                property_iri: "skos:definition".to_string(),
                value: "   ".to_string(),
            },
        ];

        // when/then: every incomplete request is rejected as invalid
        for req in cases {
            let result = validate_annotation_request(&req);
            assert!(
                matches!(result, Err(AnnotationError::InvalidRequest(_))),
                "expected InvalidRequest for {req:?}, got {result:?}"
            );
        }
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[test]
    fn should_build_annotation_triple_when_delta_is_constructed() {
        // given/when: an annotation delta is built
        let delta = mutations::annotation_delta("Person", "skos:definition", "A human being");

        // then: the delta contains the target → vedo:annotation:{iri} → value triple
        assert_eq!(
            delta.added_triples,
            vec![TripleRef::new(
                "Person",
                "vedo:annotation:skos:definition",
                "A human being"
            )]
        );
        assert!(delta.removed_triples.is_empty());
        assert!(delta.modified_triples.is_empty());
    }
}
