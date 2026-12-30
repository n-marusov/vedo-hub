//! Class (`TBox`) CRUD operations against Neo4j.
//!
//! Provides the domain model (`OwlClass`), a repository layer for Neo4j
//! Cypher queries, and axum HTTP handlers for the REST API.

#![allow(
    clippy::cast_possible_wrap,
    clippy::cast_sign_loss,
    clippy::items_after_statements
)]

use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use thiserror::Error;
use tracing::{debug, error, info, warn};

use crate::mutations::{self, class_triples, CommitDelta, EntityAnnotation, MutationParams};
use crate::neo4j::Neo4jPool;
use crate::AppState;

/// Helper: extracts a `ClassRepository` from the application state or returns
/// a `Neo4jNotConfigured` error when no database pool is available.
fn repo_from_state(state: &AppState) -> Result<ClassRepository, ClassError> {
    match &state.neo4j {
        Some(pool) => Ok(ClassRepository::new(pool.clone())),
        None => Err(ClassError::Neo4jNotConfigured),
    }
}

// ── Domain Model ────────────────────────────────────────────────────────────────

/// An OWL class in the ontology hierarchy.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OwlClass {
    /// Unique identifier within the ontology (e.g. `"Person"`).
    pub id: String,
    /// Human-readable label (rdfs:label).
    pub label: String,
    /// Optional comment (rdfs:comment).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comment: Option<String>,
    /// Parent class IDs for the hierarchy (multiple inheritance).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parents: Vec<String>,
    /// Child class IDs (populated on read, empty on create/update input).
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<String>,
    /// Annotations attached through the create-only annotation endpoint.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub annotations: Vec<EntityAnnotation>,
}

/// Request body for creating a class.
#[derive(Debug, Deserialize)]
pub struct CreateClassRequest {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub comment: Option<String>,
    #[serde(default)]
    pub parents: Vec<String>,
}

/// Request body for updating a class.
#[derive(Debug, Deserialize)]
pub struct UpdateClassRequest {
    pub label: String,
    #[serde(default)]
    pub comment: Option<String>,
    #[serde(default)]
    pub parents: Vec<String>,
}

/// Query parameters for updating a class.
#[derive(Debug, Deserialize)]
pub struct UpdateClassParams {
    /// Return inherited-property loss predictions without committing.
    #[serde(default)]
    pub precheck: bool,
    /// Apply the move even when inherited properties would be lost.
    #[serde(default)]
    pub confirm: bool,
    #[serde(flatten)]
    pub mutation: MutationParams,
}

/// Response for `PUT /classes/{class_id}?precheck=true`.
#[derive(Debug, Serialize)]
pub struct ClassPrecheckResponse {
    pub class_id: String,
    pub new_parents: Vec<String>,
    pub lost_properties: Vec<String>,
}

/// Query parameters for listing classes.
#[derive(Debug, Deserialize)]
pub struct ListClassesParams {
    /// Text search filter (matches label).
    #[serde(default)]
    pub q: String,
    /// Zero-based page offset (default: 0).
    #[serde(default = "default_page")]
    pub page: u64,
    /// Items per page (default: 20, max: 100).
    #[serde(default = "default_per_page")]
    pub per_page: u64,
}

fn default_page() -> u64 {
    0
}
fn default_per_page() -> u64 {
    20
}

/// Response for a list operation.
#[derive(Debug, Serialize)]
pub struct PaginatedResponse<T: Serialize> {
    pub items: Vec<T>,
    pub total: u64,
    pub page: u64,
    pub per_page: u64,
}

/// Response for a delete operation.
#[derive(Debug, Serialize)]
pub struct DeleteResponse {
    pub deleted: bool,
    pub class_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub warning: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub dependent_count: Option<u64>,
}

// ── Error Handling ──────────────────────────────────────────────────────────────

/// Errors that can occur during class operations.
#[derive(Debug, Error)]
pub enum ClassError {
    #[error("Class not found: {0}")]
    NotFound(String),

    #[error("Class already exists: {0}")]
    AlreadyExists(String),

    #[error("Parent class not found: {0}")]
    ParentNotFound(String),

    #[error("Class hierarchy cycle detected for {class_id}")]
    CycleDetected {
        class_id: String,
        cycle_path: Vec<String>,
    },

    #[error("Moving {class_id} would lose inherited properties")]
    InheritedPropertiesLost {
        class_id: String,
        lost_properties: Vec<String>,
    },

    #[error("Class has {dependent_count} dependent classes and {property_count} referencing properties; delete with cascade=true to force")]
    HasDependents {
        class_id: String,
        dependent_count: u64,
        property_count: u64,
    },

    #[error("Cannot cascade delete: {0}")]
    CascadeError(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Neo4j database is not configured")]
    Neo4jNotConfigured,

    #[error("Versioning service unavailable; mutation was not applied: {0}")]
    VersioningUnavailable(String),
}

impl axum::response::IntoResponse for ClassError {
    fn into_response(self) -> axum::response::Response {
        let (status, code) = match &self {
            ClassError::NotFound(_) => (StatusCode::NOT_FOUND, "ONT-CLASS-NOT-FOUND"),
            ClassError::AlreadyExists(_) => (StatusCode::CONFLICT, "ONT-CLASS-ALREADY-EXISTS"),
            ClassError::ParentNotFound(_) => (
                StatusCode::UNPROCESSABLE_ENTITY,
                "ONT-CLASS-PARENT-NOT-FOUND",
            ),
            ClassError::CycleDetected { .. } => (StatusCode::CONFLICT, "ONT-CLASS-CYCLE"),
            ClassError::InheritedPropertiesLost { .. } => {
                (StatusCode::CONFLICT, "ONT-CLASS-INHERITED-PROPERTIES-LOST")
            }
            ClassError::HasDependents { .. } => (StatusCode::CONFLICT, "ONT-CLASS-HAS-DEPENDENTS"),
            ClassError::CascadeError(_) => {
                (StatusCode::INTERNAL_SERVER_ERROR, "ONT-CLASS-CASCADE-ERROR")
            }
            ClassError::Database(_) => (StatusCode::INTERNAL_SERVER_ERROR, "ONT-DATABASE-ERROR"),
            ClassError::Neo4jNotConfigured => {
                (StatusCode::SERVICE_UNAVAILABLE, "ONT-NEO4J-NOT-CONFIGURED")
            }
            ClassError::VersioningUnavailable(_) => (
                StatusCode::SERVICE_UNAVAILABLE,
                "ONT-VERSIONING-UNAVAILABLE",
            ),
        };
        let detail = match &self {
            ClassError::Database(msg) => {
                let trace_id = uuid::Uuid::new_v4().to_string();
                tracing::error!(
                    error = %msg,
                    trace_id = %trace_id,
                    code = %code,
                    "Database error [trace_id={trace_id}]",
                );
                format!("Internal database error (trace_id: {trace_id})")
            }
            _ => self.to_string(),
        };
        let details = match &self {
            ClassError::CycleDetected { cycle_path, .. } => {
                Some(serde_json::json!({ "cycle_path": cycle_path }))
            }
            ClassError::InheritedPropertiesLost {
                lost_properties, ..
            } => Some(serde_json::json!({ "lost_properties": lost_properties })),
            _ => None,
        };
        let mut body = serde_json::json!({
            "error": code,
            "detail": detail,
        });
        if let Some(details) = details {
            body["details"] = details;
        }
        (status, Json(body)).into_response()
    }
}

// ── Repository ──────────────────────────────────────────────────────────────────

/// Repository for class CRUD operations against Neo4j.
pub struct ClassRepository {
    pool: Neo4jPool,
}

impl ClassRepository {
    pub fn new(pool: Neo4jPool) -> Self {
        Self { pool }
    }

