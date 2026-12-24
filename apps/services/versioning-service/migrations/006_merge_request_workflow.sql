-- Migration 006: Merge request workflow metadata, notes, and approvals.

ALTER TABLE merge_requests ADD COLUMN IF NOT EXISTS author_name TEXT NOT NULL DEFAULT '';
ALTER TABLE merge_requests ADD COLUMN IF NOT EXISTS merge_status TEXT NOT NULL DEFAULT 'mergeable';
ALTER TABLE merge_requests ADD COLUMN IF NOT EXISTS checks_status TEXT NOT NULL DEFAULT 'passed';
ALTER TABLE merge_requests ADD COLUMN IF NOT EXISTS required_approvals INTEGER NOT NULL DEFAULT 1;
ALTER TABLE merge_requests ADD COLUMN IF NOT EXISTS merge_commit_id UUID REFERENCES commits(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS merge_request_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merge_request_id UUID NOT NULL REFERENCES merge_requests(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL DEFAULT '',
    body TEXT NOT NULL,
    parent_note_id UUID REFERENCES merge_request_notes(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_merge_request_notes_mr ON merge_request_notes(merge_request_id);

CREATE TABLE IF NOT EXISTS merge_request_approvals (
    merge_request_id UUID NOT NULL REFERENCES merge_requests(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL DEFAULT '',
    state TEXT NOT NULL DEFAULT 'approved',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (merge_request_id, user_id)
);
