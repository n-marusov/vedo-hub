-- Migration 001: Saved SPARQL queries and query export jobs
-- Owner: api-gateway (query library surface, ADR-DES.DATA.query-export-strategy)
-- Saved queries are scoped to a project and owned by the JWT user_id.
-- Export jobs are always user-scoped; download access is checked against user_id.

CREATE TABLE IF NOT EXISTS saved_queries (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     TEXT NOT NULL,
    project_id  UUID NOT NULL,
    name        TEXT NOT NULL,
    dialect     TEXT NOT NULL DEFAULT 'sparql' CHECK (dialect IN ('sparql', 'cypher')),
    query_text  TEXT NOT NULL,
    visibility  TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'project')),
    tags        TEXT[] NOT NULL DEFAULT '{}',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT saved_queries_name_not_blank CHECK (length(btrim(name)) > 0),
    CONSTRAINT saved_queries_query_not_blank CHECK (length(btrim(query_text)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_saved_queries_project ON saved_queries(project_id);
CREATE INDEX IF NOT EXISTS idx_saved_queries_user_project ON saved_queries(user_id, project_id);
CREATE INDEX IF NOT EXISTS idx_saved_queries_tags ON saved_queries USING GIN(tags);

CREATE TABLE IF NOT EXISTS query_exports (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id        TEXT NOT NULL UNIQUE,
    user_id       TEXT NOT NULL,
    project_id    UUID NOT NULL,
    query_text    TEXT NOT NULL,
    format        TEXT NOT NULL DEFAULT 'sparql' CHECK (format IN ('sparql', 'cypher', 'csv', 'json', 'turtle')),
    status        TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'completed', 'failed', 'expired')),
    error_message TEXT,
    result_path   TEXT,
    result_bytes  BIGINT,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at  TIMESTAMPTZ,
    expires_at    TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);

CREATE INDEX IF NOT EXISTS idx_query_exports_user ON query_exports(user_id);
CREATE INDEX IF NOT EXISTS idx_query_exports_status ON query_exports(status);
CREATE INDEX IF NOT EXISTS idx_query_exports_expires ON query_exports(expires_at);
CREATE INDEX IF NOT EXISTS idx_query_exports_project ON query_exports(project_id);

-- Retention: completed export jobs are downloadable for 7 days; job metadata is
-- purged after 30 days. Cleanup hooks run against expires_at / created_at.
-- Rate limiting is enforced at the gateway before inserting a new job row.
