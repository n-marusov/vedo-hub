// REST API client for versioning service (commits, branches, tags, diffs).
//
// GitLab-aligned project-scoped surface (ADR-DES.API.rest-gitlab-alignment):
//   /api/v1/projects/{pid}/repository/commits|branches|protected_branches
// Project ↔ Ontology is 1:1; callers pass the project/ontology id as pid.

import {
  apiRequest,
  asNumber,
  asString,
  extractList,
  newIdempotencyKey,
  withQuery
} from '@/api/http'

// ── Types ──────────────────────────────────────────────────────────────────────────

export interface CommitSummary {
  id: string
  branchId: string
  parentCommitId: string | null
  message: string
  authorId: string
  authorName: string
  totalChanges: number
  createdAt: string
}

export interface BranchInfo {
  id: string
  name: string
  ontologyId: string
  headCommitId: string | null
  createdAt: string
  isProtected: boolean
  lastCommitMessage: string | null
  lastCommitAuthor: string | null
  aheadCount: number
  behindCount: number
}

export interface TagInfo {
  id: string
  name: string
  commitId: string
  message: string
  authorName: string
  createdAt: string
}

export interface RefInfo {
  name: string
  type: 'branch' | 'tag' | 'commit'
  commitId: string | null
  isProtected: boolean
  isHead?: boolean
  /** Commit message/author/date for commit refs rendered in switchers. */
  message?: string | null
  authorName?: string | null
  createdAt?: string | null
}

export interface ProtectedBranchInfo {
  name: string
  pushAccessLevel: string
  mergeAccessLevel: string
  allowForcePush: boolean
}

export interface RevisionChange {
  entityId: string
  entityType: string
  entityLabel: string
  changeType: string
  field: string
  oldValue: string | null
  newValue: string | null
}

export interface CompareRevisionsResult {
  additions: number
  deletions: number
  changes: RevisionChange[]
}

export interface EntityHistoryEntry {
  commitId: string
  authorName: string
  message: string
  createdAt: string
  changeType: string
  changes: RevisionChange[]
}

export interface EntityBlameEntry {
  entityId: string
  axiomId: string
  commitId: string
  authorName: string
  message: string
  createdAt: string
}

interface RawRecord {
  [key: string]: unknown
}

export function normalizeCommit(raw: RawRecord): CommitSummary {
  return {
    id: asString(raw.id ?? raw.sha ?? raw.commit_id),
    branchId: asString(raw.branchId ?? raw.branch_id),
    parentCommitId: (raw.parentCommitId ?? raw.parent_commit_id ?? raw.parent) as string | null,
    message: asString(raw.message ?? raw.title),
    authorId: asString(raw.authorId ?? raw.author_id),
    authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
    totalChanges: asNumber(raw.totalChanges ?? raw.total_changes),
    createdAt: asString(raw.createdAt ?? raw.created_at ?? raw.committed_date)
  }
}

function normalizeBranch(raw: RawRecord): BranchInfo {
  return {
    id: asString(raw.id ?? raw.name),
    name: asString(raw.name),
    ontologyId: asString(raw.ontologyId ?? raw.ontology_id ?? raw.project_id),
    headCommitId: (raw.headCommitId ??
      raw.head_commit_id ??
      (raw.commit as RawRecord | undefined)?.id) as string | null,
    createdAt: asString(raw.createdAt ?? raw.created_at),
    isProtected: Boolean(raw.isProtected ?? raw.is_protected ?? raw.protected),
    lastCommitMessage: (raw.lastCommitMessage ?? raw.last_commit_message) as string | null,
    lastCommitAuthor: (raw.lastCommitAuthor ?? raw.last_commit_author) as string | null,
    aheadCount: asNumber(raw.aheadCount ?? raw.ahead_count),
    behindCount: asNumber(raw.behindCount ?? raw.behind_count)
  }
}

function normalizeTag(raw: RawRecord): TagInfo {
  return {
    id: asString(raw.id ?? raw.name),
    name: asString(raw.name),
    commitId: asString(raw.commitId ?? raw.commit_id ?? raw.commit),
    message: asString(raw.message ?? raw.description),
    authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
    createdAt: asString(raw.createdAt ?? raw.created_at)
  }
}

function normalizeChange(raw: RawRecord): RevisionChange {
  return {
    entityId: asString(raw.entityId ?? raw.entity_id),
    entityType: asString(raw.entityType ?? raw.entity_type ?? 'entity'),
    entityLabel: asString(raw.entityLabel ?? raw.entity_label ?? raw.label),
    changeType: asString(raw.changeType ?? raw.change_type ?? 'modified'),
    field: asString(raw.field ?? raw.property),
    oldValue: (raw.oldValue ?? raw.old_value ?? null) as string | null,
    newValue: (raw.newValue ?? raw.new_value ?? null) as string | null
  }
}

// ── Commit History ─────────────────────────────────────────────────────────────────

