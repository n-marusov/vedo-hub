//! HTTP client for the versioning service used by ontology write handlers.
//!
//! Every ABox mutation records a commit through the versioning service so the
//! write path follows branch → commit → Merge Request → merge instead of
//! living only in Neo4j (ADR-DES.API.write-path-invariant).

use reqwest::Client;
use serde_json::{json, Value};
use std::collections::HashSet;
use std::time::Duration;
use tracing::{debug, warn};
use uuid::Uuid;

/// Maximum commit pages scanned when collecting branch-created entity ids.
const MAX_COMMIT_PAGES: u64 = 1000;
/// Page size used when scanning branch commits.
const COMMIT_PAGE_SIZE: u64 = 100;
/// RDF type predicate used to extract created entity subjects.
const RDF_TYPE_PREDICATE: &str = "rdf:type";

/// Result of recording a commit.
#[derive(Debug, Clone)]
pub struct RecordedCommit {
    pub commit_id: String,
    pub branch_name: String,
}

/// Thin client around the versioning service REST API.
#[derive(Debug, Clone)]
pub struct VersioningClient {
    client: Client,
    base_url: String,
}

impl VersioningClient {
    pub fn new() -> Self {
        let base_url = std::env::var("VERSIONING_SERVICE_URL")
            .unwrap_or_else(|_| "http://versioning-service:8083".to_string());
        Self::with_base_url(base_url)
    }

    /// Creates a client targeting an explicit versioning-service base URL.
    pub fn with_base_url(base_url: impl Into<String>) -> Self {
        let base_url = base_url.into();
        Self {
            client: Client::builder()
                .timeout(Duration::from_secs(10))
                .build()
                .unwrap_or_else(|_| Client::new()),
            base_url: base_url.trim_end_matches('/').to_string(),
        }
    }

