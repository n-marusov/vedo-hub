-- Migration 005: Agent sandboxes, create-only proposals, and MR metadata
-- Per ADR-DES.SECURITY.agent-autonomy-boundary, ADR-DES.API.write-path-invariant,
-- and ADR-DES.PROCESS.merge-request-strategy.

CREATE TABLE IF NOT EXISTS agent_sandboxes (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id      UUID NOT NULL,
    client_id       TEXT NOT NULL,
    name            TEXT NOT NULL,
    branch_name     TEXT NOT NULL,
    base_commit_id  UUID,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'rejected')),
    policy_version  TEXT NOT NULL DEFAULT 'v1',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_id, client_id, name)
);

CREATE INDEX IF NOT EXISTS idx_agent_sandboxes_project ON agent_sandboxes(project_id);

CREATE TABLE IF NOT EXISTS agent_proposals (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sandbox_id       UUID NOT NULL REFERENCES agent_sandboxes(id) ON DELETE CASCADE,
    entity_type      TEXT NOT NULL CHECK (entity_type IN ('class', 'property', 'individual', 'annotation')),
    payload          JSONB NOT NULL,
    status           TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'gate_passed', 'gate_rejected', 'accepted')),
    branch_name      TEXT NOT NULL,
    commit_id        UUID,
    gate_decision    JSONB,
    gate_actor       TEXT NOT NULL DEFAULT '',
    policy_version   TEXT NOT NULL DEFAULT 'v1',
    base_commit_id   UUID,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_agent_proposals_sandbox ON agent_proposals(sandbox_id);
CREATE INDEX IF NOT EXISTS idx_agent_proposals_status ON agent_proposals(status);

CREATE TABLE IF NOT EXISTS merge_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id       UUID NOT NULL,
    iid              BIGINT NOT NULL,
    title            TEXT NOT NULL,
    description      TEXT NOT NULL DEFAULT '',
    source_branch    TEXT NOT NULL,
    target_branch    TEXT NOT NULL,
    author_id        TEXT NOT NULL,
    state            TEXT NOT NULL DEFAULT 'opened' CHECK (state IN ('opened', 'merged', 'closed')),
    sandbox_id       UUID REFERENCES agent_sandboxes(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (project_id, iid)
);

CREATE INDEX IF NOT EXISTS idx_merge_requests_project ON merge_requests(project_id);
CREATE INDEX IF NOT EXISTS idx_merge_requests_state ON merge_requests(project_id, state);
