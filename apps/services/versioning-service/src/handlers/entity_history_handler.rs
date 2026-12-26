//! Entity-scoped history and blame handlers.
//!
//! Backs:
//!   GET /api/v1/projects/{pid}/repository/entities/{entityId}/history
//!   GET /api/v1/projects/{pid}/repository/entities/{entityId}/blame
//!
//! History returns the commits touching an entity with entity-level changes
//! derived from each commit delta. Blame attributes the entity's currently
//! active axioms (subject triples) to the commit that last introduced them.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::{
    extract::{Path, Query, State},
    Json,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::error::VersionError;
use crate::models::{Commit, CommitDelta, TripleRef};
use crate::repositories::{CommitRepository, CommitRepositoryTrait};
use crate::services::semantic_diff::{compute_semantic_diff, EntityType};
use crate::AppState;

#[derive(Debug, Default, Deserialize)]
pub struct EntityHistoryQuery {
    #[serde(rename = "ref")]
    pub ref_name: Option<String>,
}

#[derive(Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct EntityHistoryChange {
    pub entity_id: String,
    pub entity_type: String,
    pub entity_label: String,
    pub change_type: String,
    pub field: String,
    pub old_value: Option<String>,
    pub new_value: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EntityHistoryEntry {
    pub commit_id: String,
    pub author_name: String,
    pub message: String,
    pub created_at: DateTime<Utc>,
    pub change_type: String,
    pub changes: Vec<EntityHistoryChange>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct EntityBlameEntry {
    pub entity_id: String,
    pub axiom_id: String,
    pub commit_id: String,
    pub author_name: String,
    pub message: String,
    pub created_at: DateTime<Utc>,
}

fn repo_from_state(
    state: &AppState,
) -> Result<Arc<dyn CommitRepositoryTrait + Send + Sync>, VersionError> {
    if let Some(repo) = &state.commit_repo {
        return Ok(Arc::clone(repo));
    }
    match &state.pg {
        Some(pool) => Ok(Arc::new(CommitRepository::new(pool.pool().clone()))),
        None => Err(VersionError::PgNotConfigured),
    }
}

fn parse_project_id(raw: &str) -> Result<Uuid, VersionError> {
    Uuid::parse_str(raw)
        .map_err(|_| VersionError::InvalidRequest(format!("invalid project id: {raw}")))
}

/// Matches a local entity id against a triple term, tolerating full IRIs.
pub fn term_matches_entity(term: &str, entity_id: &str) -> bool {
    if term == entity_id {
        return true;
    }
    ["#", "/", ":"]
        .iter()
        .any(|separator| term.ends_with(&format!("{separator}{entity_id}")))
}

fn entity_type_label(entity_type: &EntityType) -> &'static str {
    match entity_type {
        EntityType::Class => "class",
        EntityType::Property => "property",
        EntityType::Individual => "individual",
    }
}

fn entry_label(triples: &[TripleRef], entity_id: &str) -> String {
    triples
        .iter()
        .find(|triple| triple.p == "rdfs:label")
        .map(|triple| triple.o.clone())
        .unwrap_or_else(|| entity_id.to_string())
}

fn expand_changes(
    entity_id: &str,
    entity_type: &EntityType,
    before: &[TripleRef],
    after: &[TripleRef],
) -> Vec<EntityHistoryChange> {
    let mut old_by_predicate: HashMap<&str, &str> = HashMap::new();
    for triple in before {
        old_by_predicate.insert(triple.p.as_str(), triple.o.as_str());
    }
    let mut new_by_predicate: HashMap<&str, &str> = HashMap::new();
    for triple in after {
        new_by_predicate.insert(triple.p.as_str(), triple.o.as_str());
    }
    let mut predicates: Vec<&str> = Vec::new();
    for triple in after.iter().chain(before.iter()) {
        if !predicates.contains(&triple.p.as_str()) {
            predicates.push(triple.p.as_str());
        }
    }
    let label = entry_label(if after.is_empty() { before } else { after }, entity_id);
    predicates
        .into_iter()
        .filter_map(|predicate| {
            let old_value = old_by_predicate.get(predicate).map(|v| (*v).to_string());
            let new_value = new_by_predicate.get(predicate).map(|v| (*v).to_string());
            if old_value == new_value {
                return None;
            }
            let change_type = match (&old_value, &new_value) {
                (None, Some(_)) => "added",
                (Some(_), None) => "removed",
                _ => "modified",
            };
            Some(EntityHistoryChange {
                entity_id: entity_id.to_string(),
                entity_type: entity_type_label(entity_type).to_string(),
                entity_label: label.clone(),
                change_type: change_type.to_string(),
                field: predicate.to_string(),
                old_value,
                new_value,
            })
        })
        .collect()
}

