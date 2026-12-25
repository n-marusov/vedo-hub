//! Internal materialization endpoint.
//!
//! Receives a materialized triple state from versioning-service
//! (`SyncClient::push_state`) on merge/checkout and replaces the ontology's
//! Neo4j state with it. This is the ONLY path that applies committed deltas
//! to Neo4j (ADR-DES.API.write-path-invariant).

use std::collections::BTreeMap;
use std::sync::Arc;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use tracing::{debug, info, warn};

use crate::mutations::{
    TripleRef, OWL_ANNOTATION_PROPERTY, OWL_CLASS, OWL_DATATYPE_PROPERTY, OWL_OBJECT_PROPERTY,
    RDFS_COMMENT, RDFS_DOMAIN, RDFS_LABEL, RDFS_RANGE, RDFS_SUBCLASS_OF, RDF_TYPE,
    VEDO_ANNOTATION_PREFIX, VEDO_CHARACTERISTICS, VEDO_LITERAL_PREFIX, VEDO_LITERAL_TYPE_PREFIX,
    VEDO_REF_PREFIX, VEDO_XSD_TYPE,
};
use crate::AppState;

/// Body sent by versioning-service `SyncClient::push_state`.
#[derive(Debug, Deserialize)]
pub struct MaterializeStateRequest {
    #[serde(default)]
    pub ontology_id: String,
    #[serde(default)]
    pub triples: Vec<TripleRef>,
}

async fn execute(pool: &crate::neo4j::Neo4jPool, query: neo4rs::Query) -> Result<(), String> {
    let mut stream = pool
        .graph()
        .execute(query)
        .await
        .map_err(|e| e.to_string())?;
    while let Ok(Some(_)) = stream.next().await {}
    Ok(())
}

/// POST `/api/v1/internal/ontologies/:ontology_id/state`
pub async fn materialize_state_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Json(req): Json<MaterializeStateRequest>,
) -> impl IntoResponse {
    let Some(pool) = &state.neo4j else {
        return (
            StatusCode::SERVICE_UNAVAILABLE,
            Json(serde_json::json!({"error": "NEO4J_NOT_CONFIGURED"})),
        );
    };

    debug!(
        ontology_id,
        triple_count = req.triples.len(),
        "Materializing committed state into Neo4j"
    );

    if let Err(error) = apply_state(pool, &ontology_id, &req.triples).await {
        warn!(ontology_id, error = %error, "State materialization failed");
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": "MATERIALIZATION_FAILED", "detail": error})),
        );
    }

    info!(
        ontology_id,
        triple_count = req.triples.len(),
        "Committed state materialized into Neo4j"
    );
    (
        StatusCode::OK,
        Json(serde_json::json!({
            "status": "ok",
            "ontology_id": ontology_id,
            "triple_count": req.triples.len(),
        })),
    )
}

