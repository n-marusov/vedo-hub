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

fn rows_param(rows: Vec<serde_json::Value>) -> neo4rs::BoltType {
    neo4rs::BoltType::try_from(serde_json::Value::Array(rows))
        .expect("materialization rows are valid Bolt values")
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

    let mut class_rows = Vec::new();
    let mut property_rows = Vec::new();
    let mut individual_rows = Vec::new();
    let mut instance_rows = Vec::new();
    let mut subclass_rows = Vec::new();
    let mut domain_rows = Vec::new();
    let mut range_rows = Vec::new();
    let mut literal_rows = Vec::new();
    let mut ref_rows = Vec::new();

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
        let annotations: Vec<serde_json::Value> = group
            .iter()
            .filter_map(|t| {
                t.p.strip_prefix(VEDO_ANNOTATION_PREFIX)
                    .map(|iri| serde_json::json!({"property_iri": iri, "value": t.o}))
            })
            .collect();
        let annotations_json = serde_json::to_string(&annotations).unwrap_or_default();

        if types.contains(&OWL_CLASS) {
            class_rows.push(serde_json::json!({
                "id": subject,
                "label": label,
                "comment": comment,
                "annotations": annotations_json,
            }));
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
            property_rows.push(serde_json::json!({
                "id": subject,
                "label": label,
                "comment": comment,
                "property_type": property_type,
                "is_datatype": property_type == "datatype",
                "xsd_type": xsd_type,
                "functional": chars["functional"].as_bool().unwrap_or(false),
                "inverse_functional": chars["inverse_functional"].as_bool().unwrap_or(false),
                "transitive": chars["transitive"].as_bool().unwrap_or(false),
                "symmetric": chars["symmetric"].as_bool().unwrap_or(false),
                "min_cardinality": chars["min_cardinality"].as_i64(),
                "max_cardinality": chars["max_cardinality"].as_i64(),
                "annotations": annotations_json,
            }));
        } else if let Some(class_id) = types.iter().find(|t| {
            !matches!(
                **t,
                OWL_CLASS | OWL_OBJECT_PROPERTY | OWL_DATATYPE_PROPERTY | OWL_ANNOTATION_PROPERTY
            )
        }) {
            individual_rows.push(serde_json::json!({
                "id": subject,
                "label": label,
                "comment": comment,
                "annotations": annotations_json,
            }));
            instance_rows.push(serde_json::json!({
                "id": subject,
                "class_id": class_id,
            }));
        }

        for triple in group {
            if triple.p == RDFS_SUBCLASS_OF {
                subclass_rows.push(serde_json::json!({
                    "child": subject,
                    "parent": triple.o,
                }));
            } else if triple.p == RDFS_DOMAIN {
                domain_rows.push(serde_json::json!({
                    "prop_id": subject,
                    "class_id": triple.o,
                }));
            } else if triple.p == RDFS_RANGE {
                range_rows.push(serde_json::json!({
                    "prop_id": subject,
                    "class_id": triple.o,
                }));
            } else if let Some(prop_id) = triple.p.strip_prefix(VEDO_LITERAL_PREFIX) {
                let xsd_type = group
                    .iter()
                    .find(|t| t.p == format!("{VEDO_LITERAL_TYPE_PREFIX}{prop_id}"))
                    .map_or("string", |t| t.o.as_str());
                literal_rows.push(serde_json::json!({
                    "id": subject,
                    "value_id": uuid::Uuid::new_v4().to_string(),
                    "prop_id": prop_id,
                    "value": triple.o,
                    "xsd_type": xsd_type,
                }));
            } else if let Some(prop_id) = triple.p.strip_prefix(VEDO_REF_PREFIX) {
                ref_rows.push(serde_json::json!({
                    "id": subject,
                    "edge_id": uuid::Uuid::new_v4().to_string(),
                    "prop_id": prop_id,
                    "target_id": triple.o,
                }));
            }
        }
    }

    let ontology = ontology_id.to_string();

    if !class_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 CREATE (c:Class {id: row.id, label: row.label, comment: row.comment, \
                 ontology_id: $ontology_id, annotations: row.annotations})",
            )
            .param("rows", rows_param(class_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !property_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 CREATE (p:Property {id: row.id, label: row.label, comment: row.comment, \
                 ontology_id: $ontology_id, property_type: row.property_type, \
                 is_datatype: row.is_datatype, xsd_type: row.xsd_type, \
                 functional: row.functional, inverse_functional: row.inverse_functional, \
                 transitive: row.transitive, symmetric: row.symmetric, \
                 min_cardinality: row.min_cardinality, max_cardinality: row.max_cardinality, \
                 annotations: row.annotations})",
            )
            .param("rows", rows_param(property_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !individual_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 CREATE (i:Individual {id: row.id, label: row.label, comment: row.comment, \
                 ontology_id: $ontology_id, annotations: row.annotations})",
            )
            .param("rows", rows_param(individual_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !instance_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (i:Individual {id: row.id, ontology_id: $ontology_id}) \
                 MATCH (c:Class {id: row.class_id, ontology_id: $ontology_id}) \
                 CREATE (i)-[:INSTANCE_OF]->(c)",
            )
            .param("rows", rows_param(instance_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !subclass_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (c:Class {id: row.child, ontology_id: $ontology_id}) \
                 MATCH (p:Class {id: row.parent, ontology_id: $ontology_id}) \
                 CREATE (c)-[:CHILD_OF]->(p)",
            )
            .param("rows", rows_param(subclass_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !domain_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (p:Property {id: row.prop_id, ontology_id: $ontology_id}) \
                 MATCH (c:Class {id: row.class_id, ontology_id: $ontology_id}) \
                 CREATE (p)-[:DOMAIN]->(c)",
            )
            .param("rows", rows_param(domain_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !range_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (p:Property {id: row.prop_id, ontology_id: $ontology_id}) \
                 MATCH (c:Class {id: row.class_id, ontology_id: $ontology_id}) \
                 CREATE (p)-[:RANGE]->(c)",
            )
            .param("rows", rows_param(range_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !literal_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (i:Individual {id: row.id, ontology_id: $ontology_id}) \
                 CREATE (i)-[:HAS_VALUE {value_id: row.value_id}]-> \
                 (:LiteralValue {id: row.value_id, property_id: row.prop_id, \
                 value: row.value, xsd_type: row.xsd_type})",
            )
            .param("rows", rows_param(literal_rows))
            .param("ontology_id", ontology.clone()),
        )
        .await?;
    }

    if !ref_rows.is_empty() {
        execute(
            pool,
            neo4rs::query(
                "UNWIND $rows AS row \
                 MATCH (i:Individual {id: row.id, ontology_id: $ontology_id}) \
                 MATCH (target:Individual {id: row.target_id, ontology_id: $ontology_id}) \
                 CREATE (i)-[:HAS_REF {edge_id: row.edge_id, property_id: row.prop_id}]->(target)",
            )
            .param("rows", rows_param(ref_rows))
            .param("ontology_id", ontology),
        )
        .await?;
    }

    Ok(())
}
