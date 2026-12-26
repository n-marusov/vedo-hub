-- Migration 001: MCP audit log (mcp-server-owned `vedo_mcp` database)
--
-- Owner: mcp-server. This migration is intentionally NOT applied to the
-- support-service database: support-service has no runnable binary and is not
-- part of docker-compose. See the drift note at the top of audit.go for the
-- ADR-DES.DATA.mcp-audit-strategy deviation (dedicated vedo_mcp DB instead of
-- the Support DB, inline truncated response preview instead of S3/MinIO).
--
-- Validates: REQ-FR-integration.boundary.audit-log-content
-- Validates: REQ-NFR-security.security.audit-masking

CREATE TABLE IF NOT EXISTS mcp_audit_logs (
    id                 TEXT PRIMARY KEY,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    tenant_id          TEXT NOT NULL DEFAULT '',
    user_id            TEXT NOT NULL DEFAULT '',
    client_id          TEXT NOT NULL DEFAULT '',
    tool_name          TEXT NOT NULL,
    parameters         JSONB NOT NULL DEFAULT '{}'::jsonb,
    request_preview    TEXT NOT NULL DEFAULT '',
    response_truncated TEXT NOT NULL DEFAULT '',
    response_full_url  TEXT NOT NULL DEFAULT '',
    status             TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'denied', 'error')),
    trace_id           TEXT NOT NULL DEFAULT '',
    duration_ms        BIGINT NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_created ON mcp_audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_tenant_created ON mcp_audit_logs(tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_user ON mcp_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_tool ON mcp_audit_logs(tool_name);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_status ON mcp_audit_logs(status);
CREATE INDEX IF NOT EXISTS idx_mcp_audit_logs_trace ON mcp_audit_logs(trace_id);