async fn apply_state(
    pool: &crate::neo4j::Neo4jPool,
    ontology_id: &str,
    triples: &[TripleRef],
) -> Result<(), String> {
    // Replace the ontology's materialized graph.
    execute(
        pool,
        neo4rs::query("MATCH (n) WHERE n.ontology_id = $ontology_id DETACH DELETE n")
            .param("ontology_id", ontology_id.to_string()),
    )
    .await?;

    let mut by_subject: BTreeMap<&str, Vec<&TripleRef>> = BTreeMap::new();
    for triple in triples {
        by_subject
            .entry(triple.s.as_str())
            .or_default()
            .push(triple);
    }

    // Pass 1: create entity nodes.
    for (subject, group) in &by_subject {
        let types: Vec<&str> = group
            .iter()
            .filter(|t| t.p == RDF_TYPE)
            .map(|t| t.o.as_str())
            .collect();
        let label = group
            .iter()
            .find(|t| t.p == RDFS_LABEL)
            .map_or(*subject, |t| t.o.as_str());
        let comment = group
            .iter()
            .find(|t| t.p == RDFS_COMMENT)
            .map_or("", |t| t.o.as_str());
        let entity_annotations: Vec<serde_json::Value> = group
            .iter()
            .filter_map(|t| {
                t.p.strip_prefix(VEDO_ANNOTATION_PREFIX)
                    .map(|iri| serde_json::json!({"property_iri": iri, "value": t.o}))
            })
            .collect();
        let entity_annotations_json =
            serde_json::to_string(&entity_annotations).unwrap_or_default();

        if types.contains(&OWL_CLASS) {
            execute(
                pool,
                neo4rs::query(
                    "CREATE (c:Class {id: $id, label: $label, comment: $comment, ontology_id: $ontology_id, annotations: $annotations})",
                )
                .param("id", *subject)
                .param("label", label)
                .param("comment", comment)
                .param("ontology_id", ontology_id)
                .param("annotations", entity_annotations_json.clone()),
            )
            .await?;
        } else if types.iter().any(|t| {
            matches!(
                *t,
                OWL_OBJECT_PROPERTY | OWL_DATATYPE_PROPERTY | OWL_ANNOTATION_PROPERTY
            )
        }) {
            let property_type = if types.contains(&OWL_DATATYPE_PROPERTY) {
                "datatype"
            } else if types.contains(&OWL_ANNOTATION_PROPERTY) {
                "annotation"
            } else {
                "object"
            };
            let xsd_type = group
                .iter()
                .find(|t| t.p == VEDO_XSD_TYPE)
                .map_or("", |t| t.o.as_str());
            let chars_json = group
                .iter()
                .find(|t| t.p == VEDO_CHARACTERISTICS)
                .map_or("{}", |t| t.o.as_str());
            let chars: serde_json::Value =
                serde_json::from_str(chars_json).unwrap_or_else(|_| serde_json::json!({}));
            let annotations: Vec<serde_json::Value> = group
                .iter()
                .filter_map(|t| {
                    t.p.strip_prefix(VEDO_ANNOTATION_PREFIX)
                        .map(|iri| serde_json::json!({"property_iri": iri, "value": t.o}))
                })
                .collect();
            let annotations_json = serde_json::to_string(&annotations).unwrap_or_default();
            execute(
                pool,
                neo4rs::query(
                    "CREATE (p:Property {id: $id, label: $label, comment: $comment, ontology_id: $ontology_id, \
                     property_type: $property_type, is_datatype: $is_datatype, xsd_type: $xsd_type, \
                     functional: $functional, inverse_functional: $inverse_functional, \
                     transitive: $transitive, symmetric: $symmetric, \
                     min_cardinality: $min_cardinality, max_cardinality: $max_cardinality, \
                     annotations: $annotations})",
                )
                .param("id", *subject)
                .param("label", label)
                .param("comment", comment)
                .param("ontology_id", ontology_id)
                .param("property_type", property_type)
                .param("is_datatype", property_type == "datatype")
                .param("xsd_type", xsd_type)
                .param("functional", chars["functional"].as_bool().unwrap_or(false))
                .param("inverse_functional", chars["inverse_functional"].as_bool().unwrap_or(false))
                .param("transitive", chars["transitive"].as_bool().unwrap_or(false))
                .param("symmetric", chars["symmetric"].as_bool().unwrap_or(false))
                .param("min_cardinality", chars["min_cardinality"].as_i64())
                .param("max_cardinality", chars["max_cardinality"].as_i64())
                .param("annotations", annotations_json),
            )
            .await?;
        } else if let Some(class_id) = types.iter().find(|t| {
            !matches!(
                **t,
                OWL_CLASS | OWL_OBJECT_PROPERTY | OWL_DATATYPE_PROPERTY | OWL_ANNOTATION_PROPERTY
            )
        }) {
            execute(
                pool,
                neo4rs::query(
                    "CREATE (i:Individual {id: $id, label: $label, comment: $comment, ontology_id: $ontology_id, annotations: $annotations})",
                )
                .param("id", *subject)
                .param("label", label)
                .param("comment", comment)
                .param("ontology_id", ontology_id)
                .param("annotations", entity_annotations_json),
            )
            .await?;
            execute(
                pool,
                neo4rs::query(
                    "MATCH (i:Individual {id: $id, ontology_id: $ontology_id}) \
                     MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
                     CREATE (i)-[:INSTANCE_OF]->(c)",
                )
                .param("id", *subject)
                .param("class_id", *class_id)
                .param("ontology_id", ontology_id),
            )
            .await?;
        }
    }

    // Pass 2: create relationships and property values.
    for (subject, group) in &by_subject {
        for triple in group {
            if triple.p == RDFS_SUBCLASS_OF {
                execute(
                    pool,
                    neo4rs::query(
                        "MATCH (c:Class {id: $id, ontology_id: $ontology_id}) \
                         MATCH (p:Class {id: $parent, ontology_id: $ontology_id}) \
                         CREATE (c)-[:CHILD_OF]->(p)",
                    )
                    .param("id", *subject)
                    .param("parent", triple.o.as_str())
                    .param("ontology_id", ontology_id),
                )
                .await?;
            } else if triple.p == RDFS_DOMAIN {
                execute(
                    pool,
                    neo4rs::query(
                        "MATCH (p:Property {id: $id, ontology_id: $ontology_id}) \
                         MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
                         CREATE (p)-[:DOMAIN]->(c)",
                    )
                    .param("id", *subject)
                    .param("class_id", triple.o.as_str())
                    .param("ontology_id", ontology_id),
                )
                .await?;
            } else if triple.p == RDFS_RANGE {
                execute(
                    pool,
                    neo4rs::query(
                        "MATCH (p:Property {id: $id, ontology_id: $ontology_id}) \
                         MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
                         CREATE (p)-[:RANGE]->(c)",
                    )
                    .param("id", *subject)
                    .param("class_id", triple.o.as_str())
                    .param("ontology_id", ontology_id),
                )
                .await?;
            } else if let Some(prop_id) = triple.p.strip_prefix(VEDO_LITERAL_PREFIX) {
                let xsd_type = group
                    .iter()
                    .find(|t| t.p == format!("{VEDO_LITERAL_TYPE_PREFIX}{prop_id}"))
                    .map_or("string", |t| t.o.as_str());
                let value_id = uuid::Uuid::new_v4().to_string();
                execute(
                    pool,
                    neo4rs::query(
                        "MATCH (i:Individual {id: $id, ontology_id: $ontology_id}) \
                         CREATE (i)-[:HAS_VALUE {value_id: $value_id}]-> \
                         (:LiteralValue {id: $value_id, property_id: $prop_id, value: $value, xsd_type: $xsd_type})",
                    )
                    .param("id", *subject)
                    .param("ontology_id", ontology_id)
                    .param("value_id", value_id)
                    .param("prop_id", prop_id)
                    .param("value", triple.o.as_str())
                    .param("xsd_type", xsd_type),
                )
                .await?;
            } else if let Some(prop_id) = triple.p.strip_prefix(VEDO_REF_PREFIX) {
                let edge_id = uuid::Uuid::new_v4().to_string();
                execute(
                    pool,
                    neo4rs::query(
                        "MATCH (i:Individual {id: $id, ontology_id: $ontology_id}) \
                         MATCH (target:Individual {id: $target_id, ontology_id: $ontology_id}) \
                         CREATE (i)-[:HAS_REF {edge_id: $edge_id, property_id: $prop_id}]->(target)",
                    )
                    .param("id", *subject)
                    .param("ontology_id", ontology_id)
                    .param("target_id", triple.o.as_str())
                    .param("edge_id", edge_id)
                    .param("prop_id", prop_id),
                )
                .await?;
            }
        }
    }

    Ok(())
}
