-- Migration 004: Workspace draft state (KI-071).
-- Owner: api-gateway. Draft change sets are coordination records only — they
-- never write to ontology-service or Neo4j (ADR-DES.API.write-path-invariant).
-- Scoped by the authenticated project/ontology id resolved at the gateway.

CREATE TABLE IF NOT EXISTS ontology_drafts (
    ontology_id  TEXT PRIMARY KEY,
    project_id   TEXT NOT NULL DEFAULT '',
    updated_by   TEXT NOT NULL DEFAULT '',
    changes      JSONB NOT NULL DEFAULT '{}'::jsonb,
    change_count INT NOT NULL DEFAULT 0,
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ontology_drafts_project
    ON ontology_drafts(project_id);
