// REST API client for merge requests (GitLab-aligned, project-scoped).
//
// Canonical endpoints (ADR-DES.API.rest-gitlab-alignment):
//   GET/POST /api/v1/projects/{pid}/merge_requests
//   GET/PUT  /api/v1/projects/{pid}/merge_requests/{iid}
//   PUT      /api/v1/projects/{pid}/merge_requests/{iid}/merge
//   GET      /api/v1/projects/{pid}/merge_requests/{iid}/diffs
//   GET/POST /api/v1/projects/{pid}/merge_requests/{iid}/checks[/rerun]
//   GET/POST /api/v1/projects/{pid}/merge_requests/{iid}/approvals|approve|reviews
// Backend endpoints currently return 501 planned; callers must render the
// typed unavailable state instead of fake data.

import type { CommentInfo } from '@/api/comments'
import {
  apiRequest,
  asNumber,
  asString,
  extractList,
  newIdempotencyKey,
  withQuery
} from '@/api/http'
import { type CommitSummary, type RevisionChange, normalizeCommit } from '@/api/versioning'

export interface ReviewerInfo {
  id: string
  name: string
  username?: string | null
  avatarUrl?: string | null
  approved?: boolean
}

export interface MergeRequestInfo {
  id: string
  iid: number
  projectId?: string
  title: string
  description: string | null
  sourceBranch: string
  targetBranch: string
  authorId?: string
  authorName: string
  status: string
  state?: string
  mergeStatus: string
  hasConflicts?: boolean
  createdAt: string
  updatedAt?: string
  commentCount: number
  reviewers?: ReviewerInfo[]
  approvedBy?: string[]
  requiredApprovals?: number
  checksStatus?: 'passed' | 'failed' | 'warning' | 'pending' | 'unavailable'
  webUrl?: string
}

export interface MergeRequestCheck {
  id: string
  name: string
  status: 'passed' | 'failed' | 'warning' | 'pending' | 'running'
  blocking: boolean
  message?: string
  detailsUrl?: string
  updatedAt?: string
}

export interface MergeRequestApproval {
  userId: string
  userName: string
  state: 'approved' | 'changes_requested' | 'commented'
  createdAt?: string
}

export interface MergeRequestConflict {
  stepA: { entityId: string; sourceFile?: string }
  stepB: { entityId: string; sourceFile?: string }
  field?: string
  valueA: string
  valueB: string
  resolution?: 'keep_a' | 'keep_b' | 'custom'
  customValue?: string
}

export interface MergeRequestDetail extends MergeRequestInfo {
  commits?: CommitSummary[]
  diffs?: RevisionChange[]
  comments?: CommentInfo[]
  checks?: MergeRequestCheck[]
  approvals?: MergeRequestApproval[]
  conflicts?: MergeRequestConflict[]
}

export interface MergeRequestListParams {
  projectId?: string
  state?: string
  status?: string
  scope?: string
  search?: string
  page?: number
  perPage?: number
}

export interface CreateMergeRequestPayload {
  sourceBranch: string
  targetBranch: string
  title: string
  description?: string
  removeSourceBranch?: boolean
}

export interface SubmitReviewPayload {
  decision: 'approve' | 'request_changes' | 'comment'
  comment?: string
}

interface RawRecord {
  [key: string]: unknown
}

function normalizeReviewer(raw: RawRecord): ReviewerInfo {
  return {
    id: asString(raw.id ?? raw.user_id ?? raw.userId),
    name: asString(raw.name ?? raw.username ?? raw.userName),
    username: (raw.username as string | null) ?? null,
    avatarUrl: (raw.avatarUrl ?? raw.avatar_url) as string | null,
    approved: raw.approved === true
  }
}

