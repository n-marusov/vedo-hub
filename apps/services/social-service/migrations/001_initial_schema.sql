-- Migration 001: Social service initial schema
-- Owner: social-service (ADR-DES.INFRA.publishing-extension).
-- DOI and release metadata live in publisher-service / PublishedSnapshot; this
-- schema stores only social display metadata and financial records.
-- All statements are idempotent so the service can apply them on startup.

CREATE TABLE IF NOT EXISTS author_profiles (
    handle             TEXT PRIMARY KEY,
    display_name       TEXT NOT NULL,
    bio                TEXT NOT NULL DEFAULT '',
    avatar_url         TEXT NOT NULL DEFAULT '',
    rating             NUMERIC(3, 2) NOT NULL DEFAULT 0,
    fork_count         INT NOT NULL DEFAULT 0,
    contribution_count INT NOT NULL DEFAULT 0,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stars (
    project_id TEXT NOT NULL,
    user_id    TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_stars_project ON stars(project_id);

CREATE TABLE IF NOT EXISTS issues (
    id          TEXT PRIMARY KEY,
    project_id  TEXT NOT NULL,
    author_id   TEXT NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL DEFAULT '',
    template_id TEXT NOT NULL DEFAULT '',
    status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT issues_title_not_blank CHECK (length(btrim(title)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_issues_project ON issues(project_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_issues_status ON issues(project_id, status);

CREATE TABLE IF NOT EXISTS sponsorship_tiers (
    handle       TEXT NOT NULL REFERENCES author_profiles(handle) ON DELETE CASCADE,
    id           TEXT NOT NULL,
    label        TEXT NOT NULL,
    amount       TEXT NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (handle, id)
);

CREATE TABLE IF NOT EXISTS sponsorships (
    id           TEXT PRIMARY KEY,
    handle       TEXT NOT NULL REFERENCES author_profiles(handle) ON DELETE CASCADE,
    sponsor_id   TEXT NOT NULL,
    tier_id      TEXT NOT NULL,
    amount       TEXT NOT NULL,
    status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed', 'refunded')),
    provider_ref TEXT NOT NULL DEFAULT '',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    FOREIGN KEY (handle, tier_id) REFERENCES sponsorship_tiers(handle, id)
);

CREATE INDEX IF NOT EXISTS idx_sponsorships_handle ON sponsorships(handle);
CREATE INDEX IF NOT EXISTS idx_sponsorships_sponsor ON sponsorships(sponsor_id);

CREATE TABLE IF NOT EXISTS commissions (
    id           TEXT PRIMARY KEY,
    owner_id     TEXT NOT NULL,
    project_id   TEXT NOT NULL DEFAULT '',
    title        TEXT NOT NULL,
    amount       TEXT NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    status       TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'pending', 'paid', 'cancelled')),
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_commissions_owner ON commissions(owner_id);

CREATE TABLE IF NOT EXISTS commission_payouts (
    id            TEXT PRIMARY KEY,
    commission_id TEXT NOT NULL REFERENCES commissions(id) ON DELETE CASCADE,
    owner_id      TEXT NOT NULL,
    amount        TEXT NOT NULL,
    amount_minor  BIGINT NOT NULL CHECK (amount_minor > 0),
    status        TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested', 'processing', 'paid', 'failed')),
    provider_ref  TEXT NOT NULL DEFAULT '',
    requested_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_commission_payouts_owner ON commission_payouts(owner_id);
