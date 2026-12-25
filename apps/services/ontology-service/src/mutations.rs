//! Shared commit-only mutation path for ontology writes.
//!
//! Per ADR-DES.API.write-path-invariant, HTTP mutation handlers must not write
//! to Neo4j directly. They build a triple delta, record a single commit through
//! the versioning service, and return the commit id. Neo4j is materialized
//! only when versioning-service merges/checks out a commit and pushes the
//! materialized state to `/api/v1/internal/ontologies/{id}/state`.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::future::Future;
use tracing::{debug, info, warn};

use crate::versioning_client::VersioningClient;

/// A single triple entry in a commit delta.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub struct TripleRef {
    pub s: String,
    pub p: String,
    pub o: String,
}

impl TripleRef {
    pub fn new(s: impl Into<String>, p: impl Into<String>, o: impl Into<String>) -> Self {
        Self {
            s: s.into(),
            p: p.into(),
            o: o.into(),
        }
    }
}

/// Annotation attached to a class, property or individual
/// (`target_id → vedo:annotation:{property_iri} → value`).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EntityAnnotation {
    pub property_iri: String,
    pub value: String,
}

/// Parses the JSON-encoded `annotations` property stored on Neo4j nodes.
pub fn parse_annotations_json(raw: Option<&str>) -> Vec<EntityAnnotation> {
    raw.filter(|value| !value.is_empty())
        .and_then(|value| serde_json::from_str::<Vec<EntityAnnotation>>(value).ok())
        .unwrap_or_default()
}

/// Serializes annotations into the JSON-encoded node property form.
pub fn encode_annotations(annotations: &[EntityAnnotation]) -> String {
    serde_json::to_string(annotations).unwrap_or_else(|_| "[]".to_string())
}

/// Builds the create-only annotation delta for one target entity.
pub fn annotation_delta(target_id: &str, property_iri: &str, value: &str) -> CommitDelta {
    let mut delta = CommitDelta::default();
    delta.add(TripleRef::new(
        target_id,
        format!("{VEDO_ANNOTATION_PREFIX}{property_iri}"),
        value,
    ));
    delta
}

/// A modified triple entry (before → after).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModifiedTriple {
    pub s: String,
    pub p: String,
    pub old_o: String,
    pub new_o: String,
}

/// Commit delta payload matching versioning-service `CommitDelta`.
#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq)]
pub struct CommitDelta {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub added_triples: Vec<TripleRef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub removed_triples: Vec<TripleRef>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub modified_triples: Vec<ModifiedTriple>,
}

impl CommitDelta {
    pub fn is_empty(&self) -> bool {
        self.added_triples.is_empty()
            && self.removed_triples.is_empty()
            && self.modified_triples.is_empty()
    }

    pub fn add(&mut self, triple: TripleRef) {
        if !self.added_triples.contains(&triple) {
            self.added_triples.push(triple);
        }
    }

    pub fn remove(&mut self, triple: TripleRef) {
        if !self.removed_triples.contains(&triple) {
            self.removed_triples.push(triple);
        }
    }

    pub fn extend(&mut self, other: CommitDelta) {
        for t in other.added_triples {
            self.add(t);
        }
        for t in other.removed_triples {
            self.remove(t);
        }
        self.modified_triples.extend(other.modified_triples);
    }
}

/// Query parameters accepted by mutation endpoints.
#[derive(Debug, Deserialize, Default, Clone)]
pub struct MutationParams {
    #[serde(default, rename = "ref")]
    pub ref_name: String,
    #[serde(default)]
    pub branch: String,
    #[serde(default)]
    pub author_id: String,
    #[serde(default)]
    pub author_name: String,
}

impl MutationParams {
    pub fn branch_name(&self) -> String {
        if !self.ref_name.is_empty() {
            self.ref_name.clone()
        } else if !self.branch.is_empty() {
            self.branch.clone()
        } else {
            "main".to_string()
        }
    }

    pub fn author_id(&self) -> &str {
        if self.author_id.is_empty() {
            "system"
        } else {
            &self.author_id
        }
    }

    pub fn author_name(&self) -> &str {
        if self.author_name.is_empty() {
            self.author_id()
        } else {
            &self.author_name
        }
    }
}

