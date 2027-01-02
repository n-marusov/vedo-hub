// REST API client for global and project-scoped search.

import { apiRequest, asNumber, asRecord, asString, extractList, withQuery } from '@/api/http'

export type SearchScope =
  | 'all'
  | 'projects'
  | 'merge_requests'
  | 'commits'
  | 'entities'
  | 'classes'
  | 'properties'
  | 'individuals'
  | 'comments'
  | 'commands'

export type SearchResultType =
  | 'project'
  | 'group'
  | 'class'
  | 'property'
  | 'individual'
  | 'merge_request'
  | 'commit'
  | 'comment'
  | 'command'

export interface SearchResultItem {
  id: string
  type: SearchResultType
  label: string
  subtitle: string
  iri?: string
  projectId?: string
  mergeRequestIid?: number
  route?: string
  icon?: string
  author?: string
  branch?: string
  state?: string
}

export interface SearchResponse {
  items: SearchResultItem[]
  total: number
}

interface RawRecord {
  [key: string]: unknown
}

function normalizeResult(raw: RawRecord): SearchResultItem {
  const type = asString(raw.type ?? 'project')
  return {
    id: asString(raw.id ?? raw.route ?? raw.label),
    type: ([
      'project',
      'group',
      'class',
      'property',
      'individual',
      'merge_request',
      'commit',
      'comment',
      'command'
    ].includes(type)
      ? type
      : 'project') as SearchResultType,
    label: asString(raw.label ?? raw.title ?? raw.name),
    subtitle: asString(raw.subtitle ?? raw.description),
    iri: (raw.iri ?? raw.uri) as string | undefined,
    projectId: (raw.projectId ?? raw.project_id) as string | undefined,
    mergeRequestIid:
      raw.mergeRequestIid !== undefined || raw.merge_request_iid !== undefined
        ? asNumber(raw.mergeRequestIid ?? raw.merge_request_iid)
        : undefined,
    route: (raw.route ?? raw.path) as string | undefined,
    icon: raw.icon as string | undefined,
    author: (raw.author ?? raw.author_name) as string | undefined,
    branch: (raw.branch ?? raw.branch_name) as string | undefined,
    state: raw.state as string | undefined
  }
}

export async function searchGlobal(
  query: string,
  options: {
    scope?: SearchScope
    projectId?: string
    limit?: number
    isOpen?: boolean
    author?: string
    branch?: string
  } = {}
): Promise<SearchResponse> {
  const data = await apiRequest<RawRecord>(
    'search',
    'global',
    {
      method: 'GET',
      url: withQuery('/search', {
        q: query,
        scope: options.scope && options.scope !== 'all' ? options.scope : undefined,
        project_id: options.projectId,
        limit: options.limit,
        is_open: options.isOpen ? 'true' : undefined,
        author: options.author,
        branch: options.branch
      })
    },
    {
      scope: options.scope,
      projectId: options.projectId,
      queryLength: query.length
    }
  )
  const payload = asRecord(data)
  const items = extractList(payload.items ?? payload.results ?? payload, normalizeResult)
  return { items, total: asNumber(payload.total, items.length) }
}