fn incoming_changes(entity_id: &str, delta: &CommitDelta) -> Vec<EntityHistoryChange> {
    let mut changes = Vec::new();
    for triple in &delta.added_triples {
        if term_matches_entity(&triple.o, entity_id) && !term_matches_entity(&triple.s, entity_id) {
            changes.push(EntityHistoryChange {
                entity_id: entity_id.to_string(),
                entity_type: "entity".to_string(),
                entity_label: entity_id.to_string(),
                change_type: "added".to_string(),
                field: triple.p.clone(),
                old_value: None,
                new_value: Some(triple.s.clone()),
            });
        }
    }
    for triple in &delta.removed_triples {
        if term_matches_entity(&triple.o, entity_id) && !term_matches_entity(&triple.s, entity_id) {
            changes.push(EntityHistoryChange {
                entity_id: entity_id.to_string(),
                entity_type: "entity".to_string(),
                entity_label: entity_id.to_string(),
                change_type: "removed".to_string(),
                field: triple.p.clone(),
                old_value: Some(triple.s.clone()),
                new_value: None,
            });
        }
    }
    for modified in &delta.modified_triples {
        if term_matches_entity(&modified.new_o, entity_id)
            && !term_matches_entity(&modified.s, entity_id)
        {
            changes.push(EntityHistoryChange {
                entity_id: entity_id.to_string(),
                entity_type: "entity".to_string(),
                entity_label: entity_id.to_string(),
                change_type: "modified".to_string(),
                field: modified.p.clone(),
                old_value: Some(modified.old_o.clone()),
                new_value: Some(modified.new_o.clone()),
            });
        }
    }
    changes
}

/// Builds history entries from commits (newest-first) for one entity.
pub fn build_entity_history(commits: &[Commit], entity_id: &str) -> Vec<EntityHistoryEntry> {
    let mut entries = Vec::new();
    for commit in commits {
        let diff = compute_semantic_diff(&commit.delta);
        let mut changes = Vec::new();
        for entry in &diff.entries {
            let subject_matches = term_matches_entity(&entry.entity_id, entity_id);
            let object_matches = entry
                .before
                .iter()
                .chain(entry.after.iter())
                .any(|triple| term_matches_entity(&triple.o, entity_id));
            if !subject_matches && !object_matches {
                continue;
            }
            let target_id = if subject_matches {
                entry.entity_id.as_str()
            } else {
                entity_id
            };
            changes.extend(expand_changes(
                target_id,
                &entry.entity_type,
                &entry.before,
                &entry.after,
            ));
        }
        changes.extend(incoming_changes(entity_id, &commit.delta));
        if changes.is_empty() {
            continue;
        }
        let aggregate_type = if changes.iter().all(|c| c.change_type == "added") {
            "added"
        } else if changes.iter().all(|c| c.change_type == "removed") {
            "removed"
        } else {
            "modified"
        };
        entries.push(EntityHistoryEntry {
            commit_id: commit.id.to_string(),
            author_name: commit.author_name.clone(),
            message: commit.message.clone(),
            created_at: commit.created_at,
            change_type: aggregate_type.to_string(),
            changes,
        });
    }
    entries
}