    /// Records a commit on `branch_name` for `ontology_id`.
    ///
    /// Creates the branch when it does not exist yet. Returns an error when
    /// the versioning service rejects the request; callers decide whether to
    /// degrade (with a WARN) or fail.
    pub async fn record_commit(
        &self,
        ontology_id: &str,
        branch_name: &str,
        author_id: &str,
        author_name: &str,
        message: &str,
        delta: Value,
    ) -> Result<RecordedCommit, String> {
        let branch_id = self.ensure_branch(ontology_id, branch_name).await?;
        let body = json!({
            "branch_id": branch_id,
            "message": message,
            "author_id": author_id,
            "author_name": author_name,
            "delta": delta,
        });
        let resp = self
            .client
            .post(format!("{}/api/v1/versioning/commits", self.base_url))
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("versioning commit request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "versioning commit rejected with status {}",
                resp.status()
            ));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("invalid versioning commit response: {e}"))?;
        let commit_id = payload
            .get("id")
            .and_then(Value::as_str)
            .map(ToString::to_string)
            .ok_or_else(|| "versioning response missing commit id".to_string())?;
        debug!(ontology_id, branch_name, commit_id = %commit_id, "Recorded ABox commit");
        Ok(RecordedCommit {
            commit_id,
            branch_name: branch_name.to_string(),
        })
    }

    /// Resolves a branch name to its id through the project-scoped branch list.
    ///
    /// Slash-containing names (`branches/{client}/*`) are matched by name and
    /// are never sent as a raw URL path segment. Returns `Ok(None)` when the
    /// branch is absent from the list; transport/HTTP failures return `Err`.
    pub async fn resolve_branch_id(
        &self,
        ontology_id: &str,
        branch_name: &str,
    ) -> Result<Option<String>, String> {
        let url = format!(
            "{}/api/v1/projects/{}/repository/branches",
            self.base_url, ontology_id
        );
        let resp = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("versioning branch list request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "versioning branch list rejected with status {}",
                resp.status()
            ));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("invalid versioning branch list response: {e}"))?;
        let items = payload
            .get("items")
            .and_then(Value::as_array)
            .ok_or_else(|| "versioning branch list response missing items".to_string())?;
        let found = items
            .iter()
            .find(|branch| branch.get("name").and_then(Value::as_str) == Some(branch_name))
            .and_then(|branch| branch.get("id").and_then(Value::as_str))
            .map(ToString::to_string);
        debug!(
            ontology_id,
            branch = branch_name,
            branch_id = found.as_deref().unwrap_or(""),
            found = found.is_some(),
            "versioning.branch.resolve"
        );
        Ok(found)
    }

    async fn ensure_branch(&self, ontology_id: &str, branch_name: &str) -> Result<String, String> {
        // 1) Resolve through the project branch list (handles slash names).
        match self.resolve_branch_id(ontology_id, branch_name).await {
            Ok(Some(branch_id)) => return Ok(branch_id),
            Ok(None) => {}
            Err(error) => {
                warn!(
                    ontology_id,
                    branch = branch_name,
                    error = %error,
                    "versioning.branch.resolve_failed"
                );
                // Non-main branches must fail closed when the lookup is broken.
                if branch_name != "main" {
                    return Err(error);
                }
            }
        }

        // 2) Create the branch when missing (legacy endpoint accepts ontology_id UUID).
        if let Ok(ontology_uuid) = Uuid::parse_str(ontology_id) {
            let body = json!({ "name": branch_name, "ontology_id": ontology_uuid });
            match self
                .client
                .post(format!("{}/api/v1/versioning/branches", self.base_url))
                .json(&body)
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => {
                    if let Ok(payload) = resp.json::<Value>().await {
                        if let Some(id) = payload.get("id").and_then(Value::as_str) {
                            return Ok(id.to_string());
                        }
                    }
                }
                Ok(resp) => warn!(
                    ontology_id,
                    branch = branch_name,
                    status = %resp.status(),
                    "Versioning branch creation failed"
                ),
                Err(error) => warn!(
                    ontology_id,
                    branch = branch_name,
                    error = %error,
                    "Versioning branch creation request failed"
                ),
            }
        }

        // 3) Legacy fallback lookup for non-slash names (e.g. `main`) when the
        //    project id is not a UUID (integration fixtures) or creation lost a race.
        if !branch_name.contains('/') {
            let lookup = format!(
                "{}/api/v1/projects/{}/repository/branches/{}",
                self.base_url, ontology_id, branch_name
            );
            let resp = self
                .client
                .get(&lookup)
                .send()
                .await
                .map_err(|e| format!("versioning branch lookup failed: {e}"))?;
            if !resp.status().is_success() {
                warn!(ontology_id, branch_name, status = %resp.status(), "Versioning branch lookup failed");
                return Err(format!(
                    "versioning branch {branch_name} not found (status {})",
                    resp.status()
                ));
            }
            let payload: Value = resp
                .json()
                .await
                .map_err(|e| format!("invalid versioning branch response: {e}"))?;
            return payload
                .get("id")
                .and_then(Value::as_str)
                .map(ToString::to_string)
                .ok_or_else(|| "versioning branch response missing id".to_string());
        }

        Err(format!(
            "versioning branch {branch_name} not found and could not be created"
        ))
    }

    /// Loads entity ids created by commits on `branch_name` (subjects of
    /// `rdf:type` triples added on the branch). Fails closed on any versioning
    /// transport/HTTP error so callers never silently validate against main.
    pub async fn branch_created_entity_ids(
        &self,
        ontology_id: &str,
        branch_name: &str,
    ) -> Result<HashSet<String>, String> {
        match self
            .load_branch_created_entity_ids(ontology_id, branch_name)
            .await
        {
            Ok(ids) => Ok(ids),
            Err(error) => {
                warn!(
                    ontology_id,
                    branch = branch_name,
                    error = %error,
                    "versioning.branch_refs.failed"
                );
                Err(error)
            }
        }
    }

    async fn load_branch_created_entity_ids(
        &self,
        ontology_id: &str,
        branch_name: &str,
    ) -> Result<HashSet<String>, String> {
        let Some(branch_id) = self.resolve_branch_id(ontology_id, branch_name).await? else {
            debug!(
                ontology_id,
                branch = branch_name,
                commit_count = 0,
                id_count = 0,
                "versioning.branch_refs.loaded"
            );
            return Ok(HashSet::new());
        };

        let mut ids = HashSet::new();
        let mut commit_count = 0usize;
        let mut fetched: u64 = 0;
        let mut page: u64 = 0;
        loop {
            let url = format!(
                "{}/api/v1/projects/{}/repository/commits?branch_id={}&page={}&per_page={}&include_delta=true",
                self.base_url, ontology_id, branch_id, page, COMMIT_PAGE_SIZE
            );
            let resp = self
                .client
                .get(&url)
                .send()
                .await
                .map_err(|e| format!("versioning commit list request failed: {e}"))?;
            if !resp.status().is_success() {
                return Err(format!(
                    "versioning commit list rejected with status {}",
                    resp.status()
                ));
            }
            let payload: Value = resp
                .json()
                .await
                .map_err(|e| format!("invalid versioning commit list response: {e}"))?;
            let items = payload
                .get("items")
                .and_then(Value::as_array)
                .cloned()
                .unwrap_or_default();
            let total = payload
                .get("total")
                .and_then(Value::as_u64)
                .unwrap_or(items.len() as u64);

            for item in &items {
                let Some(commit_id) = item.get("id").and_then(Value::as_str) else {
                    continue;
                };
                commit_count += 1;
                let triples = self.commit_added_triples(commit_id, item).await?;
                for triple in triples {
                    if triple.get("p").and_then(Value::as_str) != Some(RDF_TYPE_PREDICATE) {
                        continue;
                    }
                    if let Some(subject) = triple.get("s").and_then(Value::as_str) {
                        ids.insert(subject.to_string());
                    }
                }
            }

            fetched += items.len() as u64;
            if items.is_empty() || fetched >= total {
                break;
            }
            page += 1;
            if page > MAX_COMMIT_PAGES {
                return Err("versioning commit pagination exceeded limit".to_string());
            }
        }

        debug!(
            ontology_id,
            branch = branch_name,
            commit_count,
            id_count = ids.len(),
            "versioning.branch_refs.loaded"
        );
        Ok(ids)
    }

    async fn commit_added_triples(
        &self,
        commit_id: &str,
        item: &Value,
    ) -> Result<Vec<Value>, String> {
        if let Some(triples) = item
            .get("delta")
            .and_then(|delta| delta.get("added_triples"))
            .and_then(Value::as_array)
        {
            return Ok(triples.clone());
        }
        if let Some(triples) = item.get("added_triples").and_then(Value::as_array) {
            return Ok(triples.clone());
        }
        let url = format!(
            "{}/api/v1/versioning/commits/{}/delta",
            self.base_url, commit_id
        );
        let resp = self
            .client
            .get(&url)
            .send()
            .await
            .map_err(|e| format!("versioning commit delta request failed: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!(
                "versioning commit delta rejected with status {}",
                resp.status()
            ));
        }
        let payload: Value = resp
            .json()
            .await
            .map_err(|e| format!("invalid versioning commit delta response: {e}"))?;
        if let Some(triples) = payload.get("added_preview").and_then(Value::as_array) {
            return Ok(triples.clone());
        }
        if let Some(triples) = payload.get("added_triples").and_then(Value::as_array) {
            return Ok(triples.clone());
        }
        Ok(Vec::new())
    }
}

