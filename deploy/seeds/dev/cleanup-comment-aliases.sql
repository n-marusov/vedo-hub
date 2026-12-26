-- Idempotent cleanup of legacy comment rows written under a project id before
-- comments were canonicalized onto the paired ontology id (KI-048).
--
-- Invoked by deploy/seeds/dev/ensure-dbs.sh with:
--   psql -v project_id=<project.id> -v ontology_id=<project.ontology_id>
--
-- Behaviour per project alias:
--   1. Normalize ontology-level entity_id aliases to the canonical ontology id.
--   2. For every legacy top-level thread under project_id that already exists
--      under ontology_id, reparent unique replies onto the canonical root,
--      delete duplicate replies, then delete the duplicate project root.
--   3. Move every remaining legacy row to the canonical ontology_id.
-- Re-running the script is a no-op once no rows remain under project_id.

\set ON_ERROR_STOP on
BEGIN;

UPDATE comments
SET entity_id = :'ontology_id'
WHERE ontology_id IN (:'project_id', :'ontology_id')
  AND entity_id = :'project_id';

SELECT count(*) AS before_count
FROM comments \gset
SELECT count(*) AS before_alias_count
FROM comments
WHERE ontology_id = :'project_id' \gset

CREATE TEMP TABLE _comment_dup_roots ON COMMIT DROP AS
SELECT DISTINCT ON (p.id)
       p.id AS project_root_id,
       c.id AS canonical_root_id
FROM comments p
JOIN comments c
  ON c.ontology_id = :'ontology_id'
 AND c.parent_comment_id IS NULL
 AND c.entity_id = p.entity_id
 AND c.entity_type = p.entity_type
 AND c.author_id = p.author_id
 AND c.body = p.body
WHERE p.ontology_id = :'project_id'
  AND p.parent_comment_id IS NULL
ORDER BY p.id, c.created_at, c.id;

CREATE TEMP TABLE _comment_dup_replies ON COMMIT DROP AS
SELECT DISTINCT ON (r.id)
       r.id AS project_reply_id
FROM comments r
JOIN _comment_dup_roots d
  ON r.parent_comment_id = d.project_root_id
JOIN comments c
  ON c.ontology_id = :'ontology_id'
 AND c.parent_comment_id = d.canonical_root_id
 AND c.entity_id = r.entity_id
 AND c.entity_type = r.entity_type
 AND c.author_id = r.author_id
 AND c.body = r.body
WHERE r.ontology_id = :'project_id'
ORDER BY r.id, c.created_at, c.id;

UPDATE comments r
SET parent_comment_id = d.canonical_root_id,
    ontology_id = :'ontology_id'
FROM _comment_dup_roots d
WHERE r.ontology_id = :'project_id'
  AND r.parent_comment_id = d.project_root_id
  AND NOT EXISTS (
    SELECT 1 FROM _comment_dup_replies dup WHERE dup.project_reply_id = r.id
  );

DELETE FROM comments
WHERE id IN (SELECT project_reply_id FROM _comment_dup_replies);

DELETE FROM comments
WHERE id IN (SELECT project_root_id FROM _comment_dup_roots);

UPDATE comments
SET ontology_id = :'ontology_id'
WHERE ontology_id = :'project_id';

SELECT count(*) AS after_count
FROM comments \gset
SELECT count(*) AS remaining_alias_count
FROM comments
WHERE ontology_id = :'project_id' \gset

SELECT (:'before_count'::bigint - :'after_count'::bigint) AS removed_count,
       (:'before_alias_count'::bigint - (:'before_count'::bigint - :'after_count'::bigint)) AS moved_count \gset

COMMIT;

\echo [cleanup] comment_alias project_id=:project_id ontology_id=:ontology_id before=:before_count after=:after_count alias_rows=:before_alias_count moved=:moved_count removed=:removed_count remaining_alias=:remaining_alias_count