export function normalizeMergeRequest(raw: RawRecord): MergeRequestInfo {
  const author = raw.author as RawRecord | undefined
  const status = asString(raw.status ?? raw.state ?? 'opened')
  return {
    id: asString(raw.id ?? raw.iid),
    iid: asNumber(raw.iid ?? raw.number ?? raw.id),
    projectId: (raw.projectId ?? raw.project_id) as string | undefined,
    title: asString(raw.title),
    description: (raw.description as string | null) ?? null,
    sourceBranch: asString(raw.sourceBranch ?? raw.source_branch),
    targetBranch: asString(raw.targetBranch ?? raw.target_branch ?? 'main'),
    authorId: asString(raw.authorId ?? raw.author_id ?? author?.id),
    authorName: asString(raw.authorName ?? raw.author_name ?? author?.name ?? raw.author),
    status,
    state: status,
    mergeStatus: asString(
      raw.mergeStatus ?? raw.merge_status ?? raw.detailed_merge_status ?? 'unchecked'
    ),
    hasConflicts: Boolean(raw.hasConflicts ?? raw.has_conflicts),
    createdAt: asString(raw.createdAt ?? raw.created_at),
    updatedAt: (raw.updatedAt ?? raw.updated_at) as string | undefined,
    commentCount: asNumber(raw.commentCount ?? raw.comment_count ?? raw.user_notes_count),
    reviewers: Array.isArray(raw.reviewers)
      ? raw.reviewers.map((r) => normalizeReviewer((r ?? {}) as RawRecord))
      : undefined,
    approvedBy: Array.isArray(raw.approvedBy) ? raw.approvedBy.map((id) => String(id)) : undefined,
    requiredApprovals:
      raw.requiredApprovals !== undefined
        ? asNumber(raw.requiredApprovals)
        : raw.required_approvals !== undefined
          ? asNumber(raw.required_approvals)
          : undefined,
    checksStatus: (raw.checksStatus ?? raw.checks_status) as
      | MergeRequestInfo['checksStatus']
      | undefined,
    webUrl: (raw.webUrl ?? raw.web_url) as string | undefined
  }
}

function normalizeCheck(raw: RawRecord): MergeRequestCheck {
  const status = asString(raw.status ?? 'pending')
  return {
    id: asString(raw.id ?? raw.name),
    name: asString(raw.name ?? raw.title ?? 'Validation'),
    status: (['passed', 'failed', 'warning', 'pending', 'running'].includes(status)
      ? status
      : 'pending') as MergeRequestCheck['status'],
    blocking: raw.blocking !== false,
    message: (raw.message as string | undefined) ?? undefined,
    detailsUrl: (raw.detailsUrl ?? raw.details_url) as string | undefined,
    updatedAt: (raw.updatedAt ?? raw.updated_at) as string | undefined
  }
}

function normalizeApproval(raw: RawRecord): MergeRequestApproval {
  const state = asString(raw.state ?? 'approved')
  return {
    userId: asString(raw.userId ?? raw.user_id),
    userName: asString(raw.userName ?? raw.user_name ?? raw.username),
    state: (['approved', 'changes_requested', 'commented'].includes(state)
      ? state
      : 'approved') as MergeRequestApproval['state'],
    createdAt: (raw.createdAt ?? raw.created_at) as string | undefined
  }
}

function basePath(projectId: string, iid?: number | string): string {
  const base = `/projects/${encodeURIComponent(projectId)}/merge_requests`
  return iid === undefined ? base : `${base}/${encodeURIComponent(String(iid))}`
}

export async function listMergeRequests(
  params?: string | MergeRequestListParams
): Promise<MergeRequestInfo[]> {
  const p: MergeRequestListParams = typeof params === 'string' ? { state: params } : (params ?? {})
  const state = p.state ?? p.status
  const url = withQuery(p.projectId ? basePath(p.projectId) : '/merge_requests', {
    state: state === 'active' ? 'opened' : state,
    scope: p.scope,
    search: p.search,
    page: p.page,
    per_page: p.perPage
  })
  const data = await apiRequest<unknown>(
    'merge-requests',
    'list',
    { method: 'GET', url },
    { projectId: p.projectId, state }
  )
  return extractList(data, normalizeMergeRequest)
}

export async function getMergeRequest(
  projectId: string,
  iid: number | string
): Promise<MergeRequestDetail> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'detail',
    { method: 'GET', url: basePath(projectId, iid) },
    { projectId, iid }
  )
  const source = data.mergeRequest ? (data.mergeRequest as RawRecord) : data
  const detail = normalizeMergeRequest(source) as MergeRequestDetail
  if (Array.isArray(source.commits)) {
    detail.commits = source.commits.map((commit) => normalizeCommit((commit ?? {}) as RawRecord))
  }
  if (Array.isArray(source.diffs)) {
    detail.diffs = source.diffs as RevisionChange[]
  }
  if (Array.isArray(source.comments)) {
    detail.comments = source.comments as CommentInfo[]
  }
  if (Array.isArray(source.checks)) {
    detail.checks = source.checks.map((c) => normalizeCheck((c ?? {}) as RawRecord))
  }
  if (Array.isArray(source.approvals)) {
    detail.approvals = source.approvals.map((a) => normalizeApproval((a ?? {}) as RawRecord))
  }
  if (Array.isArray(source.conflicts)) {
    detail.conflicts = source.conflicts as MergeRequestConflict[]
  }
  return detail
}

