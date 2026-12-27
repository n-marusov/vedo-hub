-- Migration 002: Persist query export job archives (vedo_queries).
-- Owner: api-gateway (query library surface, ADR-DES.DATA.query-export-strategy).
-- Migration 001 creates query_exports metadata; this adds the archive payload
-- so export downloads survive api-gateway restarts.

ALTER TABLE query_exports
    ADD COLUMN IF NOT EXISTS filename TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS archive_bytes BYTEA,
    ADD COLUMN IF NOT EXISTS query_count INT NOT NULL DEFAULT 0;

-- The handler exposes "ready" for completed exports; allow it alongside the
-- queued/running/completed/failed/expired lifecycle values.
ALTER TABLE query_exports DROP CONSTRAINT IF EXISTS query_exports_status_check;
ALTER TABLE query_exports
    ADD CONSTRAINT query_exports_status_check
    CHECK (status IN ('queued', 'running', 'ready', 'completed', 'failed', 'expired'));