fn triple_key(triple: &TripleRef) -> (String, String, String) {
    (triple.s.clone(), triple.p.clone(), triple.o.clone())
}

/// Attributes active subject triples of the entity to their latest commit.
pub fn build_entity_blame(commits: &[Commit], entity_id: &str) -> Vec<EntityBlameEntry> {
    let mut seen: HashSet<(String, String, String)> = HashSet::new();
    let mut inactive: HashSet<(String, String, String)> = HashSet::new();
    let mut entries: Vec<EntityBlameEntry> = Vec::new();

    for commit in commits {
        for triple in &commit.delta.added_triples {
            if !term_matches_entity(&triple.s, entity_id) {
                continue;
            }
            let key = triple_key(triple);
            if seen.contains(&key) || inactive.contains(&key) {
                continue;
            }
            seen.insert(key.clone());
            entries.push(EntityBlameEntry {
                entity_id: entity_id.to_string(),
                axiom_id: format!("{}|{}|{}", key.0, key.1, key.2),
                commit_id: commit.id.to_string(),
                author_name: commit.author_name.clone(),
                message: commit.message.clone(),
                created_at: commit.created_at,
            });
        }
        for triple in &commit.delta.removed_triples {
            if term_matches_entity(&triple.s, entity_id) {
                inactive.insert(triple_key(triple));
            }
        }
        for modified in &commit.delta.modified_triples {
            if !term_matches_entity(&modified.s, entity_id) {
                continue;
            }
            let old_key = (
                modified.s.clone(),
                modified.p.clone(),
                modified.old_o.clone(),
            );
            inactive.insert(old_key);
            let new_key = (
                modified.s.clone(),
                modified.p.clone(),
                modified.new_o.clone(),
            );
            if seen.contains(&new_key) || inactive.contains(&new_key) {
                continue;
            }
            seen.insert(new_key.clone());
            entries.push(EntityBlameEntry {
                entity_id: entity_id.to_string(),
                axiom_id: format!("{}|{}|{}", new_key.0, new_key.1, new_key.2),
                commit_id: commit.id.to_string(),
                author_name: commit.author_name.clone(),
                message: commit.message.clone(),
                created_at: commit.created_at,
            });
        }
    }
    entries
}

/// GET /api/v1/projects/{pid}/repository/entities/{entityId}/history
pub async fn get_entity_history_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, entity_id)): Path<(String, String)>,
    Query(query): Query<EntityHistoryQuery>,
) -> Result<Json<Vec<EntityHistoryEntry>>, VersionError> {
    let ontology_id = parse_project_id(&project_id)?;
    let repo = repo_from_state(&state)?;
    let commits = repo
        .list_entity_commits(ontology_id, &entity_id, query.ref_name.as_deref())
        .await?;
    Ok(Json(build_entity_history(&commits, &entity_id)))
}

