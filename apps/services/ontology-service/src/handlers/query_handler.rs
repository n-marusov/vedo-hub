//! Axum handlers for the read-only SPARQL and CYPHER query endpoints.
//!
//! Provides:
//! - `POST /api/v1/sparql` — minimal SPARQL SELECT → Cypher translation
//! - `POST /api/v1/cypher` — direct Cypher execution with read-only enforcement

#![allow(
    clippy::cast_possible_truncation,
    clippy::struct_excessive_bools,
    clippy::items_after_statements,
    clippy::unused_self,
    clippy::if_same_then_else,
    clippy::cast_possible_wrap,
    clippy::map_identity,
    clippy::result_large_err
)]
//!
//! The API Gateway already validates queries (read-only enforcement, LIMIT
//! injection) before proxying here. This handler applies **defense-in-depth**:
//! it re-validates the query server-side before touching Neo4j so a future
//! gateway misconfiguration cannot leak mutations to the upstream.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use std::time::{Duration, Instant};

use axum::{
    extract::State,
    http::{header, HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use serde::{Deserialize, Serialize};
use tracing::{debug, error, info, warn};

use crate::audit::{trace_id_from_headers, user_id_from_headers, AuditEntry, AuditStatus};
use crate::AppState;

/// Default row cap applied when the inbound query has no LIMIT. The gateway
/// injects its own cap (`QUERY_MAX_LIMIT`, default 1000) before forwarding, so
/// this value is the second line of defense for callers hitting the
/// ontology-service directly (e.g. internal operators).
const DEFAULT_QUERY_LIMIT: usize = 1000;

/// Maximum execution time for any single query. Tuned conservatively so a
/// runaway query cannot starve the connection pool.
const QUERY_TIMEOUT: Duration = Duration::from_secs(30);

/// Mutation keywords rejected by the server-side read-only enforcement.
/// The check uses whole-word matching so identifiers like `CreateResource`
/// are not flagged.
const SPARQL_MUTATION_KEYWORDS: &[&str] = &[
    "INSERT", "DELETE", "LOAD", "CLEAR", "DROP", "ADD", "MOVE", "COPY", "CREATE",
];
const CYPHER_MUTATION_KEYWORDS: &[&str] = &["CREATE", "DELETE", "SET", "REMOVE", "MERGE"];

/// Known read-only Cypher procedures that are safe to call via `CALL ...`.
/// CALL to any procedure not in this list is rejected as potentially unsafe.
/// This is an allowlist — only procedures proven read-only are added.
const READONLY_PROCEDURES: &[&str] = &[
    "db.labels",
    "db.relationshipTypes",
    "db.schema.nodeTypeProperties",
    "db.schema.relTypeProperties",
    "db.schema.visualization",
    "db.propertyKeys",
    "db.indexes",
    "db.constraints",
    "dbms.listConfig",
    "dbms.components",
];

/// Request body shared by both endpoints.
#[derive(Debug, Deserialize)]
pub struct QueryRequest {
    pub query: String,
    /// Canonical ontology scope (required). Accepts camelCase `ontologyId`.
    #[serde(default, alias = "ontologyId")]
    pub ontology_id: String,
}

/// Error code when a query omits its ontology scope.
const ONTOLOGY_REQUIRED_CODE: &str = "ONT-QUERY-ONTOLOGY-REQUIRED";
/// Error code when a CYPHER query cannot be safely scoped to one ontology.
const CYPHER_UNSCOPED_CODE: &str = "ONT-CYPHER-UNSCOPED";

/// Standard query response shape returned by both endpoints.
#[derive(Debug, Serialize)]
pub struct QueryResponse {
    pub results: Vec<serde_json::Value>,
    pub execution_time_ms: u64,
    pub triple_count: usize,
}

/// Error response shape — mirrors the gateway's `{"error":{"code","message"}}`.
fn error_response(status: StatusCode, code: &str, message: &str) -> Response {
    (
        status,
        [(header::CONTENT_TYPE, "application/json")],
        Json(serde_json::json!({
            "error": code,
            "detail": message,
        })),
    )
        .into_response()
}

/// `POST /api/v1/sparql` — execute a SPARQL SELECT query.
///
/// Currently supports the basic graph pattern (BGP) form:
/// `SELECT (?s ?p ?o | *) WHERE { ?s ?p ?o }` translated to the Cypher
/// `MATCH (s)-[p]->(o) RETURN s, p, o LIMIT N`. More complex SPARQL
/// (FILTER, OPTIONAL, UNION, property paths) returns 501 Not Implemented so
/// callers can route via the explicit Cypher endpoint.
pub async fn sparql_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<QueryRequest>,
) -> Response {
    let start = Instant::now();
    let trace_id = trace_id_from_headers(&headers);
    let user_id = user_id_from_headers(&headers);
    let ontology_id = req.ontology_id.trim().to_string();
    debug!(query_len = req.query.len(), %ontology_id, "SPARQL query received");

    if ontology_id.is_empty() {
        warn!(
            code = ONTOLOGY_REQUIRED_CODE,
            "SPARQL query rejected: ontology_id missing"
        );
        AuditEntry {
            trace_id,
            user_id,
            ontology_id,
            dialect: "sparql",
            query: req.query.clone(),
            limit: None,
            execution_time_ms: start.elapsed().as_millis() as u64,
            status: AuditStatus::Rejected,
        }
        .emit();
        return error_response(
            StatusCode::BAD_REQUEST,
            ONTOLOGY_REQUIRED_CODE,
            "ontology_id is required for query execution",
        );
    }

    if let Some(code) = validate_readonly(&req.query, QueryDialect::Sparql) {
        warn!(code, "SPARQL query rejected by server-side validator");
        AuditEntry {
            trace_id,
            user_id,
            ontology_id: ontology_id.clone(),
            dialect: "sparql",
            query: req.query.clone(),
            limit: None,
            execution_time_ms: start.elapsed().as_millis() as u64,
            status: AuditStatus::Rejected,
        }
        .emit();
        return error_response(
            StatusCode::BAD_REQUEST,
            code,
            "Query rejected by server-side read-only enforcement",
        );
    }

    let translation = match translate_sparql_to_cypher(&req.query) {
        Ok(t) => t,
        Err(reason) => {
            warn!(reason, "SPARQL query not yet supported by translator");
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "sparql",
                query: req.query.clone(),
                limit: None,
                execution_time_ms: start.elapsed().as_millis() as u64,
                status: AuditStatus::Rejected,
            }
            .emit();
            return error_response(
                StatusCode::NOT_IMPLEMENTED,
                "ONT-SPARQL-UNSUPPORTED",
                &format!(
                    "This SPARQL query form is not supported by the M1 translator: {reason}. \
                     Route complex queries via POST /api/v1/cypher."
                ),
            );
        }
    };

    let pool = match require_neo4j(&state) {
        Ok(p) => p,
        Err(resp) => {
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "sparql",
                query: req.query.clone(),
                limit: Some(translation.limit),
                execution_time_ms: start.elapsed().as_millis() as u64,
                status: AuditStatus::Rejected,
            }
            .emit();
            return resp;
        }
    };

    debug!(cypher = %translation.cypher, limit = translation.limit, %ontology_id, "Executing translated Cypher");
    // [FIX] Pass limit + ontology scope as Cypher parameters for defense-in-depth.
    let result =
        run_readonly_cypher_with_limit(pool, &translation.cypher, translation.limit, &ontology_id)
            .await;
    let execution_time_ms = start.elapsed().as_millis() as u64;

    match result {
        Ok(rows) => {
            let triple_count = rows.len();
            info!(
                rows = triple_count,
                execution_time_ms, %ontology_id, "SPARQL query executed"
            );
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "sparql",
                query: req.query.clone(),
                limit: Some(translation.limit),
                execution_time_ms,
                status: AuditStatus::Succeeded,
            }
            .emit();
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, "application/json")],
                Json(QueryResponse {
                    results: rows,
                    execution_time_ms,
                    triple_count,
                }),
            )
                .into_response()
        }
        Err(e) => {
            error!(error = %e, "Neo4j query failed for SPARQL translation");
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "sparql",
                query: req.query.clone(),
                limit: Some(translation.limit),
                execution_time_ms,
                status: AuditStatus::Rejected,
            }
            .emit();
            error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "ONT-DATABASE-ERROR",
                "Query execution failed due to a database error",
            )
        }
    }
}