impl Default for VersioningClient {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{
        extract::{Path, Query},
        http::StatusCode,
        routing::{get, post},
        Json, Router,
    };
    use std::collections::HashMap;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    async fn spawn_mock(app: Router) -> VersioningClient {
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        tokio::spawn(async move {
            let _ = axum::serve(listener, app).await;
        });
        VersioningClient {
            client: Client::new(),
            base_url: format!("http://{addr}"),
        }
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_record_commit_when_versioning_service_accepts() {
        // given: a mock versioning service with an empty branch list that accepts branch + commit
        let captured = Arc::new(Mutex::new(Vec::<Value>::new()));
        let captured_clone = captured.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async { Json(json!({"items": [], "total": 0})) }),
            )
            .route(
                "/api/v1/versioning/branches",
                post(|| async {
                    Json(json!({"id": "11111111-1111-1111-1111-111111111111", "name": "feature/test"}))
                }),
            )
            .route(
                "/api/v1/versioning/commits",
                post(move |Json(body): Json<Value>| {
                    let captured = captured_clone.clone();
                    async move {
                        captured.lock().unwrap().push(body);
                        Json(json!({"id": "22222222-2222-2222-2222-222222222222"}))
                    }
                }),
            );
        let client = spawn_mock(app).await;

        // when: a commit is recorded for an ontology branch
        let result = client
            .record_commit(
                "33333333-3333-3333-3333-333333333333",
                "feature/test",
                "user-1",
                "User One",
                "ABox edit",
                json!({"added_triples": []}),
            )
            .await;

