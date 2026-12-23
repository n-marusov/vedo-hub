-- Migration 001: MCP audit log and access log
-- Owner: support-service (Support DB)
-- Per ADR-DES.DATA.mcp-audit-strategy and REQ-FR-integration.boundary.audit-log-content.
-- Every MCP tool call records metadata (no secrets / no full sensitive payloads).
-- Sensitive response bodies are truncated and stored out-of-line in object storage.
-- Access to audit logs is itself audited in mcp_audit_access_log.

CREATE TABLE IF NOT EXISTS mcp_audit_logs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        TEXT NOT NULL,
    user_id          TEXT NOT NULL,
    client_id        TEXT NOT NULL DEFAULT '',
    tool_name        TEXT NOT NULL,
    parameters       JSONB NOT NULL DEFAULT '{}'::jsonb,
    request_preview  TEXT NOT NULL DEFAULT '',
    response_preview TEXT NOT NULL DEFAULT '',
    s3_link          TEXT NOT NULL DEFAULT '',
    trace_id         TEXT NOT NULL DEFAULT '',
    status           TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'denied', 'error')),
    duration_ms      BIGINT NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_tenant_created ON mcp_audit_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_user ON mcp_audit_logs(tenant_id, user_id);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_tool ON mcp_audit_logs(tenant_id, tool_name);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_status ON mcp_audit_logs(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_trace ON mcp_audit_logs(trace_id);

CREATE TABLE IF NOT EXISTS mcp_audit_access_log (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    TEXT NOT NULL,
    actor_id     TEXT NOT NULL,
    action       TEXT NOT NULL CHECK (action IN ('list', 'read', 'export', 'access_denied')),
    filter       JSONB NOT NULL DEFAULT '{}'::jsonb,
    audit_log_id UUID REFERENCES mcp_audit_logs(id) ON DELETE SET NULL,
    trace_id     TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_access_tenant_created ON mcp_audit_access_log(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_access_actor ON mcp_audit_access_log(tenant_id, actor_id);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_access_audit_log ON mcp_audit_access_log(audit_log_id);

-- Retention: audit logs are retained for 13 months (configurable via
-- MCP_AUDIT_RETENTION_DAYS); access logs are retained for 13 months as well.
-- Cleanup runs as a scheduled retention job against created_at.
