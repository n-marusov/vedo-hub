// REST API client for the notification inbox.

import {
  apiRequest,
  asNumber,
  asRecord,
  asString,
  extractList,
  newIdempotencyKey,
  withQuery
} from '@/api/http'

export type InboxFilter =
  | 'all'
  | 'review_requested'
  | 'mentions'
  | 'returned'
  | 'failed_validation'
  | 'waiting_for_me'

export type InboxItemKind =
  | 'review_requested'
  | 'mention'
  | 'returned'
  | 'failed_validation'
  | 'waiting_for_me'

export interface InboxItem {
  id: string
  kind: InboxItemKind
  title: string
  subtitle: string
  projectId?: string
  mergeRequestIid?: number
  commentId?: string
  checkId?: string
  deepLink?: string
  createdAt: string
  read: boolean
  done: boolean
}

export interface InboxCounters {
  unread: number
  reviewRequested: number
  mentions: number
  returned: number
  failedValidation: number
  waitingForMe: number
}

interface RawRecord {
  [key: string]: unknown
}

function normalizeInboxItem(raw: RawRecord): InboxItem {
  const kind = asString(raw.kind ?? raw.type ?? 'review_requested')
  return {
    id: asString(raw.id),
    kind: ([
      'review_requested',
      'mention',
      'returned',
      'failed_validation',
      'waiting_for_me'
    ].includes(kind)
      ? kind
      : 'review_requested') as InboxItemKind,
    title: asString(raw.title ?? raw.subject),
    subtitle: asString(raw.subtitle ?? raw.body ?? raw.description),
    projectId: (raw.projectId ?? raw.project_id) as string | undefined,
    mergeRequestIid:
      raw.mergeRequestIid !== undefined || raw.merge_request_iid !== undefined
        ? asNumber(raw.mergeRequestIid ?? raw.merge_request_iid)
        : undefined,
    commentId: (raw.commentId ?? raw.comment_id) as string | undefined,
    checkId: (raw.checkId ?? raw.check_id) as string | undefined,
    deepLink: (raw.deepLink ?? raw.deep_link ?? raw.url) as string | undefined,
    createdAt: asString(raw.createdAt ?? raw.created_at),
    read: raw.read === true,
    done: raw.done === true
  }
}

function normalizeCounters(raw: RawRecord): InboxCounters {
  const source =
    raw.counters && typeof raw.counters === 'object' ? (raw.counters as RawRecord) : raw
  return {
    unread: asNumber(source.unread ?? source.unread_count),
    reviewRequested: asNumber(source.reviewRequested ?? source.review_requested),
    mentions: asNumber(source.mentions ?? source.mention_count),
    returned: asNumber(source.returned),
    failedValidation: asNumber(source.failedValidation ?? source.failed_validation),
    waitingForMe: asNumber(source.waitingForMe ?? source.waiting_for_me)
  }
}

export async function listInbox(
  params: {
    filter?: InboxFilter
    projectId?: string
    page?: number
    perPage?: number
  } = {}
): Promise<InboxItem[]> {
  const data = await apiRequest<unknown>(
    'inbox',
    'list',
    {
      method: 'GET',
      url: withQuery('/inbox', {
        filter: params.filter && params.filter !== 'all' ? params.filter : undefined,
        project_id: params.projectId,
        page: params.page,
        per_page: params.perPage
      })
    },
    { filter: params.filter, projectId: params.projectId }
  )
  return extractList(data, normalizeInboxItem)
}

export async function markInboxRead(id: string): Promise<InboxItem> {
  const data = await apiRequest<RawRecord>(
    'inbox',
    'markRead',
    {
      method: 'PUT',
      url: `/inbox/${encodeURIComponent(id)}/read`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { id }
  )
  const payload = asRecord(data)
  const item =
    payload.item && typeof payload.item === 'object' ? (payload.item as RawRecord) : payload
  return normalizeInboxItem(item)
}

export async function markInboxDone(id: string): Promise<InboxItem> {
  const data = await apiRequest<RawRecord>(
    'inbox',
    'markDone',
    {
      method: 'PUT',
      url: `/inbox/${encodeURIComponent(id)}/done`,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { id }
  )
  const payload = asRecord(data)
  const item =
    payload.item && typeof payload.item === 'object' ? (payload.item as RawRecord) : payload
  return normalizeInboxItem(item)
}

export async function getInboxCounters(): Promise<InboxCounters> {
  const data = await apiRequest<RawRecord>('inbox', 'counters', {
    method: 'GET',
    url: '/inbox/counters'
  })
  return normalizeCounters(asRecord(data))
}