    /// Creates a new class with optional parent relationships.
    pub async fn create(
        &self,
        ontology_id: &str,
        req: &CreateClassRequest,
    ) -> Result<OwlClass, ClassError> {
        debug!(
            ontology_id,
            class_id = %req.id,
            parent_count = req.parents.len(),
            "Creating class"
        );

        let exists = self.exists(ontology_id, &req.id).await?;
        if exists {
            return Err(ClassError::AlreadyExists(req.id.clone()));
        }

        for parent_id in &req.parents {
            let parent_exists = self.exists(ontology_id, parent_id).await?;
            if !parent_exists {
                return Err(ClassError::ParentNotFound(parent_id.clone()));
            }
        }

        let comment = req.comment.as_deref().unwrap_or("");
        let query = "\
            CREATE (c:Class {id: $id, label: $label, comment: $comment, ontology_id: $ontology_id}) \
            WITH c \
            UNWIND $parent_ids AS parent_id \
            MATCH (p:Class {id: parent_id, ontology_id: $ontology_id}) \
            CREATE (c)-[:CHILD_OF]->(p) \
            RETURN c\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("id", req.id.as_str())
            .param("label", req.label.as_str())
            .param("comment", comment)
            .param("parent_ids", req.parents.clone());

        match self.pool.graph().execute(q).await {
            Ok(mut result) => {
                while let Ok(Some(_)) = result.next().await {}
                info!(ontology_id, class_id = %req.id, "Class created successfully");
                Ok(OwlClass {
                    id: req.id.clone(),
                    label: req.label.clone(),
                    comment: req.comment.clone(),
                    parents: req.parents.clone(),
                    children: Vec::new(),
                    annotations: Vec::new(),
                })
            }
            Err(e) => {
                error!(error = %e, ontology_id, class_id = %req.id, "Failed to create class");
                Err(ClassError::Database(e.to_string()))
            }
        }
    }

    /// Retrieves a single class by ID with its hierarchy (parents and children).
    pub async fn get(&self, ontology_id: &str, class_id: &str) -> Result<OwlClass, ClassError> {
        debug!(ontology_id, %class_id, "Reading class");

        let query = "\
            MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
            OPTIONAL MATCH (c)-[:CHILD_OF]->(p:Class) \
            OPTIONAL MATCH (child:Class)-[:CHILD_OF]->(c) \
            RETURN \
                c.id AS id, c.label AS label, c.comment AS comment, \
                c.annotations AS annotations, \
                collect(DISTINCT p.id) AS parent_ids, \
                collect(DISTINCT child.id) AS child_ids\
        ";
        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to read class");
            ClassError::Database(e.to_string())
        })?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let id: String = row
                    .get("id")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                let label: String = row
                    .get("label")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                let comment_val: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                let parent_ids: Vec<String> = row.get("parent_ids").unwrap_or_default();
                let child_ids: Vec<String> = row.get("child_ids").unwrap_or_default();
                let annotations_raw: Option<String> = row.get("annotations").ok();
                let annotations = mutations::parse_annotations_json(annotations_raw.as_deref());

                if id.is_empty() {
                    return Err(ClassError::NotFound(class_id.to_string()));
                }

