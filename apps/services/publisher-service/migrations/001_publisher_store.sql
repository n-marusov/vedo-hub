-- Migration 001: publisher-service metadata store (`vedo_publisher` database)
--
-- Owner: publisher-service. Snapshots, project releases and deployment
-- metadata persist here so they survive service restarts. Snapshot payload
-- object storage remains M11/KI-001; only metadata and storage_path are kept.
--
-- Validates: ADR-DES.INFRA.ontology-publishing
-- Validates: UC-io.publish.publish-ontology-snapshot

CREATE TABLE IF NOT EXISTS snapshots (
    id           TEXT PRIMARY KEY,
    ontology_id  TEXT NOT NULL,
    branch_id    TEXT,
    commit_id    TEXT,
    status       TEXT NOT NULL CHECK (status IN ('creating', 'published', 'failed', 'retired')),
    created_at   TIMESTAMPTZ NOT NULL,
    size_bytes   BIGINT NOT NULL DEFAULT 0,
    storage_path TEXT NOT NULL,
    format       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_snapshots_ontology_created
    ON snapshots(ontology_id, created_at DESC);

CREATE TABLE IF NOT EXISTS releases (
    id           TEXT PRIMARY KEY,
    project_id   TEXT NOT NULL,
    tag_name     TEXT NOT NULL,
    name         TEXT NOT NULL,
    description  TEXT NOT NULL DEFAULT '',
    commit_id    TEXT NOT NULL,
    visibility   TEXT NOT NULL CHECK (visibility IN ('public', 'private')),
    doi          TEXT,
    published_by TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL,
    changelog    JSONB NOT NULL DEFAULT '[]'::jsonb,
    previous_tag TEXT,
    public_url   TEXT,
    UNIQUE (project_id, tag_name)
);

CREATE INDEX IF NOT EXISTS idx_releases_project_created
    ON releases(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS deployments (
    id                 TEXT PRIMARY KEY,
    project_id         TEXT NOT NULL,
    url                TEXT NOT NULL,
    status             TEXT NOT NULL,
    version            TEXT NOT NULL,
    commit_id          TEXT NOT NULL,
    ontology_id        TEXT NOT NULL,
    ontology_name      TEXT NOT NULL,
    deployed_at        TIMESTAMPTZ NOT NULL,
    deployed_by        TEXT NOT NULL,
    failure_reason     TEXT,
    previous_version   TEXT,
    previous_available BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_deployments_project_deployed
    ON deployments(project_id, deployed_at DESC);
CREATE INDEX IF NOT EXISTS idx_deployments_project_commit
    ON deployments(project_id, commit_id);