export async function getCommitCount(): Promise<number> {
  const data = await apiRequest<RawRecord>('versioning', 'commitCount', {
    method: 'GET',
    url: '/versioning/commits?per_page=1'
  })
  return asNumber(data.total, Array.isArray(data.items) ? data.items.length : 0)
}

/**
 * List recent commits across the repository (legacy global commit feed).
 * Used by the /commits page; project-scoped history uses listCommits.
 */
export async function listRecentCommits(
  page = 0,
  perPage = 20
): Promise<{
  items: CommitSummary[]
  total: number
  page: number
  perPage: number
}> {
  const url = withQuery('/versioning/commits', { page, per_page: perPage })
  const data = await apiRequest<RawRecord>(
    'versioning',
    'listRecentCommits',
    {
      method: 'GET',
      url
    },
    { page, perPage }
  )
  const items = extractList(data.items ?? data.commits ?? data, normalizeCommit)
  return {
    items,
    total: asNumber(data.total, items.length),
    page: asNumber(data.page, page),
    perPage: asNumber(data.perPage ?? data.per_page, perPage)
  }
}

export async function listCommits(
  ontologyId: string,
  branchId?: string,
  page = 0,
  perPage = 20,
  ref?: string
): Promise<{
  items: CommitSummary[]
  total: number
  page: number
  perPage: number
}> {
  const url = withQuery(`/projects/${encodeURIComponent(ontologyId)}/repository/commits`, {
    branch_id: branchId,
    ref,
    page,
    per_page: perPage
  })
  const data = await apiRequest<RawRecord>(
    'versioning',
    'listCommits',
    {
      method: 'GET',
      url
    },
    { ontologyId, branchId, ref, page, perPage }
  )
  const items = extractList(data.items ?? data.commits ?? data, normalizeCommit)
  return {
    items,
    total: asNumber(data.total, items.length),
    page: asNumber(data.page, page),
    perPage: asNumber(data.perPage ?? data.per_page, perPage)
  }
}

export async function getCommit(ontologyId: string, sha: string): Promise<CommitSummary> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'getCommit',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(ontologyId)}/repository/commits/${encodeURIComponent(sha)}`
    },
    { ontologyId, sha }
  )
  return normalizeCommit(data.commit ? (data.commit as RawRecord) : data)
}

// ── Branches ────────────────────────────────────────────────────────────────────────

export async function listBranches(
  ontologyId: string,
  referenceBranchId?: string
): Promise<{ items: BranchInfo[]; total: number }> {
  const url = withQuery(`/projects/${encodeURIComponent(ontologyId)}/repository/branches`, {
    reference_branch_id: referenceBranchId
  })
  const data = await apiRequest<RawRecord>(
    'versioning',
    'listBranches',
    {
      method: 'GET',
      url
    },
    { ontologyId, referenceBranchId }
  )
  const items = extractList(data.items ?? data.branches ?? data, normalizeBranch)
  return { items, total: asNumber(data.total, items.length) }
}

export async function getBranch(ontologyId: string, branchName: string): Promise<BranchInfo> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'getBranch',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(ontologyId)}/repository/branches/${encodeURIComponent(branchName)}`
    },
    { ontologyId, branchName }
  )
  return normalizeBranch(data.branch ? (data.branch as RawRecord) : data)
}

export async function createBranch(
  ontologyId: string,
  params: { name: string; ref?: string }
): Promise<BranchInfo> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'createBranch',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(ontologyId)}/repository/branches`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: { name: params.name, ref: params.ref }
    },
    { ontologyId, name: params.name, ref: params.ref }
  )
  return normalizeBranch(data.branch ? (data.branch as RawRecord) : data)
}

export async function deleteBranch(ontologyId: string, branchName: string): Promise<void> {
  await apiRequest<unknown>(
    'versioning',
    'deleteBranch',
    {
      method: 'DELETE',
      url: `/projects/${encodeURIComponent(ontologyId)}/repository/branches/${encodeURIComponent(branchName)}`
    },
    { ontologyId, branchName }
  )
}

// ── Tags ────────────────────────────────────────────────────────────────────────────

export async function listTags(ontologyId: string): Promise<TagInfo[]> {
  const data = await apiRequest<unknown>(
    'versioning',
    'listTags',
    {
      method: 'GET',
      url: withQuery('/versioning/tags', { ontology_id: ontologyId })
    },
    { ontologyId }
  )
  return extractList(data, normalizeTag)
}

export async function listRefs(ontologyId: string): Promise<RefInfo[]> {
  const [branches, tags] = await Promise.all([listBranches(ontologyId), listTags(ontologyId)])
  const branchRefs: RefInfo[] = branches.items.map((branch, index) => ({
    name: branch.name,
    type: 'branch',
    commitId: branch.headCommitId,
    isProtected: branch.isProtected,
    isHead: index === 0 || branch.name === 'main'
  }))
  const tagRefs: RefInfo[] = tags.map((tag) => ({
    name: tag.name,
    type: 'tag',
    commitId: tag.commitId,
    isProtected: true
  }))
  return [...branchRefs, ...tagRefs]
}

// ── Commits / proposal branch / protected branches ──────────────────────────────────

export async function createCommit(
  ontologyId: string,
  params: {
    message: string
    branch?: string
    ref?: string
    changes?: unknown[]
  }
): Promise<CommitSummary> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'createCommit',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(ontologyId)}/repository/commits`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        message: params.message,
        branch: params.branch,
        ref: params.ref,
        changes: params.changes
      }
    },
    { ontologyId, branch: params.branch, ref: params.ref }
  )
  return normalizeCommit(data.commit ? (data.commit as RawRecord) : data)
}