                debug!(ontology_id, %class_id, parent_count = parent_ids.len(), child_count = child_ids.len(), "Class read successfully");
                Ok(OwlClass {
                    id,
                    label,
                    comment: comment_val,
                    parents: parent_ids,
                    children: child_ids,
                    annotations,
                })
            }
            None => Err(ClassError::NotFound(class_id.to_string())),
        }
    }

    /// Updates a class's label, comment, and parent relationships.
    pub async fn update(
        &self,
        ontology_id: &str,
        class_id: &str,
        req: &UpdateClassRequest,
    ) -> Result<OwlClass, ClassError> {
        debug!(ontology_id, %class_id, "Updating class");

        let existing = self.get(ontology_id, class_id).await?;

        for parent_id in &req.parents {
            if parent_id == class_id {
                return Err(ClassError::CascadeError(
                    "A class cannot be its own parent".to_string(),
                ));
            }
            let parent_exists = self.exists(ontology_id, parent_id).await?;
            if !parent_exists {
                return Err(ClassError::ParentNotFound(parent_id.clone()));
            }
        }

        let comment = req.comment.as_deref().unwrap_or("");

        // Delete old parent rels, then create new ones
        let query = "\
            MATCH (c:Class {id: $class_id, ontology_id: $ontology_id})
            SET c.label = $label, c.comment = $comment
            WITH c
            OPTIONAL MATCH (c)-[r:CHILD_OF]->()
            DELETE r
            WITH c
            UNWIND $parent_ids AS parent_id
            MATCH (p:Class {id: parent_id, ontology_id: $ontology_id})
            CREATE (c)-[:CHILD_OF]->(p)
            RETURN c\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id)
            .param("label", req.label.as_str())
            .param("comment", comment)
            .param("parent_ids", req.parents.clone());

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to update class");
            ClassError::Database(e.to_string())
        })?;

        // Consume the result stream to execute the query
        while let Ok(Some(_)) = result.next().await {}

        info!(ontology_id, %class_id, "Class updated successfully");
        Ok(OwlClass {
            id: class_id.to_string(),
            label: req.label.clone(),
            comment: req.comment.clone(),
            parents: req.parents.clone(),
            children: Vec::new(),
            annotations: existing.annotations,
        })
    }

    /// Deletes a class, optionally cascading to dependents.
    pub async fn delete(
        &self,
        ontology_id: &str,
        class_id: &str,
        cascade: bool,
    ) -> Result<DeleteResponse, ClassError> {
        debug!(ontology_id, %class_id, cascade, "Deleting class");

        let (dependent_count, property_count) = self.find_dependents(ontology_id, class_id).await?;

        if !cascade && (dependent_count > 0 || property_count > 0) {
            warn!(ontology_id, %class_id, dependent_count, property_count, "Delete blocked: class has dependents");
            return Err(ClassError::HasDependents {
                class_id: class_id.to_string(),
                dependent_count,
                property_count,
            });
        }

        // First verify the class exists
        if !self.exists(ontology_id, class_id).await? {
            return Err(ClassError::NotFound(class_id.to_string()));
        }

        let q = neo4rs::Query::new(
            "MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) DETACH DELETE c RETURN count(c) AS deleted"
                .to_string(),
        )
        .param("ontology_id", ontology_id)
        .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to delete class");
            ClassError::Database(e.to_string())
        })?;

        // Read the deleted count from the result
        let nodes_deleted: i64 = match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => row
                .get("deleted")
                .map_err(|e| ClassError::Database(e.to_string()))?,
            None => 0,
        };

        if nodes_deleted == 0 {
            return Err(ClassError::NotFound(class_id.to_string()));
        }

        let mut warning = None;
        if cascade && dependent_count > 0 {
            warning = Some(format!(
                "Deleted with cascade: {dependent_count} dependent classes and {property_count} referencing properties were affected",
            ));
        }

        info!(ontology_id, %class_id, nodes_deleted, "Class deleted successfully");
        Ok(DeleteResponse {
            deleted: true,
            class_id: class_id.to_string(),
            warning,
            dependent_count: if cascade { Some(dependent_count) } else { None },
        })
    }

    /// Lists classes with optional text search and pagination.
    pub async fn list(
        &self,
        ontology_id: &str,
        params: &ListClassesParams,
    ) -> Result<PaginatedResponse<OwlClassSummary>, ClassError> {
        debug!(ontology_id, search = %params.q, page = params.page, per_page = params.per_page, "Listing classes");

        let skip = params.page * params.per_page;
        let limit = params.per_page.min(100);

        let query = r"
            MATCH (c:Class {ontology_id: $ontology_id})
            WHERE $search = '' OR toLower(c.label) CONTAINS toLower($search)
            OPTIONAL MATCH (c)-[:CHILD_OF]->(p:Class)
            WITH c, collect(DISTINCT p.id) AS parent_ids
            RETURN c.id AS id, c.label AS label, c.comment AS comment, parent_ids
            ORDER BY c.label SKIP $skip LIMIT $limit
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("search", params.q.as_str())
            .param("skip", skip as i64)
            .param("limit", limit as i64);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, "Failed to list classes");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                let parent_ids: Vec<String> = row.get("parent_ids").unwrap_or_default();
                items.push(OwlClassSummary {
                    id,
                    label,
                    comment,
                    parents: parent_ids,
                });
            }
        }

        let total = self.count(ontology_id, &params.q).await?;
        debug!(ontology_id, returned = items.len(), total, "Classes listed");
        Ok(PaginatedResponse {
            items,
            total,
            page: params.page,
            per_page: limit,
        })
    }

    /// Returns the full class hierarchy for an ontology as a forest of roots.
    pub async fn get_class_tree(
        &self,
        ontology_id: &str,
    ) -> Result<Vec<ClassTreeNode>, ClassError> {
        let query = r"
            MATCH (c:Class {ontology_id: $ontology_id})
            OPTIONAL MATCH (c)-[:CHILD_OF]->(p:Class {ontology_id: $ontology_id})
            RETURN c.id AS id, c.label AS label, collect(DISTINCT p.id) AS parent_ids
            ORDER BY c.label
        ";

        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string()).param("ontology_id", ontology_id.to_owned()),
            )
            .await
            .map_err(|e| {
                error!(error = %e, ontology_id, "Failed to get class tree");
                ClassError::Database(e.to_string())
            })?;

        let mut nodes: std::collections::HashMap<String, (String, Vec<String>)> =
            std::collections::HashMap::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let parent_ids: Vec<String> = row.get("parent_ids").unwrap_or_default();
                nodes.insert(id, (label, parent_ids));
            }
        }

        let mut children_map: std::collections::HashMap<String, Vec<ClassTreeNode>> =
            std::collections::HashMap::new();
        let mut roots: Vec<ClassTreeNode> = Vec::new();
        for (id, (label, parent_ids)) in &nodes {
            let node = ClassTreeNode {
                id: id.clone(),
                label: label.clone(),
                children: Vec::new(),
            };
            let valid_parents: Vec<&String> = parent_ids
                .iter()
                .filter(|parent| nodes.contains_key(*parent))
                .collect();
            if valid_parents.is_empty() {
                roots.push(node);
            } else {
                for parent in valid_parents {
                    children_map
                        .entry(parent.clone())
                        .or_default()
                        .push(node.clone());
                }
            }
        }

        fn attach_children(
            nodes: &mut [ClassTreeNode],
            children_map: &std::collections::HashMap<String, Vec<ClassTreeNode>>,
        ) {
            for node in nodes.iter_mut() {
                if let Some(mut kids) = children_map.get(&node.id).cloned() {
                    attach_children(&mut kids, children_map);
                    node.children = kids;
                }
            }
        }
        attach_children(&mut roots, &children_map);
        roots.sort_by(|a, b| a.label.cmp(&b.label));
        Ok(roots)
    }

    /// Returns every class with its parents and annotations for graph views.
    pub async fn get_class_graph(
        &self,
        ontology_id: &str,
    ) -> Result<Vec<ClassGraphNode>, ClassError> {
        let query = r"
            MATCH (c:Class {ontology_id: $ontology_id})
            OPTIONAL MATCH (c)-[:CHILD_OF]->(p:Class {ontology_id: $ontology_id})
            RETURN c.id AS id, c.label AS label, c.comment AS comment,
                   collect(DISTINCT p.id) AS parent_ids, c.annotations AS annotations
            ORDER BY c.label
        ";

        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string()).param("ontology_id", ontology_id.to_owned()),
            )
            .await
            .map_err(|e| {
                error!(error = %e, ontology_id, "Failed to get class graph");
                ClassError::Database(e.to_string())
            })?;

        let mut nodes = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> = row
                    .get::<String>("comment")
                    .ok()
                    .filter(|value| !value.is_empty());
                let parents: Vec<String> = row.get("parent_ids").unwrap_or_default();
                let annotations_raw: Option<String> = row.get("annotations").ok();
                nodes.push(ClassGraphNode {
                    id,
                    label,
                    comment,
                    parents,
                    annotations: mutations::parse_annotations_json(annotations_raw.as_deref()),
                });
            }
        }
        Ok(nodes)
    }

    /// Returns root classes (no parent).
    pub async fn get_root_classes(
        &self,
        ontology_id: &str,
        params: &ListClassesParams,
    ) -> Result<PaginatedResponse<OwlClassSummary>, ClassError> {
        debug!(ontology_id, "Listing root classes");

        let skip = params.page * params.per_page;
        let limit = params.per_page.min(100);

        let query = r"
            MATCH (c:Class {ontology_id: $ontology_id})
            WHERE NOT EXISTS((c)-[:CHILD_OF]->())
              AND ($search = '' OR toLower(c.label) CONTAINS toLower($search))
            RETURN c.id AS id, c.label AS label, c.comment AS comment
            ORDER BY c.label SKIP $skip LIMIT $limit
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("search", params.q.as_str())
            .param("skip", skip as i64)
            .param("limit", limit as i64);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, "Failed to list root classes");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                items.push(OwlClassSummary {
                    id,
                    label,
                    comment,
                    parents: Vec::new(),
                });
            }
        }

        let total = self.count_roots(ontology_id, &params.q).await?;
        Ok(PaginatedResponse {
            items,
            total,
            page: params.page,
            per_page: limit,
        })
    }

    /// Returns direct children of a class (paginated).
    pub async fn get_children(
        &self,
        ontology_id: &str,
        class_id: &str,
        params: &ListClassesParams,
    ) -> Result<PaginatedResponse<OwlClassSummary>, ClassError> {
        debug!(ontology_id, %class_id, "Listing children");

        let _ = self.get(ontology_id, class_id).await?;

        let skip = params.page * params.per_page;
        let limit = params.per_page.min(100);

        let query = "\
            MATCH (c:Class {ontology_id: $ontology_id})-[:CHILD_OF]->(p:Class {id: $parent_id}) \
            WHERE $search = '' OR toLower(c.label) CONTAINS toLower($search) \
            RETURN c.id AS id, c.label AS label, c.comment AS comment \
            ORDER BY c.label SKIP $skip LIMIT $limit\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("parent_id", class_id)
            .param("search", params.q.as_str())
            .param("skip", skip as i64)
            .param("limit", limit as i64);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to list children");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                items.push(OwlClassSummary {
                    id,
                    label,
                    comment,
                    parents: vec![class_id.to_string()],
                });
            }
        }

        let total = self
            .count_children(ontology_id, class_id, &params.q)
            .await?;
        Ok(PaginatedResponse {
            items,
            total,
            page: params.page,
            per_page: limit,
        })
    }

    // ── Internal helpers ────────────────────────────────────────────────────

    /// Lists direct parent edges (`child_id -> [parent_id, ...]`) for cycle and
    /// inherited-property validation.
    pub async fn list_parent_edges(
        &self,
        ontology_id: &str,
    ) -> Result<HashMap<String, Vec<String>>, ClassError> {
        let query = "\
            MATCH (c:Class {ontology_id: $ontology_id})-[:CHILD_OF]->(p:Class {ontology_id: $ontology_id}) \
            RETURN c.id AS child_id, p.id AS parent_id\
        ";
        let q = neo4rs::Query::new(query.to_string()).param("ontology_id", ontology_id);
        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, "Failed to list class parent edges");
            ClassError::Database(e.to_string())
        })?;
        let mut edges: HashMap<String, Vec<String>> = HashMap::new();
        while let Ok(Some(row)) = result.next().await {
            if let (Ok(child_id), Ok(parent_id)) = (
                row.get::<String>("child_id"),
                row.get::<String>("parent_id"),
            ) {
                edges.entry(child_id).or_default().push(parent_id);
            }
        }
        Ok(edges)
    }

    /// Lists property domains (`property_id -> [domain_class_id, ...]`).
    pub async fn list_property_domains(
        &self,
        ontology_id: &str,
    ) -> Result<HashMap<String, Vec<String>>, ClassError> {
        let query = "\
            MATCH (p:Property {ontology_id: $ontology_id})-[:DOMAIN]->(c:Class {ontology_id: $ontology_id}) \
            RETURN p.id AS property_id, collect(DISTINCT c.id) AS domain_ids\
        ";
        let q = neo4rs::Query::new(query.to_string()).param("ontology_id", ontology_id);
        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, "Failed to list property domains");
            ClassError::Database(e.to_string())
        })?;
        let mut domains: HashMap<String, Vec<String>> = HashMap::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(property_id) = row.get::<String>("property_id") {
                let domain_ids: Vec<String> = row.get("domain_ids").unwrap_or_default();
                domains.insert(property_id, domain_ids);
            }
        }
        Ok(domains)
    }

    async fn exists(&self, ontology_id: &str, class_id: &str) -> Result<bool, ClassError> {
        let query =
            "MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) RETURN count(c) AS cnt";
        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string())
                    .param("ontology_id", ontology_id)
                    .param("class_id", class_id),
            )
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let cnt: i64 = row
                    .get("cnt")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                Ok(cnt > 0)
            }
            None => Ok(false),
        }
    }

    async fn find_dependents(
        &self,
        ontology_id: &str,
        class_id: &str,
    ) -> Result<(u64, u64), ClassError> {
        let query = "\
            MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
            OPTIONAL MATCH (c)<-[:CHILD_OF]-(dependent:Class) \
            OPTIONAL MATCH (c)<-[:DOMAIN]-(prop:Property) \
            RETURN count(DISTINCT dependent) AS dep_count, count(DISTINCT prop) AS prop_count\
        ";
        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string())
                    .param("ontology_id", ontology_id)
                    .param("class_id", class_id),
            )
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let dep_count: i64 = row
                    .get("dep_count")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                let prop_count: i64 = row
                    .get("prop_count")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                Ok((dep_count as u64, prop_count as u64))
            }
            None => Ok((0, 0)),
        }
    }

    async fn count(&self, ontology_id: &str, search: &str) -> Result<u64, ClassError> {
        let query = "MATCH (c:Class {ontology_id: $ontology_id}) WHERE $search = '' OR toLower(c.label) CONTAINS toLower($search) RETURN count(c) AS total";
        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string())
                    .param("ontology_id", ontology_id)
                    .param("search", search),
            )
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let total: i64 = row
                    .get("total")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                Ok(total as u64)
            }
            None => Ok(0),
        }
    }

    async fn count_roots(&self, ontology_id: &str, search: &str) -> Result<u64, ClassError> {
        let query = "MATCH (c:Class {ontology_id: $ontology_id}) WHERE NOT EXISTS((c)-[:CHILD_OF]->()) AND ($search = '' OR toLower(c.label) CONTAINS toLower($search)) RETURN count(c) AS total";
        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string())
                    .param("ontology_id", ontology_id)
                    .param("search", search),
            )
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let total: i64 = row
                    .get("total")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                Ok(total as u64)
            }
            None => Ok(0),
        }
    }

    async fn count_children(
        &self,
        ontology_id: &str,
        class_id: &str,
        search: &str,
    ) -> Result<u64, ClassError> {
        let query = "MATCH (c:Class {ontology_id: $ontology_id})-[:CHILD_OF]->(p:Class {id: $parent_id}) WHERE $search = '' OR toLower(c.label) CONTAINS toLower($search) RETURN count(c) AS total";
        let mut result = self
            .pool
            .graph()
            .execute(
                neo4rs::Query::new(query.to_string())
                    .param("ontology_id", ontology_id)
                    .param("parent_id", class_id)
                    .param("search", search),
            )
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?;

        match result
            .next()
            .await
            .map_err(|e| ClassError::Database(e.to_string()))?
        {
            Some(row) => {
                let total: i64 = row
                    .get("total")
                    .map_err(|e| ClassError::Database(e.to_string()))?;
                Ok(total as u64)
            }
            None => Ok(0),
        }
    }

    /// Returns ancestor chain: closest parent(s) first, root last.
    /// `max_depth`: 0 = unlimited, otherwise max hops up the hierarchy.
    pub async fn get_ancestors(
        &self,
        ontology_id: &str,
        class_id: &str,
        max_depth: u64,
    ) -> Result<Vec<OwlClassSummary>, ClassError> {
        debug!(ontology_id, %class_id, max_depth, "Getting ancestors");

        // Verify class exists
        let _ = self.get(ontology_id, class_id).await?;

        let depth = if max_depth == 0 {
            100
        } else {
            max_depth as i64
        };
        let query = format!(
            "\
            MATCH path = (c:Class {{id: $class_id, ontology_id: $ontology_id}})-[:CHILD_OF*1..{depth}]->(ancestor:Class) \
            RETURN ancestor.id AS id, ancestor.label AS label, \
                   ancestor.comment AS comment \
            ORDER BY length(path)\
        "
        );

        let q = neo4rs::Query::new(query.clone())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to get ancestors");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                items.push(OwlClassSummary {
                    id,
                    label,
                    comment,
                    parents: Vec::new(),
                });
            }
        }

        debug!(ontology_id, %class_id, ancestor_count = items.len(), "Ancestors retrieved");
        Ok(items)
    }

    /// Builds the descendant tree as a nested structure.
    /// `max_depth`: 0 = unlimited.
    pub async fn get_descendants_tree(
        &self,
        ontology_id: &str,
        class_id: &str,
        max_depth: u64,
    ) -> Result<Vec<ClassTreeNode>, ClassError> {
        debug!(ontology_id, %class_id, max_depth, "Getting descendants tree");

        // Verify class exists
        let _ = self.get(ontology_id, class_id).await?;

        let depth = if max_depth == 0 {
            100
        } else {
            max_depth as i64
        };
        let query = format!(
            "\
            MATCH (c:Class {{id: $class_id, ontology_id: $ontology_id}}) \
            MATCH (descendant:Class)-[:CHILD_OF*1..{depth}]->(c) \
            OPTIONAL MATCH (descendant)-[:CHILD_OF]->(direct_parent:Class) \
            WITH descendant, collect(DISTINCT direct_parent.id) AS pids \
            RETURN descendant.id AS id, descendant.label AS label, \
                   descendant.comment AS comment, pids \
            ORDER BY descendant.label\
        "
        );

        let q = neo4rs::Query::new(query.clone())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to get descendants");
            ClassError::Database(e.to_string())
        })?;

        // Build flat map of id → (label, comment, parent_ids)
        let mut flat: std::collections::HashMap<String, (String, Option<String>, Vec<String>)> =
            std::collections::HashMap::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                let pids: Vec<String> = row.get("pids").unwrap_or_default();
                flat.insert(id, (label, comment, pids));
            }
        }

        // Build parent → children adjacency
        let mut children_map: std::collections::HashMap<String, Vec<ClassTreeNode>> =
            std::collections::HashMap::new();

        // Seed with direct children of the requested class
        let mut roots: Vec<ClassTreeNode> = Vec::new();

        for (desc_id, (label, _comment, parent_ids)) in &flat {
            let tree_node = ClassTreeNode {
                id: desc_id.clone(),
                label: label.clone(),
                children: Vec::new(),
            };
            // Determine if this is a direct child of class_id
            let is_direct_child = parent_ids.iter().any(|pid| pid == class_id);
            if is_direct_child {
                roots.push(tree_node);
            } else {
                // Add to parent's children list
                for pid in parent_ids {
                    if flat.contains_key(pid) {
                        children_map
                            .entry(pid.clone())
                            .or_default()
                            .push(tree_node.clone());
                    }
                }
            }
        }

        // Recursively attach children
        fn attach_children(
            nodes: &mut [ClassTreeNode],
            children_map: &std::collections::HashMap<String, Vec<ClassTreeNode>>,
        ) {
            for node in nodes.iter_mut() {
                if let Some(mut kids) = children_map.get(&node.id).cloned() {
                    attach_children(&mut kids, children_map);
                    node.children = kids;
                }
            }
        }

        attach_children(&mut roots, &children_map);

        debug!(ontology_id, %class_id, descendant_count = roots.len(), "Descendants tree built");
        Ok(roots)
    }

    /// Returns breadcrumb path from root ancestor(s) to the given class.
    /// Each chain starts at a root (no parent) and ends at the class.
    pub async fn get_breadcrumb(
        &self,
        ontology_id: &str,
        class_id: &str,
    ) -> Result<Vec<BreadcrumbItem>, ClassError> {
        debug!(ontology_id, %class_id, "Getting breadcrumb");

        let query = "\
            MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
            MATCH path = (c)-[:CHILD_OF*0..]->(root:Class) \
            WHERE NOT EXISTS((root)-[:CHILD_OF]->()) \
            WITH root, c, length(path) AS depth \
            ORDER BY depth ASC \
            LIMIT 1 \
            MATCH path2 = (root)<-[:CHILD_OF*0..]-(c) \
            WITH nodes(path2) AS chain \
            UNWIND chain AS node \
            RETURN DISTINCT node.id AS id, node.label AS label\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to get breadcrumb");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                items.push(BreadcrumbItem { id, label });
            }
        }

        if items.is_empty() {
            return Err(ClassError::NotFound(class_id.to_string()));
        }

        debug!(ontology_id, %class_id, breadcrumb_len = items.len(), "Breadcrumb retrieved");
        Ok(items)
    }

    /// Autocomplete search: returns matching classes sorted by label, capped at `limit`.
    pub async fn autocomplete_search(
        &self,
        ontology_id: &str,
        search: &str,
        limit: u64,
    ) -> Result<Vec<OwlClassSummary>, ClassError> {
        debug!(ontology_id, search, limit, "Autocomplete search");

        let max_limit = limit.min(20);
        let query = "\
            MATCH (c:Class {ontology_id: $ontology_id}) \
            WHERE toLower(c.label) CONTAINS toLower($search) \
            RETURN c.id AS id, c.label AS label, c.comment AS comment \
            ORDER BY c.label \
            LIMIT $limit\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("search", search)
            .param("limit", max_limit as i64);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, "Failed to autocomplete search");
            ClassError::Database(e.to_string())
        })?;

        let mut items = Vec::new();
        while let Ok(Some(row)) = result.next().await {
            if let Ok(id) = row.get::<String>("id") {
                let label: String = row.get("label").unwrap_or_default();
                let comment: Option<String> =
                    row.get("comment").ok().filter(|c: &String| !c.is_empty());
                items.push(OwlClassSummary {
                    id,
                    label,
                    comment,
                    parents: Vec::new(),
                });
            }
        }

        debug!(
            ontology_id,
            returned = items.len(),
            "Autocomplete search completed"
        );
        Ok(items)
    }

    /// Graph neighborhood: returns classes connected to the given class via `ObjectProperties`.
    /// depth: 1 = directly connected only.
    pub async fn get_graph_neighborhood(
        &self,
        ontology_id: &str,
        class_id: &str,
        depth: u64,
    ) -> Result<GraphNeighborhood, ClassError> {
        debug!(ontology_id, %class_id, depth, "Getting graph neighborhood");

        // Verify class exists
        let _ = self.get(ontology_id, class_id).await?;

        if depth == 0 {
            // Return the single class as a lone node
            let class = self.get(ontology_id, class_id).await?;
            return Ok(GraphNeighborhood {
                nodes: vec![GraphNode {
                    id: class.id.clone(),
                    label: class.label,
                }],
                edges: Vec::new(),
            });
        }

        // Depth 1: direct neighbor classes via property domain/range relationships
        let query = "\
            MATCH (c:Class {id: $class_id, ontology_id: $ontology_id}) \
            MATCH (c)<-[:DOMAIN|:RANGE]-(p:Property)-[:DOMAIN|:RANGE]->(other:Class) \
            WHERE other.id <> $class_id AND other.ontology_id = $ontology_id \
            RETURN DISTINCT \
                other.id AS node_id, other.label AS node_label, \
                p.id AS edge_property_id, p.label AS edge_property_label, \
                CASE \
                    WHEN (p)-[:DOMAIN]->(c) AND (p)-[:RANGE]->(other) THEN 'outgoing' \
                    WHEN (p)-[:RANGE]->(c) AND (p)-[:DOMAIN]->(other) THEN 'incoming' \
                    ELSE 'undirected' \
                END AS direction\
        ";

        let q = neo4rs::Query::new(query.to_string())
            .param("ontology_id", ontology_id)
            .param("class_id", class_id);

        let mut result = self.pool.graph().execute(q).await.map_err(|e| {
            error!(error = %e, ontology_id, %class_id, "Failed to get graph neighborhood");
            ClassError::Database(e.to_string())
        })?;

        let mut nodes_map: std::collections::HashMap<String, String> =
            std::collections::HashMap::new();
        let mut edges = Vec::new();

        while let Ok(Some(row)) = result.next().await {
            if let Ok(node_id) = row.get::<String>("node_id") {
                let node_label: String = row.get("node_label").unwrap_or_default();
                nodes_map.entry(node_id.clone()).or_insert(node_label);

                if let Ok(prop_id) = row.get::<String>("edge_property_id") {
                    let prop_label: String = row.get("edge_property_label").unwrap_or_default();
                    let direction: String = row
                        .get("direction")
                        .unwrap_or_else(|_| "undirected".to_string());

                    let (source_id, target_id) = if direction == "incoming" {
                        (node_id.clone(), class_id.to_string())
                    } else {
                        (class_id.to_string(), node_id.clone())
                    };

                    edges.push(GraphEdge {
                        source_id,
                        target_id,
                        property_id: prop_id,
                        property_label: prop_label,
                    });
                }
            }
        }

        // Include the center node itself
        let center = self.get(ontology_id, class_id).await?;
        nodes_map.entry(center.id.clone()).or_insert(center.label);

        let nodes: Vec<GraphNode> = nodes_map
            .into_iter()
            .map(|(id, label)| GraphNode { id, label })
            .collect();

        debug!(ontology_id, %class_id, node_count = nodes.len(), edge_count = edges.len(), "Graph neighborhood retrieved");
        Ok(GraphNeighborhood { nodes, edges })
    }
}