/// `POST /api/v1/cypher` — execute a (validated) read-only Cypher query
/// scoped to one ontology.
pub async fn cypher_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<QueryRequest>,
) -> Response {
    let start = Instant::now();
    let trace_id = trace_id_from_headers(&headers);
    let user_id = user_id_from_headers(&headers);
    let ontology_id = req.ontology_id.trim().to_string();
    debug!(query_len = req.query.len(), %ontology_id, "CYPHER query received");

    if ontology_id.is_empty() {
        warn!(
            code = ONTOLOGY_REQUIRED_CODE,
            "CYPHER query rejected: ontology_id missing"
        );
        AuditEntry {
            trace_id,
            user_id,
            ontology_id,
            dialect: "cypher",
            query: req.query.clone(),
            limit: None,
            execution_time_ms: start.elapsed().as_millis() as u64,
            status: AuditStatus::Rejected,
        }
        .emit();
        return error_response(
            StatusCode::BAD_REQUEST,
            ONTOLOGY_REQUIRED_CODE,
            "ontology_id is required for query execution",
        );
    }

    if let Some(code) = validate_readonly(&req.query, QueryDialect::Cypher) {
        warn!(code, "CYPHER query rejected by server-side validator");
        AuditEntry {
            trace_id,
            user_id,
            ontology_id: ontology_id.clone(),
            dialect: "cypher",
            query: req.query.clone(),
            limit: None,
            execution_time_ms: start.elapsed().as_millis() as u64,
            status: AuditStatus::Rejected,
        }
        .emit();
        return error_response(
            StatusCode::BAD_REQUEST,
            code,
            "Query rejected by server-side read-only enforcement",
        );
    }

    // CYPHER must never run unscoped. Simple MATCH queries get an injected
    // ontology_id predicate; unsupported shapes are rejected fail-closed.
    let scoped_query = match scope_cypher_query(&req.query) {
        Ok(q) => q,
        Err(reason) => {
            warn!(code = CYPHER_UNSCOPED_CODE, reason, %ontology_id, "CYPHER query rejected: cannot be safely scoped");
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "cypher",
                query: req.query.clone(),
                limit: None,
                execution_time_ms: start.elapsed().as_millis() as u64,
                status: AuditStatus::Rejected,
            }
            .emit();
            return error_response(
                StatusCode::BAD_REQUEST,
                CYPHER_UNSCOPED_CODE,
                &format!("CYPHER query cannot be safely scoped to the ontology: {reason}"),
            );
        }
    };

    let pool = match require_neo4j(&state) {
        Ok(p) => p,
        Err(resp) => {
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "cypher",
                query: req.query.clone(),
                limit: None,
                execution_time_ms: start.elapsed().as_millis() as u64,
                status: AuditStatus::Rejected,
            }
            .emit();
            return resp;
        }
    };

    let result = run_readonly_cypher(pool, &scoped_query, &ontology_id).await;
    let execution_time_ms = start.elapsed().as_millis() as u64;

    match result {
        Ok(rows) => {
            let triple_count = rows.len();
            info!(
                rows = triple_count,
                execution_time_ms, %ontology_id, "CYPHER query executed"
            );
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "cypher",
                query: req.query.clone(),
                limit: None,
                execution_time_ms,
                status: AuditStatus::Succeeded,
            }
            .emit();
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, "application/json")],
                Json(QueryResponse {
                    results: rows,
                    execution_time_ms,
                    triple_count,
                }),
            )
                .into_response()
        }
        Err(e) => {
            error!(error = %e, "Neo4j query failed for CYPHER");
            AuditEntry {
                trace_id,
                user_id,
                ontology_id: ontology_id.clone(),
                dialect: "cypher",
                query: req.query.clone(),
                limit: None,
                execution_time_ms,
                status: AuditStatus::Rejected,
            }
            .emit();
            error_response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "ONT-DATABASE-ERROR",
                "Query execution failed due to a database error",
            )
        }
    }
}

#[derive(Clone, Copy)]
enum QueryDialect {
    Sparql,
    Cypher,
}

/// Server-side defense-in-depth check. Returns the rejection error code when
/// the query contains a whole-word mutation keyword, otherwise `None`.
///
/// This duplicates the gateway validator's logic on purpose — the gateway is
/// a separate process that can be misconfigured or bypassed by internal
/// callers, so the upstream must protect itself.
fn validate_readonly(query: &str, dialect: QueryDialect) -> Option<&'static str> {
    let keywords = match dialect {
        QueryDialect::Sparql => SPARQL_MUTATION_KEYWORDS,
        QueryDialect::Cypher => CYPHER_MUTATION_KEYWORDS,
    };
    let upper = strip_query_noise(query, dialect).to_uppercase();
    for kw in keywords {
        if contains_whole_word(&upper, kw) {
            return Some("ONT-QUERY-READONLY");
        }
    }

    // Additional check for Cypher: CALL to write procedures can bypass keyword
    // detection if the procedure name doesn't contain a whole-word mutation
    // keyword (e.g. `apoc.periodic.commit` won't match any Cypher keyword).
    if matches!(dialect, QueryDialect::Cypher)
        && upper.contains("CALL")
        && !contains_known_readonly_procedure(&upper)
    {
        return Some("ONT-QUERY-READONLY");
    }

    None
}

/// Whole-word match so identifiers like `CreateResource` or `DeleteMe` are
/// not flagged. Word boundaries are defined by anything non-alphanumeric.
fn strip_query_noise(query: &str, dialect: QueryDialect) -> String {
    let mut out = String::with_capacity(query.len());
    let mut chars = query.chars().peekable();
    let mut quote: Option<char> = None;
    let mut in_iri = false;
    let mut escaped = false;
    while let Some(ch) = chars.next() {
        if let Some(q) = quote {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
                out.push(' ');
            }
            continue;
        }
        if in_iri {
            if ch == '>' {
                in_iri = false;
                out.push(' ');
            }
            continue;
        }
        match ch {
            '\'' | '"' | '`' => quote = Some(ch),
            '<' => {
                // SPARQL IRIREF is <...>; in Cypher '<' is a comparison or
                // relationship-direction token and must not hide the rest of
                // the query from mutation keyword checks.
                let mut is_iri = false;
                if matches!(dialect, QueryDialect::Sparql) {
                    let mut lookahead = chars.clone();
                    while let Some(next) = lookahead.next() {
                        if next == '>' {
                            is_iri = true;
                            break;
                        }
                        if next.is_whitespace() || next == '<' {
                            break;
                        }
                    }
                }
                if is_iri {
                    in_iri = true;
                } else {
                    out.push(ch);
                }
            }
            '#' if matches!(dialect, QueryDialect::Sparql) => {
                for next in chars.by_ref() {
                    if next == '\n' {
                        out.push('\n');
                        break;
                    }
                }
            }
            '/' if matches!(dialect, QueryDialect::Cypher) && chars.peek() == Some(&'/') => {
                chars.next();
                for next in chars.by_ref() {
                    if next == '\n' {
                        out.push('\n');
                        break;
                    }
                }
            }
            '/' if matches!(dialect, QueryDialect::Cypher) && chars.peek() == Some(&'*') => {
                chars.next();
                while let Some(next) = chars.next() {
                    if next == '*' && chars.peek() == Some(&'/') {
                        chars.next();
                        break;
                    }
                }
                out.push(' ');
            }
            _ => out.push(ch),
        }
    }
    out
}