        // then: the versioning service receives the commit and its id is returned
        let commit = result.expect("commit should succeed");
        assert_eq!(commit.commit_id, "22222222-2222-2222-2222-222222222222");
        let bodies = captured.lock().unwrap();
        assert_eq!(bodies.len(), 1);
        assert_eq!(
            bodies[0]["branch_id"],
            "11111111-1111-1111-1111-111111111111"
        );
        assert_eq!(bodies[0]["message"], "ABox edit");
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_resolve_slash_branch_without_creating_duplicate_when_list_contains_branch() {
        // given: a versioning service whose branch list already contains the slash branch
        let create_calls = Arc::new(AtomicUsize::new(0));
        let create_calls_clone = create_calls.clone();
        let captured = Arc::new(Mutex::new(Vec::<Value>::new()));
        let captured_clone = captured.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async {
                    Json(json!({
                        "items": [{"id": "br-agent", "name": "branches/agent-x/draft"}],
                        "total": 1
                    }))
                }),
            )
            .route(
                "/api/v1/versioning/branches",
                post(move || {
                    let create_calls = create_calls_clone.clone();
                    async move {
                        create_calls.fetch_add(1, Ordering::SeqCst);
                        Json(json!({"id": "should-not-be-used", "name": "duplicate"}))
                    }
                }),
            )
            .route(
                "/api/v1/versioning/commits",
                post(move |Json(body): Json<Value>| {
                    let captured = captured_clone.clone();
                    async move {
                        captured.lock().unwrap().push(body);
                        Json(json!({"id": "commit-1"}))
                    }
                }),
            );
        let client = spawn_mock(app).await;

        // when: a commit is recorded on the slash branch
        let result = client
            .record_commit(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
                "agent-x",
                "Agent X",
                "Class created: Person",
                json!({"added_triples": []}),
            )
            .await;

        // then: the existing branch id is reused and no duplicate branch is created
        assert!(result.is_ok(), "commit should succeed: {result:?}");
        assert_eq!(
            create_calls.load(Ordering::SeqCst),
            0,
            "must not create duplicate branch"
        );
        let bodies = captured.lock().unwrap();
        assert_eq!(bodies.len(), 1);
        assert_eq!(bodies[0]["branch_id"], "br-agent");
    }

    /// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
    #[tokio::test]
    async fn should_fail_closed_when_branch_list_fails_on_non_main_branch() {
        // given: a versioning service whose branch list endpoint fails
        let create_calls = Arc::new(AtomicUsize::new(0));
        let create_calls_clone = create_calls.clone();
        let commit_calls = Arc::new(AtomicUsize::new(0));
        let commit_calls_clone = commit_calls.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async { StatusCode::INTERNAL_SERVER_ERROR }),
            )
            .route(
                "/api/v1/versioning/branches",
                post(move || {
                    let create_calls = create_calls_clone.clone();
                    async move {
                        create_calls.fetch_add(1, Ordering::SeqCst);
                        Json(json!({"id": "branch-1"}))
                    }
                }),
            )
            .route(
                "/api/v1/versioning/commits",
                post(move || {
                    let commit_calls = commit_calls_clone.clone();
                    async move {
                        commit_calls.fetch_add(1, Ordering::SeqCst);
                        Json(json!({"id": "commit-1"}))
                    }
                }),
            );
        let client = spawn_mock(app).await;

        // when: a commit is recorded on a non-main branch
        let result = client
            .record_commit(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
                "agent-x",
                "Agent X",
                "Class created: Person",
                json!({"added_triples": []}),
            )
            .await;

        // then: the lookup failure fails closed without creating a branch or commit
        assert!(result.is_err(), "must fail closed when branch list fails");
        assert_eq!(
            create_calls.load(Ordering::SeqCst),
            0,
            "must not create a branch after failed lookup"
        );
        assert_eq!(
            commit_calls.load(Ordering::SeqCst),
            0,
            "must not record a commit after failed lookup"
        );
    }

    /// Validates: REQ-FR-agent.assist.propose-changes
    #[tokio::test]
    async fn should_load_created_entity_ids_when_branch_commits_paginate() {
        // given: a slash branch with two commits split across pages
        let commit_queries = Arc::new(Mutex::new(Vec::<String>::new()));
        let commit_queries_clone = commit_queries.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async {
                    Json(json!({
                        "items": [{"id": "br-agent", "name": "branches/agent-x/draft"}],
                        "total": 1
                    }))
                }),
            )
            .route(
                "/api/v1/projects/:pid/repository/commits",
                get(move |Query(params): Query<HashMap<String, String>>| {
                    let commit_queries = commit_queries_clone.clone();
                    async move {
                        let page = params.get("page").cloned().unwrap_or_default();
                        commit_queries
                            .lock()
                            .unwrap()
                            .push(format!("{page}:{}", params.get("branch_id").cloned().unwrap_or_default()));
                        if page == "0" {
                            Json(json!({"items": [{"id": "c1"}], "total": 2, "page": 0, "per_page": 100}))
                        } else {
                            Json(json!({"items": [{"id": "c2"}], "total": 2, "page": 1, "per_page": 100}))
                        }
                    }
                }),
            )
            .route(
                "/api/v1/versioning/commits/:id/delta",
                get(|Path(id): Path<String>| async move {
                    if id == "c1" {
                        Json(json!({
                            "added_preview": [
                                {"s": "Person", "p": "rdf:type", "o": "owl:Class"},
                                {"s": "Person", "p": "rdfs:label", "o": "Person"}
                            ]
                        }))
                    } else {
                        Json(json!({
                            "added_preview": [
                                {"s": "Employee", "p": "rdf:type", "o": "owl:Class"}
                            ]
                        }))
                    }
                }),
            );
        let client = spawn_mock(app).await;

        // when: branch entity ids are loaded
        let ids = client
            .branch_created_entity_ids(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
            )
            .await
            .expect("branch ids should load");

        // then: rdf:type subjects from every commit page are collected
        assert!(ids.contains("Person"), "Person must be collected: {ids:?}");
        assert!(
            ids.contains("Employee"),
            "Employee must be collected: {ids:?}"
        );
        assert_eq!(ids.len(), 2);
        let queries = commit_queries.lock().unwrap();
        assert_eq!(
            *queries,
            vec!["0:br-agent".to_string(), "1:br-agent".to_string()]
        );
    }

    /// Validates: REQ-FR-agent.assist.propose-changes
    #[tokio::test]
    async fn should_use_inline_commit_delta_without_extra_delta_requests() {
        // given: a branch commit list that includes full deltas
        let delta_calls = Arc::new(AtomicUsize::new(0));
        let delta_calls_clone = delta_calls.clone();
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async {
                    Json(json!({
                        "items": [{"id": "br-agent", "name": "branches/agent-x/draft"}],
                        "total": 1
                    }))
                }),
            )
            .route(
                "/api/v1/projects/:pid/repository/commits",
                get(|| async {
                    Json(json!({
                        "items": [{
                            "id": "c1",
                            "delta": {
                                "added_triples": [
                                    {"s": "Person", "p": "rdf:type", "o": "owl:Class"}
                                ]
                            }
                        }],
                        "total": 1,
                        "page": 0,
                        "per_page": 100
                    }))
                }),
            )
            .route(
                "/api/v1/versioning/commits/:id/delta",
                get(move || {
                    let delta_calls = delta_calls_clone.clone();
                    async move {
                        delta_calls.fetch_add(1, Ordering::SeqCst);
                        Json(json!({"added_preview": []}))
                    }
                }),
            );
        let client = spawn_mock(app).await;

        // when: branch entity ids are loaded
        let ids = client
            .branch_created_entity_ids(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
            )
            .await
            .expect("branch ids should load");

        // then: the inline delta is used and no per-commit delta request is made
        assert!(ids.contains("Person"), "Person must be collected: {ids:?}");
        assert_eq!(delta_calls.load(Ordering::SeqCst), 0);
    }

    /// Validates: ADR-DES.SECURITY.agent-autonomy-boundary
    #[tokio::test]
    async fn should_fail_closed_when_commit_list_fails_on_non_main_branch() {
        // given: a branch that exists but commit listing fails
        let app = Router::new()
            .route(
                "/api/v1/projects/:pid/repository/branches",
                get(|| async {
                    Json(json!({
                        "items": [{"id": "br-agent", "name": "branches/agent-x/draft"}],
                        "total": 1
                    }))
                }),
            )
            .route(
                "/api/v1/projects/:pid/repository/commits",
                get(|| async { StatusCode::INTERNAL_SERVER_ERROR }),
            );
        let client = spawn_mock(app).await;

        // when: branch entity ids are requested
        let result = client
            .branch_created_entity_ids(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
            )
            .await;

        // then: the failure propagates (fail closed)
        assert!(result.is_err(), "commit list failure must fail closed");
    }

    /// Validates: ADR-DES.API.write-path-invariant
    #[tokio::test]
    async fn should_return_empty_ids_when_branch_not_listed() {
        // given: a versioning service whose branch list is empty
        let app = Router::new().route(
            "/api/v1/projects/:pid/repository/branches",
            get(|| async { Json(json!({"items": [], "total": 0})) }),
        );
        let client = spawn_mock(app).await;

        // when: branch entity ids are requested for a missing branch
        let ids = client
            .branch_created_entity_ids(
                "33333333-3333-3333-3333-333333333333",
                "branches/agent-x/draft",
            )
            .await
            .expect("missing branch yields empty ids");

        // then: no ids are reported
        assert!(ids.is_empty());
    }
}