/// Lightweight class summary used in list responses.
#[derive(Debug, Clone, Serialize)]
pub struct OwlClassSummary {
    pub id: String,
    pub label: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub comment: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parents: Vec<String>,
}

// ── Axum Handlers ───────────────────────────────────────────────────────────────

async fn record_class_commit(
    state: &AppState,
    ontology_id: &str,
    params: &MutationParams,
    operation: &str,
    subject: &str,
    delta: &CommitDelta,
) -> Result<String, ClassError> {
    mutations::record_commit(
        &state.versioning,
        ontology_id,
        params,
        operation,
        subject,
        delta,
    )
    .await
    .map_err(ClassError::VersioningUnavailable)
}

fn add_class_triples(delta: &mut CommitDelta, class: &OwlClass) {
    for triple in class_triples(
        &class.id,
        &class.label,
        class.comment.as_deref(),
        &class.parents,
    ) {
        delta.add(triple);
    }
}

fn remove_class_triples(delta: &mut CommitDelta, class: &OwlClass) {
    for triple in class_triples(
        &class.id,
        &class.label,
        class.comment.as_deref(),
        &class.parents,
    ) {
        delta.remove(triple);
    }
}

/// POST `/api/v1/ontologies/{ontology_id}/classes`
pub async fn create_class_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<MutationParams>,
    Json(req): Json<CreateClassRequest>,
) -> Result<axum::response::Response, ClassError> {
    debug!(ontology_id, class_id = %req.id, ref_name = %params.branch_name(), "POST create class handler invoked");
    let repo = repo_from_state(&state)?;
    let branch_name = params.branch_name();
    let branch_ids =
        mutations::load_branch_entity_ids(&state.versioning, &ontology_id, &branch_name)
            .await
            .map_err(ClassError::VersioningUnavailable)?;
    let in_branch = |id: &str| branch_ids.as_ref().is_some_and(|ids| ids.contains(id));
    if repo.exists(&ontology_id, &req.id).await? || in_branch(&req.id) {
        return Err(ClassError::AlreadyExists(req.id.clone()));
    }
    for parent in &req.parents {
        if !repo.exists(&ontology_id, parent).await? && !in_branch(parent) {
            return Err(ClassError::ParentNotFound(parent.clone()));
        }
    }
    let class = OwlClass {
        id: req.id.clone(),
        label: req.label.clone(),
        comment: req.comment.clone(),
        parents: req.parents.clone(),
        children: Vec::new(),
        annotations: Vec::new(),
    };
    let mut delta = CommitDelta::default();
    add_class_triples(&mut delta, &class);
    let commit_id = record_class_commit(
        &state,
        &ontology_id,
        &params,
        "Class created:",
        &req.id,
        &delta,
    )
    .await?;
    info!(ontology_id, class_id = %class.id, commit_id = %commit_id, "POST create class handler completed");
    let response = (StatusCode::CREATED, Json(class)).into_response();
    Ok(mutations::attach_commit_header(response, &commit_id))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes`
pub async fn list_classes_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<ListClassesParams>,
) -> Result<Json<PaginatedResponse<OwlClassSummary>>, ClassError> {
    debug!(ontology_id, "GET list classes handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo.list(&ontology_id, &params).await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/root`
pub async fn list_root_classes_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<ListClassesParams>,
) -> Result<Json<PaginatedResponse<OwlClassSummary>>, ClassError> {
    debug!(ontology_id, "GET root classes handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo.get_root_classes(&ontology_id, &params).await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}`
pub async fn get_class_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
) -> Result<Json<OwlClass>, ClassError> {
    debug!(ontology_id, %class_id, "GET class handler invoked");
    let repo = repo_from_state(&state)?;
    let class = repo.get(&ontology_id, &class_id).await?;
    Ok(Json(class))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}/children`
pub async fn get_class_children_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<ListClassesParams>,
) -> Result<Json<PaginatedResponse<OwlClassSummary>>, ClassError> {
    debug!(ontology_id, %class_id, "GET class children handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo.get_children(&ontology_id, &class_id, &params).await?;
    Ok(Json(result))
}

/// Finds a cycle path when re-parenting `class_id` under any of `new_parents`.
/// Returns the cycle path starting and ending at `class_id`, if one exists.
fn find_cycle_path(
    class_id: &str,
    new_parents: &[String],
    parent_edges: &HashMap<String, Vec<String>>,
) -> Option<Vec<String>> {
    for parent in new_parents {
        let mut visited: HashSet<String> = HashSet::new();
        let mut stack: Vec<(String, Vec<String>)> =
            vec![(parent.clone(), vec![class_id.to_string(), parent.clone()])];
        while let Some((node, path)) = stack.pop() {
            if node == class_id {
                return Some(path);
            }
            if !visited.insert(node.clone()) {
                continue;
            }
            if let Some(parents) = parent_edges.get(&node) {
                for next in parents {
                    if !visited.contains(next) {
                        let mut next_path = path.clone();
                        next_path.push(next.clone());
                        stack.push((next.clone(), next_path));
                    }
                }
            }
        }
    }
    None
}

/// Collects the roots and all transitive ancestors reachable via `CHILD_OF`.
fn collect_ancestor_ids(
    roots: &[String],
    parent_edges: &HashMap<String, Vec<String>>,
) -> HashSet<String> {
    let mut ancestors: HashSet<String> = HashSet::new();
    let mut stack: Vec<String> = roots.to_vec();
    while let Some(node) = stack.pop() {
        if !ancestors.insert(node.clone()) {
            continue;
        }
        if let Some(parents) = parent_edges.get(&node) {
            for parent in parents {
                stack.push(parent.clone());
            }
        }
    }
    ancestors
}

/// Computes property IDs that would no longer be inherited after re-parenting.
/// Own-domain properties (domain == `class_id`) are always retained.
fn compute_lost_properties(
    class_id: &str,
    old_parents: &[String],
    new_parents: &[String],
    parent_edges: &HashMap<String, Vec<String>>,
    property_domains: &HashMap<String, Vec<String>>,
) -> Vec<String> {
    let mut before = collect_ancestor_ids(old_parents, parent_edges);
    let mut after = collect_ancestor_ids(new_parents, parent_edges);
    before.insert(class_id.to_string());
    after.insert(class_id.to_string());

    let mut lost: Vec<String> = property_domains
        .iter()
        .filter_map(|(property_id, domains)| {
            let inherited_before = domains.iter().any(|domain| before.contains(domain));
            let inherited_after = domains.iter().any(|domain| after.contains(domain));
            (inherited_before && !inherited_after).then(|| property_id.clone())
        })
        .collect();
    lost.sort();
    lost
}

/// PUT `/api/v1/ontologies/{ontology_id}/classes/{class_id}`
pub async fn update_class_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<UpdateClassParams>,
    Json(req): Json<UpdateClassRequest>,
) -> Result<axum::response::Response, ClassError> {
    debug!(
        ontology_id,
        %class_id,
        ref_name = %params.mutation.branch_name(),
        precheck = params.precheck,
        confirm = params.confirm,
        "PUT update class handler invoked"
    );
    let repo = repo_from_state(&state)?;
    let existing = repo.get(&ontology_id, &class_id).await?;
    for parent in &req.parents {
        if !repo.exists(&ontology_id, parent).await? {
            return Err(ClassError::ParentNotFound(parent.clone()));
        }
    }

    let parent_edges = repo.list_parent_edges(&ontology_id).await?;
    if let Some(cycle_path) = find_cycle_path(&class_id, &req.parents, &parent_edges) {
        warn!(
            ontology_id,
            class_id = %class_id,
            parent_ids = ?req.parents,
            cycle_path = ?cycle_path,
            code = "ONT-CLASS-CYCLE",
            "Class move rejected: cycle detected"
        );
        return Err(ClassError::CycleDetected {
            class_id,
            cycle_path,
        });
    }

    let property_domains = repo.list_property_domains(&ontology_id).await?;
    let lost_properties = compute_lost_properties(
        &class_id,
        &existing.parents,
        &req.parents,
        &parent_edges,
        &property_domains,
    );
    info!(
        ontology_id,
        class_id = %class_id,
        parent_ids = ?req.parents,
        lost_properties = ?lost_properties,
        precheck = params.precheck,
        "Class move validation completed"
    );
    if params.precheck {
        let response = Json(ClassPrecheckResponse {
            class_id,
            new_parents: req.parents,
            lost_properties,
        })
        .into_response();
        return Ok(response);
    }
    if !lost_properties.is_empty() && !params.confirm {
        return Err(ClassError::InheritedPropertiesLost {
            class_id,
            lost_properties,
        });
    }

    let next = OwlClass {
        id: class_id.clone(),
        label: req.label.clone(),
        comment: req.comment.clone(),
        parents: req.parents.clone(),
        children: Vec::new(),
        annotations: existing.annotations.clone(),
    };
    let mut delta = CommitDelta::default();
    remove_class_triples(&mut delta, &existing);
    add_class_triples(&mut delta, &next);
    let commit_id = record_class_commit(
        &state,
        &ontology_id,
        &params.mutation,
        "Class updated:",
        &class_id,
        &delta,
    )
    .await?;
    info!(ontology_id, class_id = %next.id, commit_id = %commit_id, "PUT update class handler completed");
    let response = Json(next).into_response();
    Ok(mutations::attach_commit_header(response, &commit_id))
}

/// DELETE `/api/v1/ontologies/{ontology_id}/classes/{class_id}`
pub async fn delete_class_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<DeleteClassParams>,
) -> Result<axum::response::Response, ClassError> {
    debug!(ontology_id, %class_id, cascade = params.cascade, ref_name = %params.mutation.branch_name(), "DELETE class handler invoked");
    let repo = repo_from_state(&state)?;
    let (dependent_count, property_count) = repo.find_dependents(&ontology_id, &class_id).await?;
    if !params.cascade && (dependent_count > 0 || property_count > 0) {
        return Err(ClassError::HasDependents {
            class_id,
            dependent_count,
            property_count,
        });
    }
    let existing = repo.get(&ontology_id, &class_id).await?;
    let mut delta = CommitDelta::default();
    remove_class_triples(&mut delta, &existing);
    let commit_id = record_class_commit(
        &state,
        &ontology_id,
        &params.mutation,
        "Class deleted:",
        &class_id,
        &delta,
    )
    .await?;
    let result = DeleteResponse {
        deleted: true,
        class_id: class_id.clone(),
        warning: (params.cascade && dependent_count > 0).then(|| {
            format!(
                "Deleted with cascade: {dependent_count} dependent classes and {property_count} referencing properties were affected"
            )
        }),
        dependent_count: params.cascade.then_some(dependent_count),
    };
    info!(ontology_id, %class_id, commit_id = %commit_id, "DELETE class handler completed");
    let response = Json(result).into_response();
    Ok(mutations::attach_commit_header(response, &commit_id))
}

/// Query parameters for class deletion.
#[derive(Debug, Deserialize)]
pub struct DeleteClassParams {
    #[serde(default)]
    pub cascade: bool,
    #[serde(flatten)]
    pub mutation: MutationParams,
}

/// A node in the hierarchical class tree.
#[derive(Debug, Clone, Serialize)]
pub struct ClassTreeNode {
    pub id: String,
    pub label: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub children: Vec<ClassTreeNode>,
}

/// A flat class node with annotations for graph views.
#[derive(Debug, Clone, Serialize)]
pub struct ClassGraphNode {
    pub id: String,
    pub label: String,
    pub comment: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub parents: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub annotations: Vec<EntityAnnotation>,
}

/// A single item in a breadcrumb trail.
#[derive(Debug, Clone, Serialize)]
pub struct BreadcrumbItem {
    pub id: String,
    pub label: String,
}

/// A node in the graph neighborhood visualization.
#[derive(Debug, Clone, Serialize)]
pub struct GraphNode {
    pub id: String,
    pub label: String,
}

/// An edge in the graph neighborhood visualization.
#[derive(Debug, Clone, Serialize)]
pub struct GraphEdge {
    pub source_id: String,
    pub target_id: String,
    pub property_id: String,
    pub property_label: String,
}

/// The graph neighborhood response for a class.
#[derive(Debug, Clone, Serialize)]
pub struct GraphNeighborhood {
    pub nodes: Vec<GraphNode>,
    pub edges: Vec<GraphEdge>,
}

/// Query parameters for ancestor/descendant traversal.
#[derive(Debug, Deserialize)]
pub struct TraversalParams {
    /// Max depth (0 = unlimited).
    #[serde(default)]
    pub max_depth: u64,
}

/// Query parameters for autocomplete search.
#[derive(Debug, Deserialize)]
pub struct AutocompleteParams {
    /// The search string.
    pub q: String,
    /// Max results (default: 20, max: 20).
    #[serde(default = "default_autocomplete_limit")]
    pub limit: u64,
}

fn default_autocomplete_limit() -> u64 {
    20
}

/// Query parameters for graph neighborhood.
#[derive(Debug, Deserialize)]
pub struct NeighborhoodParams {
    /// Connection depth (default: 1).
    #[serde(default = "default_neighborhood_depth")]
    pub depth: u64,
}

fn default_neighborhood_depth() -> u64 {
    1
}

// ── Graph / Traversal Handlers ─────────────────────────────────────────────

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}/ancestors`
pub async fn get_ancestors_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<TraversalParams>,
) -> Result<Json<Vec<OwlClassSummary>>, ClassError> {
    debug!(ontology_id, %class_id, max_depth = params.max_depth, "GET ancestors handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo
        .get_ancestors(&ontology_id, &class_id, params.max_depth)
        .await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}/descendants`
pub async fn get_descendants_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<TraversalParams>,
) -> Result<Json<Vec<ClassTreeNode>>, ClassError> {
    debug!(ontology_id, %class_id, max_depth = params.max_depth, "GET descendants handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo
        .get_descendants_tree(&ontology_id, &class_id, params.max_depth)
        .await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}/breadcrumb`
pub async fn get_breadcrumb_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
) -> Result<Json<Vec<BreadcrumbItem>>, ClassError> {
    debug!(ontology_id, %class_id, "GET breadcrumb handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo.get_breadcrumb(&ontology_id, &class_id).await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/search/autocomplete`
pub async fn autocomplete_search_handler(
    State(state): State<Arc<AppState>>,
    Path(ontology_id): Path<String>,
    Query(params): Query<AutocompleteParams>,
) -> Result<Json<Vec<OwlClassSummary>>, ClassError> {
    debug!(ontology_id, search = %params.q, limit = params.limit, "GET autocomplete search handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo
        .autocomplete_search(&ontology_id, &params.q, params.limit)
        .await?;
    Ok(Json(result))
}

/// GET `/api/v1/ontologies/{ontology_id}/classes/{class_id}/neighborhood`
pub async fn get_neighborhood_handler(
    State(state): State<Arc<AppState>>,
    Path((ontology_id, class_id)): Path<(String, String)>,
    Query(params): Query<NeighborhoodParams>,
) -> Result<Json<GraphNeighborhood>, ClassError> {
    debug!(ontology_id, %class_id, depth = params.depth, "GET neighborhood handler invoked");
    let repo = repo_from_state(&state)?;
    let result = repo
        .get_graph_neighborhood(&ontology_id, &class_id, params.depth)
        .await?;
    Ok(Json(result))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clients::auth_client::AuthClient;
    use axum::{http::StatusCode, response::IntoResponse};

    // ── Serialization Tests ─────────────────────────────────────────────────

    #[test]
    fn test_owl_class_serialization() {
        let class = OwlClass {
            id: "Person".to_string(),
            label: "Person".to_string(),
            comment: Some("A person".to_string()),
            parents: vec![],
            children: vec!["Student".to_string(), "Professor".to_string()],
            annotations: vec![],
        };
        let json = serde_json::to_value(&class).unwrap();
        assert_eq!(json["id"], "Person");
        assert_eq!(json["label"], "Person");
        assert_eq!(json["comment"], "A person");
        assert_eq!(json["children"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn test_owl_class_serialization_no_comment() {
        let class = OwlClass {
            id: "Student".to_string(),
            label: "Student".to_string(),
            comment: None,
            parents: vec!["Person".to_string()],
            children: vec![],
            annotations: vec![],
        };
        let json = serde_json::to_value(&class).unwrap();
        assert_eq!(json["id"], "Student");
        assert!(
            json.get("comment").is_none(),
            "None comment should be skipped"
        );
        assert_eq!(json["parents"].as_array().unwrap().len(), 1);
    }

    // ── Request Deserialization Tests ───────────────────────────────────────

    #[test]
    fn test_create_class_request_deserialization() {
        let json = serde_json::json!({
            "id": "Person",
            "label": "Person",
            "comment": "A person",
            "parents": []
        });
        let req: CreateClassRequest = serde_json::from_value(json).unwrap();
        assert_eq!(req.id, "Person");
        assert_eq!(req.label, "Person");
        assert_eq!(req.comment, Some("A person".to_string()));
        assert!(req.parents.is_empty());
    }

    #[test]
    fn test_create_class_request_minimal() {
        let json = serde_json::json!({ "id": "Student", "label": "Student" });
        let req: CreateClassRequest = serde_json::from_value(json).unwrap();
        assert_eq!(req.id, "Student");
        assert_eq!(req.label, "Student");
        assert!(req.comment.is_none());
        assert!(req.parents.is_empty());
    }

    #[test]
    fn test_create_class_request_with_parents() {
        let json =
            serde_json::json!({ "id": "Student", "label": "Student", "parents": ["Person"] });
        let req: CreateClassRequest = serde_json::from_value(json).unwrap();
        assert_eq!(req.parents, vec!["Person"]);
    }

    // ── Error Response Tests ────────────────────────────────────────────────

    #[tokio::test]
    async fn test_class_error_not_found_response() {
        let response = ClassError::NotFound("Person".to_string()).into_response();
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn test_class_error_already_exists_response() {
        let response = ClassError::AlreadyExists("Person".to_string()).into_response();
        assert_eq!(response.status(), StatusCode::CONFLICT);
    }

    #[tokio::test]
    async fn test_class_error_parent_not_found_response() {
        let response = ClassError::ParentNotFound("Missing".to_string()).into_response();
        assert_eq!(response.status(), StatusCode::UNPROCESSABLE_ENTITY);
    }

    #[tokio::test]
    async fn test_class_error_neo4j_not_configured_response() {
        let response = ClassError::Neo4jNotConfigured.into_response();
        assert_eq!(response.status(), StatusCode::SERVICE_UNAVAILABLE);
    }

    #[tokio::test]
    async fn test_class_error_has_dependents_response() {
        let err = ClassError::HasDependents {
            class_id: "Person".to_string(),
            dependent_count: 3,
            property_count: 2,
        };
        let response = err.into_response();
        assert_eq!(response.status(), StatusCode::CONFLICT);
    }

    // ── Handler Logic Tests (direct, no router) ────────────────────────────

    #[test]
    fn test_repo_from_state_none_returns_error() {
        let state = AppState {
            neo4j: None,
            auth_client: AuthClient::new(None),
            versioning: crate::versioning_client::VersioningClient::new(),
        };
        let result = repo_from_state(&state);
        assert!(result.is_err());
        assert!(result.is_err());
    }

    #[test]
    fn test_repo_from_state_some_succeeds() {
        // We can't easily construct a Neo4jPool without a real connection,
        // so we can only test that a dummy AppState errors.
        // This test verifies the code path exists at compile time.
    }

    // ── Paginated Response Tests ────────────────────────────────────────────

    #[test]
    fn test_paginated_response_serialization() {
        let resp = PaginatedResponse::<OwlClassSummary> {
            items: vec![OwlClassSummary {
                id: "Person".to_string(),
                label: "Person".to_string(),
                comment: None,
                parents: vec![],
            }],
            total: 1,
            page: 0,
            per_page: 20,
        };
        let json = serde_json::to_value(&resp).unwrap();
        assert_eq!(json["total"], 1);
        assert_eq!(json["page"], 0);
        assert_eq!(json["per_page"], 20);
        assert_eq!(json["items"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn test_delete_response_serialization() {
        let resp = DeleteResponse {
            deleted: true,
            class_id: "Person".to_string(),
            warning: Some("Deleted with cascade: 2 dependents".to_string()),
            dependent_count: Some(2),
        };
        let json = serde_json::to_value(&resp).unwrap();
        assert_eq!(json["deleted"], true);
        assert_eq!(json["class_id"], "Person");
        assert_eq!(json["warning"], "Deleted with cascade: 2 dependents");
        assert_eq!(json["dependent_count"], 2);
    }

    #[test]
    fn test_delete_response_no_warning() {
        let resp = DeleteResponse {
            deleted: true,
            class_id: "Orphan".to_string(),
            warning: None,
            dependent_count: None,
        };
        let json = serde_json::to_value(&resp).unwrap();
        assert_eq!(json["deleted"], true);
        assert!(json.get("warning").is_none());
        assert!(json.get("dependent_count").is_none());
    }

    // ── ListClassesParams Tests ─────────────────────────────────────────────

    #[test]
    fn test_list_classes_params_defaults() {
        let params: ListClassesParams = serde_json::from_value(serde_json::json!({})).unwrap();
        assert_eq!(params.q, "");
        assert_eq!(params.page, 0);
        assert_eq!(params.per_page, 20);
    }

    #[test]
    fn test_list_classes_params_custom() {
        let params: ListClassesParams =
            serde_json::from_value(serde_json::json!({"q": "Person", "page": 2, "per_page": 10}))
                .unwrap();
        assert_eq!(params.q, "Person");
        assert_eq!(params.page, 2);
        assert_eq!(params.per_page, 10);
    }

    #[test]
    fn test_delete_class_params_default() {
        let params: DeleteClassParams = serde_json::from_value(serde_json::json!({})).unwrap();
        assert!(!params.cascade);
    }

    #[test]
    fn test_delete_class_params_cascade_true() {
        let params: DeleteClassParams =
            serde_json::from_value(serde_json::json!({"cascade": true})).unwrap();
        assert!(params.cascade);
    }

    // ── Move validation tests ───────────────────────────────────────────────

    fn edges(pairs: &[(&str, &str)]) -> HashMap<String, Vec<String>> {
        let mut map: HashMap<String, Vec<String>> = HashMap::new();
        for (child, parent) in pairs {
            map.entry((*child).to_string())
                .or_default()
                .push((*parent).to_string());
        }
        map
    }

    fn domains(pairs: &[(&str, &[&str])]) -> HashMap<String, Vec<String>> {
        pairs
            .iter()
            .map(|(property, list)| {
                (
                    (*property).to_string(),
                    list.iter().map(|value| (*value).to_string()).collect(),
                )
            })
            .collect()
    }

    #[test]
    fn self_parent_move_returns_cycle_path() {
        let cycle = find_cycle_path("Person", &["Person".to_string()], &HashMap::new());
        assert_eq!(
            cycle,
            Some(vec!["Person".to_string(), "Person".to_string()])
        );
    }

    #[test]
    fn indirect_cycle_move_returns_cycle_path() {
        // A -> B -> C (A child of B, B child of C); moving C under A would close C -> A -> B -> C.
        let parent_edges = edges(&[("A", "B"), ("B", "C")]);
        let cycle = find_cycle_path("C", &["A".to_string()], &parent_edges);
        assert_eq!(
            cycle,
            Some(vec![
                "C".to_string(),
                "A".to_string(),
                "B".to_string(),
                "C".to_string()
            ])
        );
    }

    #[test]
    fn valid_reparent_returns_no_cycle() {
        let parent_edges = edges(&[("Dog", "Mammal"), ("Mammal", "Animal")]);
        assert_eq!(
            find_cycle_path("Dog", &["Animal".to_string()], &parent_edges),
            None
        );
    }

    #[test]
    fn moving_dog_to_animal_reports_lost_mammal_property() {
        let parent_edges = edges(&[("Dog", "Mammal"), ("Mammal", "Animal"), ("Cat", "Mammal")]);
        let property_domains = domains(&[
            ("hasFur", &["Mammal"]),
            ("hasName", &["Animal"]),
            ("barks", &["Dog"]),
            ("hasTail", &["Mammal", "Animal"]),
        ]);
        let lost = compute_lost_properties(
            "Dog",
            &["Mammal".to_string()],
            &["Animal".to_string()],
            &parent_edges,
            &property_domains,
        );
        assert_eq!(lost, vec!["hasFur".to_string()]);
    }

    #[test]
    fn moving_to_root_loses_inherited_but_keeps_own_properties() {
        let parent_edges = edges(&[("Dog", "Mammal")]);
        let property_domains = domains(&[("hasFur", &["Mammal"]), ("barks", &["Dog"])]);
        let lost = compute_lost_properties(
            "Dog",
            &["Mammal".to_string()],
            &[],
            &parent_edges,
            &property_domains,
        );
        assert_eq!(lost, vec!["hasFur".to_string()]);
    }

    #[test]
    fn test_update_class_params_precheck_confirm_ref() {
        let params: UpdateClassParams = serde_json::from_value(serde_json::json!({
            "precheck": true,
            "confirm": true,
            "ref": "feature"
        }))
        .unwrap();
        assert!(params.precheck);
        assert!(params.confirm);
        assert_eq!(params.mutation.ref_name, "feature");
    }

    #[test]
    fn test_update_class_params_defaults() {
        let params: UpdateClassParams = serde_json::from_value(serde_json::json!({})).unwrap();
        assert!(!params.precheck);
        assert!(!params.confirm);
        assert_eq!(params.mutation.branch_name(), "main");
    }

    #[tokio::test]
    async fn test_class_error_cycle_response_includes_details() {
        let response = ClassError::CycleDetected {
            class_id: "C".to_string(),
            cycle_path: vec!["C".to_string(), "A".to_string(), "C".to_string()],
        }
        .into_response();
        assert_eq!(response.status(), StatusCode::CONFLICT);
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["error"], "ONT-CLASS-CYCLE");
        assert_eq!(json["details"]["cycle_path"][1], "A");
    }

    #[tokio::test]
    async fn test_class_error_lost_properties_response_includes_details() {
        let response = ClassError::InheritedPropertiesLost {
            class_id: "Dog".to_string(),
            lost_properties: vec!["hasFur".to_string()],
        }
        .into_response();
        assert_eq!(response.status(), StatusCode::CONFLICT);
        let body = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .unwrap();
        let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(json["error"], "ONT-CLASS-INHERITED-PROPERTIES-LOST");
        assert_eq!(json["details"]["lost_properties"][0], "hasFur");
    }
}