// ── Entity → triple mapping ─────────────────────────────────────────────────

pub const RDF_TYPE: &str = "rdf:type";
pub const RDFS_LABEL: &str = "rdfs:label";
pub const RDFS_COMMENT: &str = "rdfs:comment";
pub const RDFS_SUBCLASS_OF: &str = "rdfs:subClassOf";
pub const RDFS_DOMAIN: &str = "rdfs:domain";
pub const RDFS_RANGE: &str = "rdfs:range";
pub const VEDO_XSD_TYPE: &str = "vedo:xsdType";
pub const VEDO_CHARACTERISTICS: &str = "vedo:characteristics";
pub const VEDO_ANNOTATION_PREFIX: &str = "vedo:annotation:";
pub const VEDO_LITERAL_PREFIX: &str = "vedo:literal:";
pub const VEDO_LITERAL_TYPE_PREFIX: &str = "vedo:literalType:";
pub const VEDO_REF_PREFIX: &str = "vedo:ref:";

pub const OWL_CLASS: &str = "owl:Class";
pub const OWL_OBJECT_PROPERTY: &str = "owl:ObjectProperty";
pub const OWL_DATATYPE_PROPERTY: &str = "owl:DatatypeProperty";
pub const OWL_ANNOTATION_PROPERTY: &str = "owl:AnnotationProperty";

pub fn class_triples(
    id: &str,
    label: &str,
    comment: Option<&str>,
    parents: &[String],
) -> Vec<TripleRef> {
    let mut out = vec![
        TripleRef::new(id, RDF_TYPE, OWL_CLASS),
        TripleRef::new(id, RDFS_LABEL, label),
    ];
    if let Some(comment) = comment.filter(|c| !c.is_empty()) {
        out.push(TripleRef::new(id, RDFS_COMMENT, comment));
    }
    for parent in parents {
        out.push(TripleRef::new(id, RDFS_SUBCLASS_OF, parent));
    }
    out
}

#[allow(clippy::too_many_arguments)]
pub fn property_triples(
    id: &str,
    label: &str,
    comment: Option<&str>,
    property_type: &str,
    domains: &[String],
    ranges: &[String],
    xsd_type: Option<&str>,
    characteristics_json: Option<&str>,
    annotations: &[(String, String)],
) -> Vec<TripleRef> {
    let type_iri = match property_type {
        "datatype" => OWL_DATATYPE_PROPERTY,
        "annotation" => OWL_ANNOTATION_PROPERTY,
        _ => OWL_OBJECT_PROPERTY,
    };
    let mut out = vec![
        TripleRef::new(id, RDF_TYPE, type_iri),
        TripleRef::new(id, RDFS_LABEL, label),
    ];
    if let Some(comment) = comment.filter(|c| !c.is_empty()) {
        out.push(TripleRef::new(id, RDFS_COMMENT, comment));
    }
    for domain in domains {
        out.push(TripleRef::new(id, RDFS_DOMAIN, domain));
    }
    for range in ranges {
        out.push(TripleRef::new(id, RDFS_RANGE, range));
    }
    if let Some(xsd) = xsd_type.filter(|x| !x.is_empty()) {
        out.push(TripleRef::new(id, VEDO_XSD_TYPE, xsd));
    }
    if let Some(chars) = characteristics_json.filter(|c| !c.is_empty()) {
        out.push(TripleRef::new(id, VEDO_CHARACTERISTICS, chars));
    }
    for (iri, value) in annotations {
        out.push(TripleRef::new(
            id,
            format!("{VEDO_ANNOTATION_PREFIX}{iri}"),
            value,
        ));
    }
    out
}

pub fn individual_triples(
    id: &str,
    label: &str,
    comment: Option<&str>,
    class_id: &str,
    literals: &[(String, String, Option<String>)],
    references: &[(String, String)],
) -> Vec<TripleRef> {
    let mut out = vec![
        TripleRef::new(id, RDF_TYPE, class_id),
        TripleRef::new(id, RDFS_LABEL, label),
    ];
    if let Some(comment) = comment.filter(|c| !c.is_empty()) {
        out.push(TripleRef::new(id, RDFS_COMMENT, comment));
    }
    for (prop, value, xsd) in literals {
        out.push(TripleRef::new(
            id,
            format!("{VEDO_LITERAL_PREFIX}{prop}"),
            value,
        ));
        if let Some(xsd) = xsd.as_deref().filter(|x| !x.is_empty()) {
            out.push(TripleRef::new(
                id,
                format!("{VEDO_LITERAL_TYPE_PREFIX}{prop}"),
                xsd,
            ));
        }
    }
    for (prop, target) in references {
        out.push(TripleRef::new(
            id,
            format!("{VEDO_REF_PREFIX}{prop}"),
            target,
        ));
    }
    out
}