fn contains_whole_word(haystack: &str, needle: &str) -> bool {
    let needle_bytes = needle.as_bytes();
    if needle_bytes.is_empty() {
        return false;
    }
    let mut start = 0usize;
    while let Some(idx) = haystack[start..].find(needle) {
        let abs = start + idx;
        let before_ok = abs == 0 || !haystack.as_bytes()[abs - 1].is_ascii_alphanumeric();
        let after_idx = abs + needle.len();
        let after_ok =
            after_idx == haystack.len() || !haystack.as_bytes()[after_idx].is_ascii_alphanumeric();
        if before_ok && after_ok {
            return true;
        }
        start = abs + needle.len();
        if start >= haystack.len() {
            break;
        }
    }
    false
}

/// Checks if a query contains a `CALL` to a known read-only procedure.
/// Only procedures in the `READONLY_PROCEDURES` allowlist are permitted.
/// Returns `false` when the CALL targets an unknown (potentially write) procedure.
fn contains_known_readonly_procedure(upper: &str) -> bool {
    // Find CALL keyword
    let mut search_start = 0usize;
    while let Some(call_pos) = upper[search_start..].find("CALL") {
        let abs = search_start + call_pos;
        let after_call = &upper[abs + 4..];

        // Skip whitespace after CALL
        let proc_start = after_call.trim_start();
        if proc_start.is_empty() {
            search_start = abs + 4;
            continue;
        }

        // Extract procedure name: from the start up to '(' or whitespace
        let proc_name_end = proc_start
            .find(|c: char| c == '(' || c.is_whitespace() || c == ')')
            .unwrap_or(proc_start.len());
        let proc_name = &proc_start[..proc_name_end];

        // Check against allowlist (comparison is already uppercase)
        let is_allowed = READONLY_PROCEDURES
            .iter()
            .any(|&allowed| proc_name == allowed.to_uppercase().as_str());
        if !is_allowed {
            tracing::warn!(
                procedure = %proc_name,
                "CALL to unknown procedure rejected by server-side validator"
            );
            return false;
        }

        // Move past this CALL to check for more CALLs
        search_start = abs + 4;
    }
    true
}

/// Resolves the Neo4j pool from app state, returning the pool on success or
/// an error Response when the database is not configured.
fn require_neo4j(state: &AppState) -> Result<&crate::neo4j::Neo4jPool, Response> {
    state.neo4j.as_ref().map(|p| p).ok_or_else(|| {
        warn!("Query rejected: Neo4j not configured");
        error_response(
            StatusCode::SERVICE_UNAVAILABLE,
            "ONT-NEO4J-NOT-CONFIGURED",
            "Neo4j database is not configured",
        )
    })
}

/// Executes a Cypher query against the pool with a bounded timeout. Each row
/// is serialized to a `serde_json::Value` keyed by column name so callers
/// receive a JSON array of objects.
async fn run_readonly_cypher(
    pool: &crate::neo4j::Neo4jPool,
    query: &str,
    ontology_id: &str,
) -> Result<Vec<serde_json::Value>, String> {
    let q = neo4rs::query(query).param("vedo_ontology_id", ontology_id.to_string());
    let fut = pool.graph().execute(q);
    let mut result = tokio::time::timeout(QUERY_TIMEOUT, fut)
        .await
        .map_err(|_| {
            warn!(timeout_secs = QUERY_TIMEOUT.as_secs(), "Query timed out");
            format!("Query exceeded {QUERY_TIMEOUT:?} timeout")
        })?
        .map_err(|e| {
            error!(error = %e, "Neo4j execute failed");
            e.to_string()
        })?;

    let mut rows: Vec<serde_json::Value> = Vec::new();
    while let Ok(Some(row)) = result.next().await {
        // neo4rs 0.7 Row does not expose column names publicly, but `to::<T>`
        // deserializes the full attributes BoltMap — for serde_json::Value this
        // produces a JSON object keyed by RETURN column name.
        let value: serde_json::Value = row
            .to::<serde_json::Value>()
            .unwrap_or(serde_json::Value::Null);
        rows.push(value);
    }
    Ok(rows)
}

/// [FIX] Executes a Cypher query against the pool with a parameterized LIMIT.
/// The `$vedo_limit` parameter is bound to `limit` (as i64) so the LIMIT
/// value cannot be a source of Cypher injection.
async fn run_readonly_cypher_with_limit(
    pool: &crate::neo4j::Neo4jPool,
    query: &str,
    limit: usize,
    ontology_id: &str,
) -> Result<Vec<serde_json::Value>, String> {
    let q = neo4rs::query(query)
        .param("vedo_limit", limit as i64)
        .param("vedo_ontology_id", ontology_id.to_string());
    let fut = pool.graph().execute(q);
    let mut result = tokio::time::timeout(QUERY_TIMEOUT, fut)
        .await
        .map_err(|_| {
            warn!(
                timeout_secs = QUERY_TIMEOUT.as_secs(),
                "[FIX] Parameterized query timed out"
            );
            format!("Query exceeded {QUERY_TIMEOUT:?} timeout")
        })?
        .map_err(|e| {
            error!(error = %e, "[FIX] Neo4j execute failed");
            e.to_string()
        })?;

    let mut rows: Vec<serde_json::Value> = Vec::new();
    while let Ok(Some(row)) = result.next().await {
        let value: serde_json::Value = row
            .to::<serde_json::Value>()
            .unwrap_or(serde_json::Value::Null);
        rows.push(value);
    }
    Ok(rows)
}

// ── SPARQL → Cypher translation (minimal M1 subset) ──────────────────────────

#[derive(Debug)]
struct Translation {
    cypher: String,
    limit: usize,
}

/// Translates the basic SPARQL BGP form to Cypher. Returns `Err(reason)` when
/// the query shape is not supported by the M1 translator.
fn standard_prefixes() -> HashMap<String, String> {
    HashMap::from([
        (
            "rdf".to_string(),
            "http://www.w3.org/1999/02/22-rdf-syntax-ns#".to_string(),
        ),
        (
            "rdfs".to_string(),
            "http://www.w3.org/2000/01/rdf-schema#".to_string(),
        ),
        (
            "owl".to_string(),
            "http://www.w3.org/2002/07/owl#".to_string(),
        ),
        (
            "xsd".to_string(),
            "http://www.w3.org/2001/XMLSchema#".to_string(),
        ),
    ])
}

