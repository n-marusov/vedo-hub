-- Migration 002: Author ontology links (KI-049)
-- Links an author profile to real project/ontology identifiers. Rows are
-- registered by deploy/seeds/dev/seed.mjs with the actual VEDO Demos project
-- and ontology UUIDs; social-service never hardcodes demo project IDs.
-- Idempotent: safe to apply on startup and on repeated seed runs.

CREATE TABLE IF NOT EXISTS author_ontologies (
    handle        TEXT NOT NULL REFERENCES author_profiles(handle) ON DELETE CASCADE,
    project_id    TEXT NOT NULL,
    ontology_id   TEXT NOT NULL,
    name          TEXT NOT NULL,
    description   TEXT NOT NULL DEFAULT '',
    visibility    TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private')),
    release_count INT NOT NULL DEFAULT 0,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (handle, project_id)
);

CREATE INDEX IF NOT EXISTS idx_author_ontologies_handle ON author_ontologies(handle);