// ── Branch-aware reference checks ───────────────────────────────────────────

/// Loads entity ids created earlier on a non-main branch (`rdf:type` subjects).
///
/// Returns `Ok(None)` for the `main` branch so callers keep the main-state
/// path unchanged. Versioning failures propagate (fail closed) for non-main
/// branches.
pub async fn load_branch_entity_ids(
    versioning: &VersioningClient,
    ontology_id: &str,
    branch: &str,
) -> Result<Option<HashSet<String>>, String> {
    if branch == "main" {
        return Ok(None);
    }
    let ids = versioning
        .branch_created_entity_ids(ontology_id, branch)
        .await?;
    Ok(Some(ids))
}

/// Reports whether `target_id` exists on the branch (created by an earlier
/// commit in the same branch) or in the main materialized state.
///
/// The branch lookup runs first and fails closed on versioning errors. For the
/// `main` branch only `check_main` is evaluated.
pub async fn target_exists_in_branch<F, Fut>(
    versioning: &VersioningClient,
    ontology_id: &str,
    branch: &str,
    target_id: &str,
    check_main: F,
) -> Result<bool, String>
where
    F: FnOnce() -> Fut,
    Fut: Future<Output = Result<bool, String>>,
{
    if let Some(branch_ids) = load_branch_entity_ids(versioning, ontology_id, branch).await? {
        if branch_ids.contains(target_id) {
            return Ok(true);
        }
    }
    check_main().await
}

// ── Commit recording ────────────────────────────────────────────────────────

/// Attaches `x-commit-id` to a mutation response.
pub fn attach_commit_header(
    mut response: axum::response::Response,
    commit_id: &str,
) -> axum::response::Response {
    if let Ok(value) = axum::http::HeaderValue::from_str(commit_id) {
        response.headers_mut().insert("x-commit-id", value);
    }
    response
}