export async function listProtectedBranches(ontologyId: string): Promise<ProtectedBranchInfo[]> {
  const data = await apiRequest<unknown>(
    'versioning',
    'listProtectedBranches',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(ontologyId)}/protected_branches`
    },
    { ontologyId }
  )
  return extractList(data, (raw) => ({
    name: asString(raw.name),
    pushAccessLevel: asString(raw.pushAccessLevel ?? raw.push_access_level),
    mergeAccessLevel: asString(raw.mergeAccessLevel ?? raw.merge_access_level),
    allowForcePush: Boolean(raw.allowForcePush ?? raw.allow_force_push)
  }))
}

export async function createProtectedBranch(
  ontologyId: string,
  params: { name: string; pushAccessLevel?: string; mergeAccessLevel?: string }
): Promise<ProtectedBranchInfo> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'createProtectedBranch',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(ontologyId)}/protected_branches`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        name: params.name,
        push_access_level: params.pushAccessLevel,
        merge_access_level: params.mergeAccessLevel
      }
    },
    { ontologyId, name: params.name }
  )
  return {
    name: asString(data.name),
    pushAccessLevel: asString(data.pushAccessLevel ?? data.push_access_level),
    mergeAccessLevel: asString(data.mergeAccessLevel ?? data.merge_access_level),
    allowForcePush: Boolean(data.allowForcePush ?? data.allow_force_push)
  }
}

// ── Compare Revisions ──────────────────────────────────────────────────────────────

export async function compareRevisions(
  ontologyId: string,
  fromRevision: string,
  toRevision: string
): Promise<CompareRevisionsResult> {
  const data = await apiRequest<RawRecord>(
    'versioning',
    'compareRevisions',
    {
      method: 'GET',
      url: withQuery(
        `/projects/${encodeURIComponent(ontologyId)}/repository/commits/${encodeURIComponent(toRevision)}/diff`,
        { from: fromRevision }
      )
    },
    { ontologyId, fromRevision, toRevision }
  )
  const changes = extractList(data.changes ?? data.diffs ?? data, normalizeChange)
  return {
    additions: asNumber(data.additions, changes.filter((c) => c.changeType === 'added').length),
    deletions: asNumber(data.deletions, changes.filter((c) => c.changeType === 'removed').length),
    changes
  }
}

// ── Entity History / Blame ──────────────────────────────────────────────────────────

export async function getEntityHistory(
  ontologyId: string,
  entityId: string,
  ref?: string
): Promise<EntityHistoryEntry[]> {
  const data = await apiRequest<unknown>(
    'versioning',
    'entityHistory',
    {
      method: 'GET',
      url: withQuery(
        `/projects/${encodeURIComponent(ontologyId)}/repository/entities/${encodeURIComponent(entityId)}/history`,
        { ref }
      )
    },
    { ontologyId, entityId, ref }
  )
  return extractList(data, (raw) => ({
    commitId: asString(raw.commitId ?? raw.commit_id ?? raw.sha),
    authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
    message: asString(raw.message),
    createdAt: asString(raw.createdAt ?? raw.created_at),
    changeType: asString(raw.changeType ?? raw.change_type ?? 'modified'),
    changes: extractList(raw.changes, normalizeChange)
  }))
}

export async function getEntityBlame(
  ontologyId: string,
  entityId: string,
  ref?: string
): Promise<EntityBlameEntry[]> {
  const data = await apiRequest<unknown>(
    'versioning',
    'entityBlame',
    {
      method: 'GET',
      url: withQuery(
        `/projects/${encodeURIComponent(ontologyId)}/repository/entities/${encodeURIComponent(entityId)}/blame`,
        { ref }
      )
    },
    { ontologyId, entityId, ref }
  )
  return extractList(data, (raw) => ({
    entityId: asString(raw.entityId ?? raw.entity_id ?? entityId),
    axiomId: asString(raw.axiomId ?? raw.axiom_id ?? raw.id),
    commitId: asString(raw.commitId ?? raw.commit_id ?? raw.sha),
    authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
    message: asString(raw.message),
    createdAt: asString(raw.createdAt ?? raw.created_at)
  }))
}