export async function createMergeRequest(
  projectId: string,
  payload: CreateMergeRequestPayload
): Promise<MergeRequestInfo> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'create',
    {
      method: 'POST',
      url: basePath(projectId),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        source_branch: payload.sourceBranch,
        target_branch: payload.targetBranch,
        title: payload.title,
        description: payload.description,
        remove_source_branch: payload.removeSourceBranch
      }
    },
    {
      projectId,
      sourceBranch: payload.sourceBranch,
      targetBranch: payload.targetBranch
    }
  )
  return normalizeMergeRequest(data.mergeRequest ? (data.mergeRequest as RawRecord) : data)
}

export async function updateMergeRequest(
  projectId: string,
  iid: number | string,
  payload: Partial<CreateMergeRequestPayload> & { stateEvent?: string }
): Promise<MergeRequestInfo> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'update',
    {
      method: 'PUT',
      url: basePath(projectId, iid),
      data: {
        title: payload.title,
        description: payload.description,
        target_branch: payload.targetBranch,
        state_event: payload.stateEvent
      }
    },
    { projectId, iid }
  )
  return normalizeMergeRequest(data.mergeRequest ? (data.mergeRequest as RawRecord) : data)
}

export async function mergeMergeRequest(
  projectId: string,
  iid: number | string,
  payload: { sha?: string; shouldRemoveSourceBranch?: boolean } = {}
): Promise<MergeRequestInfo> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'merge',
    {
      method: 'PUT',
      url: `${basePath(projectId, iid)}/merge`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        sha: payload.sha,
        should_remove_source_branch: payload.shouldRemoveSourceBranch
      }
    },
    { projectId, iid }
  )
  return normalizeMergeRequest(data.mergeRequest ? (data.mergeRequest as RawRecord) : data)
}

export async function getMergeRequestDiffs(
  projectId: string,
  iid: number | string
): Promise<RevisionChange[]> {
  const data = await apiRequest<unknown>(
    'merge-requests',
    'diffs',
    { method: 'GET', url: `${basePath(projectId, iid)}/diffs` },
    { projectId, iid }
  )
  return extractList(data, (raw) => ({
    entityId: asString(raw.entityId ?? raw.entity_id),
    entityType: asString(raw.entityType ?? raw.entity_type ?? 'entity'),
    entityLabel: asString(raw.entityLabel ?? raw.entity_label ?? raw.label),
    changeType: asString(raw.changeType ?? raw.change_type ?? 'modified'),
    field: asString(raw.field ?? raw.property),
    oldValue: (raw.oldValue ?? raw.old_value ?? null) as string | null,
    newValue: (raw.newValue ?? raw.new_value ?? null) as string | null
  }))
}

export async function getMergeRequestChecks(
  projectId: string,
  iid: number | string
): Promise<MergeRequestCheck[]> {
  const data = await apiRequest<unknown>(
    'merge-requests',
    'checks',
    { method: 'GET', url: `${basePath(projectId, iid)}/checks` },
    { projectId, iid }
  )
  return extractList(data, normalizeCheck)
}

export async function rerunMergeRequestChecks(
  projectId: string,
  iid: number | string
): Promise<MergeRequestCheck[]> {
  const data = await apiRequest<unknown>(
    'merge-requests',
    'rerunChecks',
    {
      method: 'POST',
      url: `${basePath(projectId, iid)}/checks/rerun`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { projectId, iid }
  )
  return extractList(data, normalizeCheck)
}

export async function getMergeRequestApprovals(
  projectId: string,
  iid: number | string
): Promise<MergeRequestApproval[]> {
  const data = await apiRequest<unknown>(
    'merge-requests',
    'approvals',
    { method: 'GET', url: `${basePath(projectId, iid)}/approvals` },
    { projectId, iid }
  )
  return extractList(data, normalizeApproval)
}

export async function approveMergeRequest(
  projectId: string,
  iid: number | string
): Promise<MergeRequestApproval> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'approve',
    {
      method: 'POST',
      url: `${basePath(projectId, iid)}/approve`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { projectId, iid }
  )
  return normalizeApproval(data.approval ? (data.approval as RawRecord) : data)
}

export async function submitReview(
  projectId: string,
  iid: number | string,
  payload: SubmitReviewPayload
): Promise<MergeRequestApproval> {
  const data = await apiRequest<RawRecord>(
    'merge-requests',
    'review',
    {
      method: 'POST',
      url: `${basePath(projectId, iid)}/reviews`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: { decision: payload.decision, body: payload.comment }
    },
    { projectId, iid, decision: payload.decision }
  )
  return normalizeApproval(data.approval ? (data.approval as RawRecord) : data)
}

export async function requestChanges(
  projectId: string,
  iid: number | string,
  comment: string
): Promise<MergeRequestApproval> {
  return submitReview(projectId, iid, { decision: 'request_changes', comment })
}