/// Records one commit through versioning-service. Fails when versioning is
/// unavailable: callers must not mutate Neo4j directly on error.
pub async fn record_commit(
    versioning: &VersioningClient,
    ontology_id: &str,
    params: &MutationParams,
    operation: &str,
    subject: &str,
    delta: &CommitDelta,
) -> Result<String, String> {
    let branch = params.branch_name();
    let message = format!("{operation} {subject}");
    debug!(
        ontology_id,
        branch = %branch,
        operation,
        added = delta.added_triples.len(),
        removed = delta.removed_triples.len(),
        "Recording ontology mutation commit"
    );
    let delta_value: Value = serde_json::to_value(delta)
        .map_err(|e| format!("failed to serialize commit delta: {e}"))?;
    match versioning
        .record_commit(
            ontology_id,
            &branch,
            params.author_id(),
            params.author_name(),
            &message,
            delta_value,
        )
        .await
    {
        Ok(commit) => {
            info!(
                ontology_id,
                branch = %commit.branch_name,
                commit_id = %commit.commit_id,
                operation,
                "Ontology mutation commit recorded; Neo4j materialization deferred to merge/checkout"
            );
            Ok(commit.commit_id)
        }
        Err(error) => {
            warn!(ontology_id, branch = %branch, operation, error = %error, "Versioning commit failed");
            Err(error)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn should_build_class_triples_with_parents_and_comment() {
        let triples = class_triples("Person", "Person", Some("A human"), &["Agent".to_string()]);
        assert!(triples.contains(&TripleRef::new("Person", RDF_TYPE, OWL_CLASS)));
        assert!(triples.contains(&TripleRef::new("Person", RDFS_LABEL, "Person")));
        assert!(triples.contains(&TripleRef::new("Person", RDFS_COMMENT, "A human")));
        assert!(triples.contains(&TripleRef::new("Person", RDFS_SUBCLASS_OF, "Agent")));
    }

    #[test]
    fn should_deduplicate_added_triples_in_delta() {
        let mut delta = CommitDelta::default();
        let t = TripleRef::new("i1", RDF_TYPE, "Person");
        delta.add(t.clone());
        delta.add(t);
        assert_eq!(delta.added_triples.len(), 1);
        assert!(!delta.is_empty());
    }

    #[test]
    fn should_not_call_neo4j_writes_from_http_mutation_handlers() {
        // given: the source of every HTTP mutation handler
        let individuals = include_str!("individuals.rs");
        let classes = include_str!("classes.rs");
        let properties = include_str!("properties.rs");
        let import_handler = include_str!("handlers/import_handler.rs");

        // then: no handler invokes repository write methods directly
        for (name, source) in [
            ("individuals", individuals),
            ("classes", classes),
            ("properties", properties),
        ] {
            assert!(
                !source.contains("repo.create("),
                "{name} handler must not call repo.create"
            );
            assert!(
                !source.contains("repo.update("),
                "{name} handler must not call repo.update"
            );
            assert!(
                !source.contains("repo.delete("),
                "{name} handler must not call repo.delete"
            );
        }
        assert!(
            !import_handler.contains("import_with_strategy("),
            "import handler must not apply Neo4j mutations directly"
        );
        assert!(
            !import_handler.contains("clear_ontology("),
            "import handler must not clear Neo4j directly"
        );
        assert!(
            import_handler.contains("build_import_delta("),
            "import handler must use the commit delta builder"
        );
    }

    #[test]
    fn should_record_one_commit_per_bulk_operation() {
        let source = include_str!("individuals.rs");
        let bulk_edit = source
            .split("pub async fn bulk_edit_individuals_handler")
            .nth(1)
            .and_then(|s| {
                s.split("pub async fn bulk_delete_individuals_handler")
                    .next()
            })
            .expect("bulk edit handler present");
        let bulk_delete = source
            .split("pub async fn bulk_delete_individuals_handler")
            .nth(1)
            .and_then(|s| s.split("// ── Tests").next())
            .expect("bulk delete handler present");
        assert_eq!(
            bulk_edit.matches("record_abox_commit(").count(),
            1,
            "bulk edit must create exactly one commit"
        );
        assert_eq!(
            bulk_delete.matches("record_abox_commit(").count(),
            1,
            "bulk delete must create exactly one commit"
        );
    }

    #[tokio::test]
    async fn should_fail_when_versioning_service_is_unavailable() {
        // given: a versioning endpoint that rejects commits
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let app = axum::Router::new()
            .route(
                "/api/v1/versioning/branches",
                axum::routing::post(|| async {
                    axum::Json(serde_json::json!({"id": "11111111-1111-1111-1111-111111111111"}))
                }),
            )
            .route(
                "/api/v1/versioning/commits",
                axum::routing::post(|| async {
                    (axum::http::StatusCode::INTERNAL_SERVER_ERROR, "boom")
                }),
            );
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });

        // when: the mutation tries to record a commit
        let client = VersioningClient::with_base_url(format!("http://{addr}"));
        let mut delta = CommitDelta::default();
        delta.add(TripleRef::new("i1", RDF_TYPE, "Person"));
        let result = record_commit(
            &client,
            "ontology-1",
            &MutationParams::default(),
            "Individual created:",
            "Alice",
            &delta,
        )
        .await;

        // then: the operation is rejected so the handler returns 503 without touching Neo4j
        assert!(result.is_err());
    }

    async fn spawn_refs_mock(
        list_status: axum::http::StatusCode,
        commit_ids: Vec<&'static str>,
        entity_ids: Vec<&'static str>,
    ) -> (
        VersioningClient,
        std::sync::Arc<std::sync::atomic::AtomicUsize>,
    ) {
        use axum::{
            extract::{Path, Query},
            http::StatusCode,
            routing::get,
            Json, Router,
        };
        use std::collections::HashMap;
        use std::sync::atomic::AtomicUsize;

        let calls = std::sync::Arc::new(AtomicUsize::new(0));
        let calls_clone = calls.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(move || {
                    let calls = calls_clone.clone();
                    async move {
                        calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                        if list_status.is_success() {
                            Json(serde_json::json!({
                                "items": [{"id": "br-agent", "name": "branches/agent-x/draft"}],
                                "total": 1
                            }))
                        } else {
                            Json(serde_json::json!({"error": "boom"}))
                        }
                    }
                }),
            )
            .route(
                "/api/v1/projects/:pid/repository/commits",
                get(move |Query(_params): Query<HashMap<String, String>>| {
                    let items: Vec<Value> = commit_ids
                        .iter()
                        .map(|id| serde_json::json!({"id": id}))
                        .collect();
                    let total = items.len();
                    async move {
                        Json(serde_json::json!({
                            "items": items,
                            "total": total,
                            "page": 0,
                            "per_page": 100
                        }))
                    }
                }),
            )
            .route(
                "/api/v1/versioning/commits/:id/delta",
                get(move |Path(_id): Path<String>| {
                    let triples: Vec<Value> = entity_ids
                        .iter()
                        .map(|entity| {
                            serde_json::json!({"s": entity, "p": "rdf:type", "o": "owl:Class"})
                        })
                        .collect();
                    async move { Json(serde_json::json!({"added_preview": triples})) }
                }),
            );
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        let _ = StatusCode::OK;
        (
            VersioningClient::with_base_url(format!("http://{addr}")),
            calls,
        )
    }

    /// Validates: REQ-FR-agent.assist.propose-changes
    #[tokio::test]
    async fn should_resolve_target_created_on_branch_when_main_lacks_it() {
        // given: a branch whose commits created the Person class
        let (client, _) =
            spawn_refs_mock(axum::http::StatusCode::OK, vec!["c1"], vec!["Person"]).await;

        // when: target existence is checked for the branch
        let exists = target_exists_in_branch(
            &client,
            "33333333-3333-3333-3333-333333333333",
            "branches/agent-x/draft",
            "Person",
            || async { Ok(false) },
        )
        .await
        .expect("branch target lookup should succeed");

        // then: the branch-created entity satisfies the reference check
        assert!(
            exists,
            "Person created on the branch must count as existing"
        );
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_fall_back_to_main_check_when_branch_does_not_contain_target() {
        // given: a branch with no matching created entity
        let (client, _) = spawn_refs_mock(axum::http::StatusCode::OK, vec![], vec![]).await;

        // when: target existence is checked with a main-state hit
        let exists = target_exists_in_branch(
            &client,
            "33333333-3333-3333-3333-333333333333",
            "branches/agent-x/draft",
            "Person",
            || async { Ok(true) },
        )
        .await
        .expect("branch target lookup should succeed");

        // then: the main-state check is honored
        assert!(exists);
    }

    /// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
    #[tokio::test]
    async fn should_fail_closed_when_branch_lookup_fails_for_target_check() {
        // given: a versioning service whose branch list fails
        let (client, _) = spawn_refs_mock(
            axum::http::StatusCode::INTERNAL_SERVER_ERROR,
            vec![],
            vec![],
        )
        .await;
        let main_checked = std::sync::Arc::new(std::sync::atomic::AtomicBool::new(false));
        let main_checked_clone = main_checked.clone();

        // when: target existence is checked on a non-main branch
        let result = target_exists_in_branch(
            &client,
            "33333333-3333-3333-3333-333333333333",
            "branches/agent-x/draft",
            "Person",
            || {
                let main_checked = main_checked_clone.clone();
                async move {
                    main_checked.store(true, std::sync::atomic::Ordering::SeqCst);
                    Ok(false)
                }
            },
        )
        .await;

        // then: the lookup failure fails closed without consulting main
        assert!(result.is_err());
        assert!(
            !main_checked.load(std::sync::atomic::Ordering::SeqCst),
            "main check must not run when branch lookup fails"
        );
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_use_main_check_only_when_branch_is_main() {
        // given: a versioning client pointing at an unreachable port
        let client = VersioningClient::with_base_url("http://127.0.0.1:1");

        // when: target existence is checked on main
        let exists = target_exists_in_branch(
            &client,
            "33333333-3333-3333-3333-333333333333",
            "main",
            "Person",
            || async { Ok(true) },
        )
        .await
        .expect("main check should not touch versioning");

        // then: only the main-state check is used
        assert!(exists);
    }
}