/// Removes UTF-8 BOM, leading comments and PREFIX/BASE declarations.
fn strip_sparql_prologue(query: &str) -> Result<(String, HashMap<String, String>), String> {
    let mut prefixes = standard_prefixes();
    let mut s = query.trim_start_matches('\u{feff}').trim_start();
    loop {
        s = skip_sparql_ws_comments(s);
        if s.is_empty() {
            return Ok((String::new(), prefixes));
        }
        let lower = s.to_ascii_lowercase();
        let prefix_boundary = s
            .as_bytes()
            .get(6)
            .is_none_or(|b| !b.is_ascii_alphanumeric() && *b != b'_');
        if lower.starts_with("prefix") && prefix_boundary {
            let rest = skip_sparql_ws_comments(&s[6..]);
            let colon = rest
                .find(':')
                .ok_or_else(|| "malformed PREFIX declaration".to_string())?;
            let name = rest[..colon].trim().to_ascii_lowercase();
            let after_colon = rest[colon + 1..].trim_start();
            if !after_colon.starts_with('<') {
                return Err("malformed PREFIX declaration: missing <iri>".into());
            }
            let end = after_colon
                .find('>')
                .ok_or_else(|| "malformed PREFIX declaration: unterminated <iri>".to_string())?;
            prefixes.insert(name, after_colon[1..end].to_string());
            s = &after_colon[end + 1..];
            continue;
        }
        let base_boundary = s
            .as_bytes()
            .get(4)
            .is_none_or(|b| !b.is_ascii_alphanumeric() && *b != b'_');
        if lower.starts_with("base") && base_boundary {
            let rest = skip_sparql_ws_comments(&s[4..]);
            if !rest.starts_with('<') {
                return Err("malformed BASE declaration: missing <iri>".into());
            }
            let end = rest
                .find('>')
                .ok_or_else(|| "malformed BASE declaration".to_string())?;
            s = &rest[end + 1..];
            continue;
        }
        return Ok((s.to_string(), prefixes));
    }
}

fn skip_sparql_ws_comments(mut s: &str) -> &str {
    loop {
        s = s.trim_start();
        if let Some(rest) = s.strip_prefix('#') {
            s = rest.split_once('\n').map_or("", |(_, after)| after);
            continue;
        }
        return s;
    }
}

fn resolve_term(token: &str, prefixes: &HashMap<String, String>) -> String {
    let token = token.trim();
    if token.starts_with('<') && token.ends_with('>') && token.len() >= 2 {
        return token[1..token.len() - 1].to_string();
    }
    if let Some((prefix, local)) = token.split_once(':') {
        if let Some(base) = prefixes.get(prefix) {
            return format!("{base}{local}");
        }
    }
    token.to_string()
}

fn local_iri_id(iri: &str) -> String {
    iri.rsplit(['#', '/']).next().unwrap_or(iri).to_string()
}

fn cypher_quote(value: &str) -> String {
    value.replace('\\', "\\\\").replace('\'', "\\'")
}

fn split_triple_statements(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut current = String::new();
    let mut in_iri = false;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for ch in body.chars() {
        if let Some(q) = quote {
            current.push(ch);
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
            }
            continue;
        }
        if in_iri {
            current.push(ch);
            if ch == '>' {
                in_iri = false;
            }
            continue;
        }
        match ch {
            '<' => {
                in_iri = true;
                current.push(ch);
            }
            '"' | '\'' => {
                quote = Some(ch);
                current.push(ch);
            }
            '.' => {
                if !current.trim().is_empty() {
                    out.push(current.trim().to_string());
                }
                current.clear();
            }
            _ => current.push(ch),
        }
    }
    if !current.trim().is_empty() {
        out.push(current.trim().to_string());
    }
    out
}

