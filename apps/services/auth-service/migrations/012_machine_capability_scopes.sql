-- Migration 012: Machine principals and capability scopes
-- Per ADR-DES.SECURITY.agent-autonomy-boundary and ADR-DES.API.write-path-invariant.
-- Human roles remain in memberships/realm roles; capability scopes apply only
-- to machine principals (service accounts / agent clients).

CREATE TABLE IF NOT EXISTS machine_principals (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    client_id          TEXT NOT NULL UNIQUE,
    service_account_id TEXT NOT NULL DEFAULT '',
    tenant_id          TEXT NOT NULL DEFAULT '',
    project_id         UUID,
    active             BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS capability_scopes (
    scope       TEXT PRIMARY KEY,
    description TEXT NOT NULL,
    grantable   BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO capability_scopes (scope, description, grantable) VALUES
    ('read', 'Read-only model fragments and query execution', TRUE),
    ('propose:abox', 'Create-only ABox drafts inside an agent sandbox', TRUE),
    ('propose:tbox', 'Create-only TBox drafts inside an agent sandbox', TRUE),
    ('mr:create', 'Open a Merge Request from a proposal branch', TRUE),
    ('write:direct', 'Direct live-ontology writes (never grantable to machine principals)', FALSE),
    ('merge:self', 'Self-merge outside a sandbox (never grantable to machine principals)', FALSE),
    ('publish:public', 'Public release publication (never grantable to machine principals)', FALSE)
ON CONFLICT (scope) DO NOTHING;

CREATE TABLE IF NOT EXISTS machine_principal_scopes (
    principal_id UUID NOT NULL REFERENCES machine_principals(id) ON DELETE CASCADE,
    scope        TEXT NOT NULL REFERENCES capability_scopes(scope),
    project_id   UUID,
    granted_by   TEXT NOT NULL DEFAULT '',
    granted_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (principal_id, scope, project_id)
);

-- Denied scopes can never be persisted as grants.
CREATE OR REPLACE FUNCTION reject_denied_capability_scope() RETURNS trigger AS $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM capability_scopes WHERE scope = NEW.scope AND grantable = TRUE) THEN
        RAISE EXCEPTION 'capability scope % is not grantable to machine principals', NEW.scope;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_reject_denied_capability_scope ON machine_principal_scopes;
CREATE TRIGGER trg_reject_denied_capability_scope
    BEFORE INSERT OR UPDATE ON machine_principal_scopes
    FOR EACH ROW EXECUTE FUNCTION reject_denied_capability_scope();

CREATE INDEX IF NOT EXISTS idx_machine_principals_tenant ON machine_principals(tenant_id);
CREATE INDEX IF NOT EXISTS idx_machine_principal_scopes_principal ON machine_principal_scopes(principal_id);
