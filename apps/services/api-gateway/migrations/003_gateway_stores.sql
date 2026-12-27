-- Migration 003: Gateway-owned dev stores (vedo_gateway).
-- Owner: api-gateway. Every table here is owned and accessed only by
-- api-gateway; no other service reads or writes vedo_gateway.
--
-- Ownership note (KI-044, Task 22): versioning-service migration 005
-- (apps/services/versioning-service/migrations/005_agent_sandbox_proposals.sql)
-- defines agent_sandboxes/agent_proposals in vedo_versioning for the
-- versioning domain. The gateway persists its own agent sandbox, policy and
-- audit state in vedo_gateway (these tables) and never accesses
-- vedo_versioning directly. Consolidation of agent-store ownership into a
-- single service schema is deferred to a future service-ownership migration;
-- until then these tables are the authoritative gateway store.

-- ── Inbox ────────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS inbox_items (
    user_id           TEXT NOT NULL,
    id                TEXT NOT NULL,
    kind              TEXT NOT NULL,
    title             TEXT NOT NULL DEFAULT '',
    subtitle          TEXT NOT NULL DEFAULT '',
    project_id        TEXT NOT NULL DEFAULT '',
    merge_request_iid INT,
    comment_id        TEXT NOT NULL DEFAULT '',
    check_id          TEXT NOT NULL DEFAULT '',
    deep_link         TEXT NOT NULL DEFAULT '',
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    read              BOOLEAN NOT NULL DEFAULT FALSE,
    done              BOOLEAN NOT NULL DEFAULT FALSE,
    PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_inbox_items_user_created
    ON inbox_items(user_id, created_at DESC);

-- ── Validation history ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS validation_history (
    id             TEXT PRIMARY KEY,
    project_id     TEXT NOT NULL,
    status         TEXT NOT NULL CHECK (status IN ('passed', 'failed')),
    blocking_count INT NOT NULL DEFAULT 0,
    warning_count  INT NOT NULL DEFAULT 0,
    commit_id      TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_validation_history_project_created
    ON validation_history(project_id, created_at DESC);

-- ── Agent sandboxes, proposals, policies, audits ─────────────────────────────
CREATE TABLE IF NOT EXISTS agent_sandboxes (
    id             TEXT PRIMARY KEY,
    project_id     TEXT NOT NULL,
    client_id      TEXT NOT NULL,
    name           TEXT NOT NULL,
    branch_name    TEXT NOT NULL,
    base_commit_id TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived', 'rejected')),
    policy_version TEXT NOT NULL DEFAULT 'v1',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gateway_agent_sandboxes_project
    ON agent_sandboxes(project_id);

CREATE TABLE IF NOT EXISTS agent_proposals (
    id             TEXT PRIMARY KEY,
    sandbox_id     TEXT NOT NULL REFERENCES agent_sandboxes(id) ON DELETE CASCADE,
    entity_type    TEXT NOT NULL CHECK (entity_type IN ('class', 'property', 'individual', 'annotation')),
    payload        JSONB NOT NULL DEFAULT '{}'::jsonb,
    status         TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft', 'gate_passed', 'gate_rejected', 'accepted', 'merged')),
    branch_name    TEXT NOT NULL DEFAULT '',
    commit_id      TEXT NOT NULL DEFAULT '',
    gate_decision  JSONB,
    gate_actor     TEXT NOT NULL DEFAULT '',
    policy_version TEXT NOT NULL DEFAULT 'v1',
    base_commit_id TEXT NOT NULL DEFAULT '',
    accepted_by    TEXT NOT NULL DEFAULT '',
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gateway_agent_proposals_sandbox
    ON agent_proposals(sandbox_id);

CREATE TABLE IF NOT EXISTS agent_policies (
    project_id     TEXT PRIMARY KEY,
    allowed_scopes TEXT[] NOT NULL DEFAULT '{}',
    denied_scopes  TEXT[] NOT NULL DEFAULT '{}',
    version        TEXT NOT NULL DEFAULT 'v1',
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS agent_audits (
    id             TEXT PRIMARY KEY,
    project_id     TEXT NOT NULL,
    action         TEXT NOT NULL,
    decision       TEXT NOT NULL,
    actor          TEXT NOT NULL,
    policy_version TEXT NOT NULL DEFAULT '',
    base_commit_id TEXT NOT NULL DEFAULT '',
    details        JSONB,
    at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_gateway_agent_audits_project_at
    ON agent_audits(project_id, at);

-- ── Refinement history ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refinement_history (
    sequence_id TEXT PRIMARY KEY,
    ontology_id TEXT NOT NULL,
    iteration   INT NOT NULL DEFAULT 0,
    history     JSONB NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── MCP audit access logs ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mcp_audit_access_logs (
    id           TEXT PRIMARY KEY,
    tenant_id    TEXT NOT NULL DEFAULT '',
    actor_id     TEXT NOT NULL DEFAULT '',
    action       TEXT NOT NULL,
    filter       JSONB,
    audit_log_id TEXT NOT NULL DEFAULT '',
    trace_id     TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_access_created
    ON mcp_audit_access_logs(created_at DESC);