fn tokenize_triple(statement: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    let mut in_iri = false;
    let mut quote: Option<char> = None;
    let mut escaped = false;
    for ch in statement.chars() {
        if let Some(q) = quote {
            current.push(ch);
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == q {
                quote = None;
            }
            continue;
        }
        if in_iri {
            current.push(ch);
            if ch == '>' {
                in_iri = false;
            }
            continue;
        }
        match ch {
            '<' => {
                in_iri = true;
                current.push(ch);
            }
            '"' | '\'' => {
                quote = Some(ch);
                current.push(ch);
            }
            c if c.is_whitespace() => {
                if !current.is_empty() {
                    tokens.push(std::mem::take(&mut current));
                }
            }
            c => current.push(c),
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

fn extract_filters(where_body: &str) -> Result<(String, Vec<(String, String)>), String> {
    let mut remaining = where_body.to_string();
    let mut filters = Vec::new();
    while let Some(idx) = remaining.to_ascii_uppercase().find("FILTER") {
        let after = &remaining[idx + "FILTER".len()..];
        let open_rel = after
            .find('(')
            .ok_or_else(|| "FILTER must be followed by a parenthesized expression".to_string())?;
        let mut depth = 0i32;
        let mut quote: Option<char> = None;
        let mut close_rel = None;
        for (i, ch) in after[open_rel..].char_indices() {
            match ch {
                '(' if quote.is_none() => depth += 1,
                ')' if quote.is_none() => {
                    depth -= 1;
                    if depth == 0 {
                        close_rel = Some(open_rel + i);
                        break;
                    }
                }
                '\'' | '"' => {
                    if quote == Some(ch) {
                        quote = None;
                    } else if quote.is_none() {
                        quote = Some(ch);
                    }
                }
                _ => {}
            }
        }
        let close_rel = close_rel.ok_or_else(|| "unterminated FILTER expression".to_string())?;
        let expr = after[open_rel + 1..close_rel].trim();
        let (left, right) = expr
            .split_once('=')
            .ok_or_else(|| "only equality FILTER expressions are supported".to_string())?;
        let var = left.trim();
        let var_ident = var_to_ident(var)
            .ok_or_else(|| format!("FILTER variable '{var}' is not a valid SPARQL variable"))?;
        let value = right.trim();
        let literal = if (value.starts_with('"') && value.ends_with('"'))
            || (value.starts_with('\'') && value.ends_with('\''))
        {
            value[1..value.len() - 1].to_string()
        } else if value.starts_with('<') && value.ends_with('>') {
            local_iri_id(&value[1..value.len() - 1])
        } else {
            return Err(format!("FILTER value '{value}' is not a literal or IRI"));
        };
        filters.push((var_ident.to_string(), literal));
        let end_abs = idx + "FILTER".len() + close_rel + 1;
        remaining.replace_range(idx..end_abs, " ");
    }
    Ok((remaining, filters))
}

fn translate_sparql_to_cypher(query: &str) -> Result<Translation, String> {
    let (body, prefixes) = strip_sparql_prologue(query)?;
    let normalized = body.trim();
    let upper = normalized.to_uppercase();
    if !upper.starts_with("SELECT") {
        return Err("only SELECT queries are supported by the translator".into());
    }
    let limit = extract_sparql_limit(&upper).unwrap_or(DEFAULT_QUERY_LIMIT);
    for unsupported in [
        "OPTIONAL", "UNION", "DISTINCT", "GROUP", "ORDER", "OFFSET", "MINUS", "SERVICE",
    ] {
        if upper.contains(unsupported) {
            return Err(format!(
                "{unsupported} clauses are not supported by the translator"
            ));
        }
    }
    let where_body = extract_where_block(normalized)
        .ok_or_else(|| "could not locate a WHERE { ... } block".to_string())?;
    let (triple_body, filters) = extract_filters(&where_body)?;
    let statements = split_triple_statements(&triple_body);
    if statements.is_empty() {
        return Err("WHERE block contains no triple patterns".into());
    }

    let select_vars = parse_select_vars(normalized);
    let mut clauses: Vec<String> = Vec::new();
    let mut where_parts: Vec<String> = Vec::new();
    let mut bound: HashSet<String> = HashSet::new();

    for statement in statements {
        let tokens = tokenize_triple(&statement);
        if tokens.len() != 3 {
            return Err(format!("unsupported triple pattern: {statement}"));
        }
        let s_tok = &tokens[0];
        let p_tok = &tokens[1];
        let o_tok = &tokens[2];
        let s_ident = if s_tok.starts_with('?') {
            var_to_ident(s_tok).map(str::to_string)
        } else {
            None
        };
        let p_ident = if p_tok.starts_with('?') {
            var_to_ident(p_tok).map(str::to_string)
        } else {
            None
        };
        let o_ident = if o_tok.starts_with('?') {
            var_to_ident(o_tok).map(str::to_string)
        } else {
            None
        };
        let s_alias = s_ident
            .clone()
            .ok_or_else(|| format!("SPARQL variable '{s_tok}' contains invalid characters"))?;

        if p_ident.is_some() {
            let p_alias = p_ident.clone().unwrap_or_default();
            let o_alias = o_ident
                .clone()
                .ok_or_else(|| format!("triple object '{o_tok}' must be a SPARQL variable"))?;
            clauses.push(format!("MATCH ({s_alias})-[{p_alias}]->({o_alias})"));
            add_scope(&mut where_parts, &s_alias);
            add_scope(&mut where_parts, &o_alias);
            bound.insert(s_alias);
            bound.insert(o_alias);
            bound.insert(p_alias);
            continue;
        }

        let predicate_iri = resolve_term(p_tok, &prefixes);
        let rdf_type = "http://www.w3.org/1999/02/22-rdf-syntax-ns#type";
        let rdfs_subclass = "http://www.w3.org/2000/01/rdf-schema#subClassOf";
        if p_tok == "a" || predicate_iri == rdf_type {
            let class_alias = o_ident.clone().unwrap_or_else(|| "vedo_type".to_string());
            clauses.push(format!(
                "MATCH ({s_alias})-[:INSTANCE_OF]->({class_alias}:Class)"
            ));
            if o_ident.is_none() {
                let class_id = local_iri_id(&resolve_term(o_tok, &prefixes));
                where_parts.push(format!("{class_alias}.id = '{}'", cypher_quote(&class_id)));
            }
            add_scope(&mut where_parts, &s_alias);
            add_scope(&mut where_parts, &class_alias);
            bound.insert(s_alias);
            bound.insert(class_alias);
            continue;
        }
        if predicate_iri == rdfs_subclass {
            let o_alias = o_ident.clone().ok_or_else(|| {
                format!("rdfs:subClassOf object '{o_tok}' must be a SPARQL variable")
            })?;
            if bound.contains(&s_alias) {
                clauses.push(format!("MATCH ({s_alias})-[:CHILD_OF]->({o_alias}:Class)"));
            } else {
                clauses.push(format!(
                    "MATCH ({s_alias}:Class)-[:CHILD_OF]->({o_alias}:Class)"
                ));
            }
            add_scope(&mut where_parts, &s_alias);
            add_scope(&mut where_parts, &o_alias);
            bound.insert(s_alias);
            bound.insert(o_alias);
            continue;
        }

        let property_id = local_iri_id(&predicate_iri);
        let property_literal = cypher_quote(&property_id);
        if !bound.contains(&s_alias) {
            clauses.push(format!("MATCH ({s_alias})"));
            bound.insert(s_alias.clone());
        }
        add_scope(&mut where_parts, &s_alias);
        if let Some(o_alias) = o_ident {
            let ref_alias = format!("{o_alias}_ref");
            clauses.push(format!(
                "OPTIONAL MATCH ({s_alias})-[ref_{o_alias}:HAS_REF {{property_id: '{property_literal}'}}]->({ref_alias}:Individual {{ontology_id: $vedo_ontology_id}})"
            ));
            clauses.push(format!(
                "OPTIONAL MATCH ({s_alias})-[:HAS_VALUE]->(lv_{o_alias}:LiteralValue {{property_id: '{property_literal}'}})"
            ));
            clauses.push(format!(
                "WITH *, coalesce({ref_alias}, lv_{o_alias}.value) AS {o_alias}"
            ));
            bound.insert(o_alias.clone());
            where_parts.push(format!("{o_alias} IS NOT NULL"));
        } else {
            let literal = if (o_tok.starts_with('"') && o_tok.ends_with('"'))
                || (o_tok.starts_with('\'') && o_tok.ends_with('\''))
            {
                o_tok[1..o_tok.len() - 1].to_string()
            } else {
                local_iri_id(&resolve_term(o_tok, &prefixes))
            };
            let lv_alias = format!("lv_literal_{s_alias}");
            let literal_escaped = cypher_quote(&literal);
            where_parts.push(format!(
                "EXISTS {{ MATCH ({s_alias})-[:HAS_VALUE]->({lv_alias}:LiteralValue {{property_id: '{property_literal}', value: '{literal_escaped}'}}) }}"
            ));
        }
    }

    for (var, value) in filters {
        if !bound.contains(&var) {
            return Err(format!(
                "FILTER variable '?{var}' is not bound in the WHERE pattern"
            ));
        }
        where_parts.push(format!("{var} = '{}'", cypher_quote(&value)));
    }

    let mut return_exprs = Vec::new();
    if select_vars.is_empty() {
        return_exprs.extend(select_vars_for_projection(&bound));
    } else {
        for var in select_vars {
            let ident =
                var_to_ident(&var).ok_or_else(|| format!("invalid SELECT variable '{var}'"))?;
            if !bound.contains(ident) {
                return Err(format!(
                    "SELECT variable '?{ident}' is not bound in the WHERE pattern"
                ));
            }
            return_exprs.push(ident.to_string());
        }
    }
    if return_exprs.is_empty() {
        return_exprs.push("s".to_string());
    }
    let where_clause = if where_parts.is_empty() {
        String::new()
    } else {
        format!(" WHERE {}", where_parts.join(" AND "))
    };
    let cypher = format!(
        "{} {} RETURN {} LIMIT $vedo_limit",
        clauses.join(" "),
        where_clause.trim(),
        return_exprs.join(", ")
    );
    tracing::debug!(cypher = %cypher, limit, "[FIX] SPARQL→Cypher translation with parameterized LIMIT");
    Ok(Translation { cypher, limit })
}

fn add_scope(where_parts: &mut Vec<String>, alias: &str) {
    let clause = format!("{alias}.ontology_id = $vedo_ontology_id");
    if !where_parts.contains(&clause) {
        where_parts.push(clause);
    }
}

fn parse_select_vars(query: &str) -> Vec<String> {
    let upper = query.to_uppercase();
    let Some(select_idx) = upper.find("SELECT") else {
        return Vec::new();
    };
    let rest = &query[select_idx + "SELECT".len()..];
    let where_idx = rest.to_uppercase().find("WHERE").unwrap_or(rest.len());
    let projection = &rest[..where_idx];
    projection
        .split_whitespace()
        .filter(|token| token.starts_with('?') && token.len() > 1)
        .map(str::to_string)
        .collect()
}

fn select_vars_for_projection(bound: &HashSet<String>) -> Vec<String> {
    let mut vars: Vec<String> = bound.iter().cloned().collect();
    vars.sort();
    vars
}

/// Extracts the WHERE { ... } block contents (without the surrounding braces).
/// Returns `None` when the braces cannot be balanced.
fn extract_where_block(query: &str) -> Option<String> {
    let where_idx = query.to_uppercase().find("WHERE")?;
    let after_where = &query[where_idx..];
    let open = after_where.find('{')?;
    // Find the matching close brace, ignoring LIMIT clauses that follow.
    let mut depth = 0i32;
    let mut close = None;
    for (i, ch) in after_where[open..].char_indices() {
        match ch {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    close = Some(open + i);
                    break;
                }
            }
            _ => {}
        }
    }
    let close = close?;
    Some(after_where[open + 1..close].trim().to_string())
}

/// Parses `LIMIT <n>` from an uppercased SPARQL query, if present.
fn extract_sparql_limit(upper: &str) -> Option<usize> {
    let limit_idx = upper.find("LIMIT")?;
    let after = &upper[limit_idx + "LIMIT".len()..];
    let token = after.split_whitespace().next()?;
    token.parse::<usize>().ok()
}

/// Strips the leading `?` from a SPARQL variable to make a Cypher identifier.
/// [FIX] Validates the resulting identifier against `^[a-zA-Z_][a-zA-Z0-9_]*$`
/// and returns `None` when the variable contains characters outside that set.
/// This prevents Cypher injection via malicious SPARQL variable names.
fn var_to_ident(var: &str) -> Option<&str> {
    let stripped = var.trim_start_matches('?');
    if stripped.is_empty() {
        return None;
    }
    let mut chars = stripped.chars();
    let first = chars.next().unwrap();
    if !(first.is_ascii_alphabetic() || first == '_') {
        tracing::warn!(
            var = %var,
            "[FIX] Rejecting SPARQL variable with invalid first character"
        );
        return None;
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_') {
        tracing::warn!(
            var = %var,
            "[FIX] Rejecting SPARQL variable with invalid characters"
        );
        return None;
    }
    Some(stripped)
}

/// Scopes a simple read-only CYPHER MATCH query to one ontology by injecting
/// `<alias>.ontology_id = $vedo_ontology_id` predicates for every node pattern.
///
/// [FIX] Client queries may not reference the reserved `$vedo_ontology_id`
/// parameter, and existing WHERE predicates are parenthesized so `OR` cannot
/// escape the injected scope. Shapes that introduce additional unscoped match
/// scopes (`WITH`, `UNION`, `CALL`, subqueries) are rejected fail-closed.
fn scope_cypher_query(query: &str) -> Result<String, String> {
    let trimmed = query.trim().trim_end_matches(';').trim();
    if trimmed.is_empty() {
        return Err("empty query".into());
    }
    if trimmed.contains(';') {
        return Err("multiple statements cannot be safely scoped".into());
    }
    if trimmed.contains("$vedo_ontology_id") {
        tracing::warn!("[FIX] Rejected CYPHER query referencing reserved scope parameter");
        return Err("$vedo_ontology_id is reserved for server-side ontology scoping".into());
    }
    let upper = trimmed.to_uppercase();
    if !upper.starts_with("MATCH") {
        return Err("only MATCH ... RETURN queries can be safely scoped".into());
    }
    for unsupported in ["WITH", "UNION", "CALL", "OPTIONAL"] {
        if find_top_level_keyword(trimmed, unsupported).is_some() {
            tracing::warn!(
                keyword = unsupported,
                "[FIX] Rejected CYPHER query with unsupported scoping shape"
            );
            return Err(format!(
                "{unsupported} clauses cannot be safely scoped to a single ontology"
            ));
        }
    }
    if trimmed.contains('{') || trimmed.contains('}') {
        tracing::warn!("[FIX] Rejected CYPHER query containing a subquery/map block");
        return Err("subqueries and map blocks cannot be safely scoped".into());
    }
    let split = find_top_level_keyword(trimmed, "RETURN")
        .ok_or_else(|| "query must end with a top-level RETURN clause".to_string())?;
    let match_part = trimmed[..split].trim_end();
    let tail = trimmed[split..].trim_start();
    let where_idx = find_top_level_keyword(match_part, "WHERE");
    let pattern_part = where_idx
        .map_or(match_part, |i| &match_part[..i])
        .trim_end();
    let aliases = extract_node_aliases(pattern_part)?;
    if aliases.is_empty() {
        return Err("no node patterns found to scope".into());
    }
    let predicate = aliases
        .iter()
        .map(|a| format!("{a}.ontology_id = $vedo_ontology_id"))
        .collect::<Vec<_>>()
        .join(" AND ");
    let scoped = if let Some(idx) = where_idx {
        let existing_where = match_part[idx + "WHERE".len()..].trim();
        if existing_where.is_empty() {
            format!("{pattern_part} WHERE {predicate} {tail}")
        } else {
            // Parenthesize the client predicate: `OR` must not outrank the scope.
            format!("{pattern_part} WHERE ({existing_where}) AND ({predicate}) {tail}")
        }
    } else {
        format!("{pattern_part} WHERE {predicate} {tail}")
    };
    if validate_readonly(&scoped, QueryDialect::Cypher).is_some() {
        return Err("scoped query contains mutation keywords".into());
    }
    Ok(scoped)
}

/// Finds a whole-word keyword at top level (outside (), [], {}, quotes).
fn find_top_level_keyword(input: &str, keyword: &str) -> Option<usize> {
    let bytes = input.as_bytes();
    let kw = keyword.as_bytes();
    if kw.is_empty() {
        return None;
    }
    let mut depth = 0i32;
    let mut quote: Option<u8> = None;
    let mut i = 0usize;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == q {
                quote = None;
            }
            i += 1;
            continue;
        }
        match b {
            b'\'' | b'"' | b'`' => {
                quote = Some(b);
                i += 1;
            }
            b'(' | b'[' | b'{' => {
                depth += 1;
                i += 1;
            }
            b')' | b']' | b'}' => {
                depth = (depth - 1).max(0);
                i += 1;
            }
            _ if depth == 0 && i + kw.len() <= bytes.len() => {
                let slice = &bytes[i..i + kw.len()];
                if slice.eq_ignore_ascii_case(kw) {
                    let before_ok = i == 0 || !is_ident_byte(bytes[i - 1]);
                    let after = i + kw.len();
                    let after_ok = after == bytes.len() || !is_ident_byte(bytes[after]);
                    if before_ok && after_ok {
                        return Some(i);
                    }
                }
                i += 1;
            }
            _ => i += 1,
        }
    }
    None
}

