// REST API client for commenting service.

import { apiRequest, asString, extractList, newIdempotencyKey, withQuery } from '@/api/http'

export interface CommentInfo {
  id: string
  author: string
  authorName: string
  text: string
  ontologyId?: string
  entityId: string
  entityType: string
  parentCommentId: string | null
  createdAt: string
  updatedAt: string
  resolved?: boolean
  resolvedBy?: string | null
  resolvedAt?: string | null
}

export interface CommentListResult {
  comments: CommentInfo[]
  total: number
  page: number
  pageSize: number
}

interface RawRecord {
  [key: string]: unknown
}

function normalizeComment(raw: RawRecord): CommentInfo {
  const author = asString(raw.author ?? raw.author_name ?? raw.user_id)
  return {
    id: asString(raw.id),
    author,
    authorName: asString(raw.authorName ?? raw.author_name ?? raw.author),
    text: asString(raw.text ?? raw.body),
    ontologyId: asString(raw.ontologyId ?? raw.ontology_id) || undefined,
    entityId: asString(raw.entityId ?? raw.entity_id),
    entityType: asString(raw.entityType ?? raw.entity_type ?? 'class'),
    parentCommentId: (raw.parentCommentId ?? raw.parent_comment_id ?? null) as string | null,
    createdAt: asString(raw.createdAt ?? raw.created_at),
    updatedAt: asString(raw.updatedAt ?? raw.updated_at ?? raw.created_at),
    resolved: raw.resolved === true,
    resolvedBy: (raw.resolvedBy ?? raw.resolved_by ?? null) as string | null,
    resolvedAt: (raw.resolvedAt ?? raw.resolved_at ?? null) as string | null
  }
}

function commentScopeUrl(scope: 'ontologies' | 'projects', scopeId: string, suffix = ''): string {
  return `/${scope}/${encodeURIComponent(scopeId)}/comments${suffix}`
}

async function listCommentsForScope(
  scope: 'ontologies' | 'projects',
  scopeId: string,
  entityId: string,
  page: number,
  pageSize: number
): Promise<CommentListResult> {
  const data = await apiRequest<RawRecord>(
    'comments',
    'list',
    {
      method: 'GET',
      url: withQuery(commentScopeUrl(scope, scopeId), {
        entity_id: entityId,
        page,
        page_size: pageSize
      })
    },
    { ontologyId: scopeId, projectId: scopeId, entityId, page, pageSize }
  )
  const comments = extractList(data.comments ?? data.items ?? data, normalizeComment)
  return {
    comments,
    total: Number(data.total ?? comments.length),
    page: Number(data.page ?? page),
    pageSize: Number(data.pageSize ?? data.page_size ?? pageSize)
  }
}

async function createCommentForScope(
  scope: 'ontologies' | 'projects',
  scopeId: string,
  entityId: string,
  text: string,
  options: { parentCommentId?: string; entityType?: string } = {}
): Promise<CommentInfo> {
  const data = await apiRequest<RawRecord>(
    'comments',
    'create',
    {
      method: 'POST',
      url: commentScopeUrl(scope, scopeId),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        entity_id: entityId,
        entity_type: options.entityType ?? 'class',
        body: text,
        parent_id: options.parentCommentId
      }
    },
    {
      ontologyId: scopeId,
      projectId: scopeId,
      entityId,
      parentCommentId: options.parentCommentId
    }
  )
  return normalizeComment(data.comment ? (data.comment as RawRecord) : data)
}

export async function listComments(
  ontologyId: string,
  entityId: string,
  page = 1,
  pageSize = 20
): Promise<CommentListResult> {
  return listCommentsForScope('ontologies', ontologyId, entityId, page, pageSize)
}

export async function listProjectComments(
  projectId: string,
  entityId: string,
  page = 1,
  pageSize = 20
): Promise<CommentListResult> {
  return listCommentsForScope('projects', projectId, entityId, page, pageSize)
}

export async function createComment(
  ontologyId: string,
  entityId: string,
  text: string,
  options: { parentCommentId?: string; entityType?: string } = {}
): Promise<CommentInfo> {
  return createCommentForScope('ontologies', ontologyId, entityId, text, options)
}

export async function createProjectComment(
  projectId: string,
  entityId: string,
  text: string,
  options: { parentCommentId?: string; entityType?: string } = {}
): Promise<CommentInfo> {
  return createCommentForScope('projects', projectId, entityId, text, options)
}

export async function resolveCommentThread(
  ontologyId: string,
  commentId: string
): Promise<CommentInfo> {
  const data = await apiRequest<RawRecord>(
    'comments',
    'resolveThread',
    {
      method: 'POST',
      url: `/ontologies/${encodeURIComponent(ontologyId)}/comments/${encodeURIComponent(commentId)}/resolve`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { ontologyId, commentId }
  )
  return normalizeComment(data.comment ? (data.comment as RawRecord) : data)
}

export async function unresolveCommentThread(
  ontologyId: string,
  commentId: string
): Promise<CommentInfo> {
  const data = await apiRequest<RawRecord>(
    'comments',
    'unresolveThread',
    {
      method: 'POST',
      url: `/ontologies/${encodeURIComponent(ontologyId)}/comments/${encodeURIComponent(commentId)}/unresolve`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { ontologyId, commentId }
  )
  return normalizeComment(data.comment ? (data.comment as RawRecord) : data)
}

export async function getCommentCount(): Promise<number> {
  const data = await apiRequest<RawRecord>('comments', 'count', {
    method: 'GET',
    url: '/comments/count'
  })
  return Number(data.count ?? data.total ?? 0)
}

export async function listMergeRequestComments(
  projectId: string,
  iid: number | string
): Promise<CommentInfo[]> {
  const data = await apiRequest<unknown>(
    'comments',
    'listMergeRequest',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(projectId)}/merge_requests/${encodeURIComponent(String(iid))}/notes`
    },
    { projectId, iid }
  )
  return extractList(data, normalizeComment)
}

export async function createMergeRequestComment(
  projectId: string,
  iid: number | string,
  text: string,
  options: { parentCommentId?: string; filePath?: string; line?: number } = {}
): Promise<CommentInfo> {
  const data = await apiRequest<RawRecord>(
    'comments',
    'createMergeRequest',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(projectId)}/merge_requests/${encodeURIComponent(String(iid))}/notes`,
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        body: text,
        parent_comment_id: options.parentCommentId,
        position: options.filePath ? { file_path: options.filePath, line: options.line } : undefined
      }
    },
    { projectId, iid, parentCommentId: options.parentCommentId }
  )
  return normalizeComment(data.comment ? (data.comment as RawRecord) : data)
}