/// GET /api/v1/projects/{pid}/repository/entities/{entityId}/blame
pub async fn get_entity_blame_handler(
    State(state): State<Arc<AppState>>,
    Path((project_id, entity_id)): Path<(String, String)>,
    Query(query): Query<EntityHistoryQuery>,
) -> Result<Json<Vec<EntityBlameEntry>>, VersionError> {
    let ontology_id = parse_project_id(&project_id)?;
    let repo = repo_from_state(&state)?;
    let commits = repo
        .list_entity_commits(ontology_id, &entity_id, query.ref_name.as_deref())
        .await?;
    Ok(Json(build_entity_blame(&commits, &entity_id)))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{CommitDelta, ModifiedTriple};

    fn commit(id: Uuid, message: &str, delta: CommitDelta) -> Commit {
        Commit {
            id,
            branch_id: Uuid::new_v4(),
            parent_commit_id: None,
            message: message.to_string(),
            author_id: "alice".to_string(),
            author_name: "Alice".to_string(),
            delta,
            created_at: Utc::now(),
        }
    }

    fn triple(s: &str, p: &str, o: &str) -> TripleRef {
        TripleRef {
            s: s.to_string(),
            p: p.to_string(),
            o: o.to_string(),
        }
    }

    #[test]
    fn should_match_local_ids_and_full_iris() {
        assert!(term_matches_entity("Employee", "Employee"));
        assert!(term_matches_entity(
            "http://example.org/onto#Employee",
            "Employee"
        ));
        assert!(term_matches_entity(
            "http://example.org/onto/Employee",
            "Employee"
        ));
        assert!(term_matches_entity("ex:Employee", "Employee"));
        assert!(!term_matches_entity("EmployeeRecord", "Employee"));
    }

    #[test]
    fn should_build_history_for_entity_commits_only() {
        let first = commit(
            Uuid::new_v4(),
            "Add Employee",
            CommitDelta {
                added_triples: vec![
                    triple("Employee", "rdf:type", "owl:Class"),
                    triple("Employee", "rdfs:label", "Employee"),
                    triple("Position", "rdfs:label", "Position"),
                ],
                ..Default::default()
            },
        );
        let second = commit(
            Uuid::new_v4(),
            "Update label",
            CommitDelta {
                modified_triples: vec![ModifiedTriple {
                    s: "Employee".to_string(),
                    p: "rdfs:label".to_string(),
                    old_o: "Employee".to_string(),
                    new_o: "Сотрудник".to_string(),
                }],
                ..Default::default()
            },
        );
        let history = build_entity_history(&[second.clone(), first.clone()], "Employee");
        assert_eq!(history.len(), 2);
        assert_eq!(history[0].message, "Update label");
        assert_eq!(history[0].change_type, "modified");
        assert!(history[0]
            .changes
            .iter()
            .any(|c| c.field == "rdfs:label" && c.new_value.as_deref() == Some("Сотрудник")));
        assert_eq!(history[1].message, "Add Employee");
        assert_eq!(history[1].change_type, "added");
    }

    #[test]
    fn should_attribute_active_axioms_to_latest_commit() {
        let first_id = Uuid::new_v4();
        let second_id = Uuid::new_v4();
        let first = commit(
            first_id,
            "Add Employee",
            CommitDelta {
                added_triples: vec![
                    triple("Employee", "rdf:type", "owl:Class"),
                    triple("Employee", "rdfs:label", "Employee"),
                ],
                ..Default::default()
            },
        );
        let second = commit(
            second_id,
            "Rename Employee",
            CommitDelta {
                modified_triples: vec![ModifiedTriple {
                    s: "Employee".to_string(),
                    p: "rdfs:label".to_string(),
                    old_o: "Employee".to_string(),
                    new_o: "Сотрудник".to_string(),
                }],
                ..Default::default()
            },
        );
        let blame = build_entity_blame(&[second, first], "Employee");
        assert_eq!(blame.len(), 2);
        let type_entry = blame
            .iter()
            .find(|entry| entry.axiom_id == "Employee|rdf:type|owl:Class")
            .expect("type axiom blame");
        assert_eq!(type_entry.commit_id, first_id.to_string());
        let label_entry = blame
            .iter()
            .find(|entry| entry.axiom_id == "Employee|rdfs:label|Сотрудник")
            .expect("renamed label blame");
        assert_eq!(label_entry.commit_id, second_id.to_string());
        assert!(!blame
            .iter()
            .any(|entry| entry.axiom_id.ends_with("|Employee")));
    }

    #[test]
    fn should_ignore_removed_axioms_in_blame() {
        let first = commit(
            Uuid::new_v4(),
            "Add",
            CommitDelta {
                added_triples: vec![triple("Employee", "rdfs:comment", "Old")],
                ..Default::default()
            },
        );
        let second = commit(
            Uuid::new_v4(),
            "Remove comment",
            CommitDelta {
                removed_triples: vec![triple("Employee", "rdfs:comment", "Old")],
                ..Default::default()
            },
        );
        let blame = build_entity_blame(&[second, first], "Employee");
        assert!(blame.is_empty());
    }
}