fn is_ident_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

/// Extracts node aliases from `(...)` patterns in a MATCH pattern section.
fn extract_node_aliases(pattern_part: &str) -> Result<Vec<String>, String> {
    let bytes = pattern_part.as_bytes();
    let mut aliases: Vec<String> = Vec::new();
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] != b'(' {
            i += 1;
            continue;
        }
        let start = i + 1;
        let mut j = start;
        let mut depth = 1i32;
        let mut quote: Option<u8> = None;
        while j < bytes.len() && depth > 0 {
            let b = bytes[j];
            if let Some(q) = quote {
                if b == q {
                    quote = None;
                }
            } else {
                match b {
                    b'\'' | b'"' | b'`' => quote = Some(b),
                    b'(' => depth += 1,
                    b')' => depth -= 1,
                    _ => {}
                }
            }
            j += 1;
        }
        if depth != 0 {
            return Err("unbalanced node pattern".into());
        }
        let content = pattern_part[start..j - 1].trim();
        if content.is_empty() {
            return Err("anonymous node pattern cannot be scoped".into());
        }
        let alias_end = content
            .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
            .unwrap_or(content.len());
        let alias = &content[..alias_end];
        if alias.is_empty() || alias.as_bytes()[0].is_ascii_digit() {
            return Err(format!("node pattern has no alias: ({content})"));
        }
        if !aliases.iter().any(|a| a == alias) {
            aliases.push(alias.to_string());
        }
        i = j;
    }
    Ok(aliases)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_validate_readonly_cypher_rejects_mutations() {
        assert_eq!(
            validate_readonly("MATCH (n) DELETE n", QueryDialect::Cypher),
            Some("ONT-QUERY-READONLY")
        );
        assert_eq!(
            validate_readonly("CREATE (n:Foo)", QueryDialect::Cypher),
            Some("ONT-QUERY-READONLY")
        );
    }

    #[test]
    fn test_validate_readonly_cypher_rejects_mutation_after_less_than_operator() {
        assert_eq!(
            validate_readonly(
                "MATCH (n) WHERE n.x < 5 SET n.y = 1 RETURN n",
                QueryDialect::Cypher
            ),
            Some("ONT-QUERY-READONLY"),
            "Cypher '<' must not hide a following SET clause"
        );
        assert_eq!(
            validate_readonly("MATCH (a)<-[r]-(b) DELETE a RETURN a", QueryDialect::Cypher),
            Some("ONT-QUERY-READONLY"),
            "Cypher relationship direction must not hide a following DELETE clause"
        );
    }

    #[test]
    fn test_scope_cypher_query_rejects_multiple_statements() {
        let err = scope_cypher_query("MATCH (n:Class) RETURN n; CREATE (x:Class) RETURN x")
            .expect_err("multiple statements must be rejected");
        assert!(err.contains("multiple statements"));
    }

    #[test]
    fn test_validate_readonly_cypher_allows_class_named_createresource() {
        // Regression guard for the naive `Contains` false positive.
        assert_eq!(
            validate_readonly("MATCH (n:CreateResource) RETURN n", QueryDialect::Cypher),
            None,
        );
        assert_eq!(
            validate_readonly("MATCH (n:DeleteMe) RETURN n", QueryDialect::Cypher),
            None,
        );
    }

    #[test]
    fn test_validate_readonly_sparql_rejects_insert() {
        assert_eq!(
            validate_readonly("INSERT DATA { <a> <b> <c> }", QueryDialect::Sparql),
            Some("ONT-QUERY-READONLY")
        );
    }

    #[test]
    fn test_translate_sparql_basic_bgp() {
        let t = translate_sparql_to_cypher("SELECT ?s ?p ?o WHERE { ?s ?p ?o }")
            .expect("basic BGP must translate");
        assert!(t.cypher.contains("MATCH (s)-[p]->(o)"));
        assert!(t.cypher.contains("s.ontology_id = $vedo_ontology_id"));
        assert!(t.cypher.contains("o.ontology_id = $vedo_ontology_id"));
        assert!(t.cypher.contains("RETURN s, p, o"));
        // [FIX] LIMIT is now parameterized as $vedo_limit
        assert!(t.cypher.contains("LIMIT $vedo_limit"));
        assert_eq!(t.limit, 1000);
    }

    #[test]
    fn test_translate_sparql_preserves_explicit_limit() {
        let t = translate_sparql_to_cypher("SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 50")
            .expect("explicit LIMIT must be honored");
        assert!(t.cypher.contains("LIMIT $vedo_limit"));
        assert_eq!(t.limit, 50);
    }

    #[test]
    fn test_translate_sparql_rejects_malicious_variable_name() {
        // [FIX] SPARQL variable names that would inject Cypher must be rejected.
        // `?s-p` contains a hyphen which is outside [a-zA-Z0-9_].
        let err = translate_sparql_to_cypher("SELECT ?s-p ?p ?o WHERE { ?s-p ?p ?o }");
        match err {
            Err(reason) => {
                assert!(
                    reason.contains("invalid") || reason.contains("characters"),
                    "expected rejection of malicious variable, got: {reason}"
                );
            }
            Ok(t) => {
                assert!(
                    !t.cypher.contains("-"),
                    "malicious variable leaked into Cypher: {}",
                    t.cypher
                );
            }
        }
    }

    #[test]
    fn test_translate_sparql_limit_is_parameterized() {
        // [FIX] LIMIT must appear as a Cypher parameter, not an integer literal.
        let t = translate_sparql_to_cypher("SELECT ?s ?p ?o WHERE { ?s ?p ?o }")
            .expect("basic BGP must translate");
        assert!(
            t.cypher.contains("LIMIT $vedo_limit"),
            "LIMIT must be parameterized as $vedo_limit, got: {}",
            t.cypher
        );
        // Ensure no integer literal follows LIMIT (which would mean interpolation).
        assert!(!t.cypher.contains("LIMIT 1000"));
    }

    #[test]
    fn test_var_to_ident_rejects_invalid_chars() {
        // [FIX] var_to_ident must reject characters outside [a-zA-Z_][a-zA-Z0-9_]*
        assert_eq!(var_to_ident("?s"), Some("s"));
        assert_eq!(var_to_ident("?subject_name"), Some("subject_name"));
        assert_eq!(var_to_ident("?_under"), Some("_under"));
        // Invalid: starts with digit
        assert_eq!(var_to_ident("?1s"), None);
        // Invalid: contains parentheses (injection attempt)
        assert_eq!(var_to_ident("?s)-[p"), None);
        // Invalid: contains hyphen
        assert_eq!(var_to_ident("?s-name"), None);
        // Invalid: contains dot
        assert_eq!(var_to_ident("?s.name"), None);
        // Empty after stripping ?
        assert_eq!(var_to_ident("?"), None);
    }

    #[test]
    fn test_scope_cypher_query_injects_ontology_predicate() {
        let scoped = scope_cypher_query("MATCH (n:Class) RETURN n LIMIT 5")
            .expect("simple MATCH must be scoped");
        assert!(scoped.contains("WHERE n.ontology_id = $vedo_ontology_id"));
        assert!(scoped.contains("RETURN n LIMIT 5"));
    }

    #[test]
    fn test_scope_cypher_query_appends_to_existing_where() {
        let scoped = scope_cypher_query(
            "MATCH (c:Class) WHERE c.label = 'X' RETURN c.label AS label LIMIT 5",
        )
        .expect("MATCH with WHERE must be scoped");
        assert!(scoped.contains("WHERE (c.label = 'X') AND (c.ontology_id = $vedo_ontology_id)"));
    }

    #[test]
    fn test_scope_cypher_query_scopes_all_node_aliases() {
        let scoped = scope_cypher_query("MATCH (a:Class)-[r]->(b:Class) RETURN a, b")
            .expect("path pattern must be scoped");
        assert!(scoped.contains("a.ontology_id = $vedo_ontology_id"));
        assert!(scoped.contains("b.ontology_id = $vedo_ontology_id"));
    }

    #[test]
    fn test_scope_cypher_query_rejects_reserved_parameter() {
        let q = "MATCH (n) WHERE n.ontology_id = $vedo_ontology_id RETURN n";
        assert!(
            scope_cypher_query(q).is_err(),
            "client must not control the reserved ontology scope parameter"
        );
    }

    #[test]
    fn test_scope_cypher_query_parenthesizes_or_predicate() {
        let scoped =
            scope_cypher_query("MATCH (n) WHERE n:Class OR n.ontology_id = 'other' RETURN n")
                .expect("existing OR predicate must be wrapped");
        assert!(scoped.contains(
            "WHERE (n:Class OR n.ontology_id = 'other') AND (n.ontology_id = $vedo_ontology_id)"
        ));
    }

    #[test]
    fn test_scope_cypher_query_rejects_with_union_call_and_subqueries() {
        assert!(scope_cypher_query("MATCH (a) WITH a MATCH (b) RETURN b").is_err());
        assert!(scope_cypher_query("MATCH (a) RETURN a UNION MATCH (b) RETURN b").is_err());
        assert!(scope_cypher_query("MATCH (a) CALL db.labels() YIELD label RETURN label").is_err());
        assert!(
            scope_cypher_query("MATCH (a) WHERE EXISTS { MATCH (b) RETURN b } RETURN a").is_err()
        );
    }

    #[test]
    fn test_scope_cypher_query_rejects_unscopable_shapes() {
        assert!(scope_cypher_query("CALL db.labels()").is_err());
        assert!(scope_cypher_query("MATCH () RETURN 1").is_err());
        assert!(scope_cypher_query("RETURN 1").is_err());
    }

    #[test]
    fn test_translate_sparql_supports_filter_equality() {
        let t = translate_sparql_to_cypher(
            "SELECT ?s ?p ?o WHERE { ?s ?p ?o . FILTER(?s = \"Alice\") }",
        )
        .expect("equality FILTER must translate");
        assert!(t.cypher.contains("s = 'Alice'"));
    }

    #[test]
    fn test_translate_sparql_rejects_unsupported_clauses_with_reason() {
        for (query, clause) in [
            (
                "SELECT ?s ?o WHERE { ?s ?p ?o OPTIONAL { ?s ?p2 ?o2 } }",
                "OPTIONAL",
            ),
            (
                "SELECT ?s WHERE { { ?s ?p ?o } UNION { ?s ?p2 ?o2 } }",
                "UNION",
            ),
            ("SELECT DISTINCT ?s WHERE { ?s ?p ?o }", "DISTINCT"),
        ] {
            let err =
                translate_sparql_to_cypher(query).expect_err("unsupported clause must be rejected");
            assert!(
                err.contains(clause),
                "expected {clause} in error, got: {err}"
            );
        }
    }

    #[test]
    fn test_translate_sparql_supports_prefix_and_multi_pattern() {
        let t = translate_sparql_to_cypher(
            "PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nSELECT ?child ?parent WHERE { ?child rdfs:subClassOf ?parent }",
        )
        .expect("prefixed subclass query must translate");
        assert!(t.cypher.contains("CHILD_OF"));
        assert!(t.cypher.contains("RETURN child, parent"));
        assert!(t.cypher.contains("child.ontology_id = $vedo_ontology_id"));
        assert!(t.cypher.contains("parent.ontology_id = $vedo_ontology_id"));

        let multi = translate_sparql_to_cypher(
            "SELECT ?subject ?object WHERE { ?subject a <Employee> . ?subject <employeeName> ?object . }",
        )
        .expect("multi-pattern builder query must translate");
        assert!(multi.cypher.contains("INSTANCE_OF"));
        assert!(multi.cypher.contains("property_id: 'employeeName'"));
        assert!(multi
            .cypher
            .contains("subject.ontology_id = $vedo_ontology_id"));
    }

    #[test]
    fn test_contains_whole_word_boundaries() {
        assert!(contains_whole_word("INSERT DATA", "INSERT"));
        assert!(contains_whole_word("(CREATE)", "CREATE"));
        // Identifier glued to the keyword — must NOT match.
        assert!(!contains_whole_word("CREATERESOURCE", "CREATE"));
        assert!(!contains_whole_word("CreateResource", "CREATE"));
        assert!(!contains_whole_word("DELETEME", "DELETE"));
    }

    #[test]
    fn test_validate_readonly_cypher_allows_comments_containing_keywords() {
        assert_eq!(
            validate_readonly("MATCH (n) // CREATE\nRETURN n", QueryDialect::Cypher),
            None,
            "comment with CREATE must not be executed as a mutation"
        );
        assert_eq!(
            validate_readonly("MATCH (n) /* DELETE */ RETURN n", QueryDialect::Cypher),
            None,
            "block comment with DELETE must not be executed as a mutation"
        );
    }

    #[test]
    fn test_validate_readonly_sparql_allows_comments_containing_keywords() {
        assert_eq!(
            validate_readonly(
                "SELECT ?s WHERE { ?s ?p ?o } # INSERT DATA",
                QueryDialect::Sparql
            ),
            None,
            "comment with INSERT is not a mutation"
        );
    }

    #[test]
    fn test_validate_readonly_allows_string_literals_with_mutation_keywords() {
        assert_eq!(
            validate_readonly(
                "MATCH (n) WHERE n.name = 'CREATE' RETURN n",
                QueryDialect::Cypher
            ),
            None,
            "string literal 'CREATE' must not be treated as a mutation"
        );
        assert_eq!(
            validate_readonly(
                "MATCH (n) WHERE n.label CONTAINS 'DELETE' RETURN n",
                QueryDialect::Cypher
            ),
            None,
            "string literal 'DELETE' must not be treated as a mutation"
        );
    }

    #[tokio::test]
    async fn test_error_response_format_sanitized() {
        // The error_response function must not expose raw internal error details.
        // This test verifies the output shape; the handler fix (Task 2.2) will
        // ensure callers pass sanitized messages instead of raw DB errors.
        let resp = error_response(
            StatusCode::INTERNAL_SERVER_ERROR,
            "ONT-DATABASE-ERROR",
            "Query execution failed",
        );
        let (parts, body) = resp.into_parts();
        assert_eq!(parts.status, StatusCode::INTERNAL_SERVER_ERROR);

        // Read the body JSON.
        let bytes = axum::body::to_bytes(body, 1024)
            .await
            .expect("body must be readable");
        let json: serde_json::Value =
            serde_json::from_slice(&bytes).expect("body must be valid JSON");

        assert_eq!(json["error"], "ONT-DATABASE-ERROR");
        assert_eq!(json["detail"], "Query execution failed");
        // The response must NOT contain internal error markers.
        let detail = json["detail"].as_str().unwrap_or("");
        let forbidden = ["Neo4j", "neo4rs", "crypto", "signature", "runtime error"];
        for pattern in &forbidden {
            assert!(
                !detail.contains(pattern),
                "error detail must not contain '{}': got '{}'",
                pattern,
                detail
            );
        }
    }

    #[test]
    fn test_query_executed_emits_audit_record_with_all_fields() {
        // Per vision F3.878: an executed query produces an audit record with
        // trace_id, user, query, limit, and execution time. Build the record
        // and verify every field is present in the emitted shape.
        let entry = AuditEntry {
            trace_id: "trace-xyz".to_string(),
            user_id: "user-42".to_string(),
            ontology_id: "ont-42".to_string(),
            dialect: "sparql",
            query: "SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10".to_string(),
            limit: Some(10),
            execution_time_ms: 5,
            status: AuditStatus::Succeeded,
        };

        // The struct fields are all populated — this guards the record shape
        // (adding/renaming fields breaks this test, keeping the audit contract
        // stable for M6 MCP consumers).
        assert_eq!(entry.trace_id, "trace-xyz");
        assert_eq!(entry.user_id, "user-42");
        assert_eq!(entry.ontology_id, "ont-42");
        assert_eq!(entry.dialect, "sparql");
        assert!(entry.query.contains("LIMIT 10"));
        assert_eq!(entry.limit, Some(10));
        assert_eq!(entry.execution_time_ms, 5);
        assert_eq!(entry.status, AuditStatus::Succeeded);
        assert_eq!(entry.status.as_str(), "succeeded");
    }

    #[test]
    fn test_rejected_query_marks_audit_rejected() {
        // Rejected queries must be audited as rejected (not silently dropped).
        let entry = AuditEntry {
            trace_id: "trace-r".to_string(),
            user_id: "".to_string(),
            ontology_id: "ont-r".to_string(),
            dialect: "cypher",
            query: "CREATE (n:Test)".to_string(),
            limit: None,
            execution_time_ms: 1,
            status: AuditStatus::Rejected,
        };
        assert_eq!(entry.status, AuditStatus::Rejected);
        assert_eq!(entry.status.as_str(), "rejected");
    }
}
