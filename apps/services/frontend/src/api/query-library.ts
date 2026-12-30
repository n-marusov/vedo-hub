// REST API client for ontology introspection, saved queries, and query export.
// Backs the visual SPARQL builder (US-query.introspection.load-schema), saved
// query library (US-browse.search.save-sparql-query), and export jobs.

import { apiRequest, asString, withQuery } from '@/api/http'

export interface IntrospectionClass {
  id: string
  iri?: string
  label: string
  comment?: string
  parents?: string[]
}

export interface IntrospectionProperty {
  id: string
  iri?: string
  label: string
  property_type?: string
  domains?: string[]
  xsd_type?: string
}

export interface IntrospectionFragment {
  project_id: string
  branch: string
  commit?: string
  classes: IntrospectionClass[]
  properties: IntrospectionProperty[]
  datatypes: string[]
  relationship_types: string[]
  generated_at?: string
}

export interface SavedQuery {
  id: string
  project_id: string
  name: string
  dialect: string
  query_text: string
  visibility: string
  tags: string[]
  created_at: string
  updated_at: string
}

export interface SavedQueryPayload {
  name: string
  dialect?: string
  query_text: string
  visibility?: string
  tags?: string[]
}

export interface QueryExportJob {
  job_id: string
  status: string
  download_url?: string
  filename?: string
  expires_at?: string
  query_count?: number
}

function normalizeIntrospection(raw: unknown): IntrospectionFragment {
  const record = (raw ?? {}) as Record<string, unknown>
  const classes = Array.isArray(record.classes)
    ? record.classes.map((item) => {
        const c = (item ?? {}) as Record<string, unknown>
        return {
          id: asString(c.id),
          iri: c.iri ? asString(c.iri) : undefined,
          label: asString(c.label) || asString(c.id),
          comment: c.comment ? asString(c.comment) : undefined,
          parents: Array.isArray(c.parents) ? c.parents.map((p) => asString(p)) : []
        }
      })
    : []
  const properties = Array.isArray(record.properties)
    ? record.properties.map((item) => {
        const p = (item ?? {}) as Record<string, unknown>
        return {
          id: asString(p.id),
          iri: p.iri ? asString(p.iri) : undefined,
          label: asString(p.label) || asString(p.id),
          property_type: p.property_type ? asString(p.property_type) : undefined,
          domains: Array.isArray(p.domains) ? p.domains.map((d) => asString(d)) : [],
          xsd_type: p.xsd_type ? asString(p.xsd_type) : undefined
        }
      })
    : []
  return {
    project_id: asString(record.project_id),
    branch: asString(record.branch) || 'main',
    commit: record.commit ? asString(record.commit) : undefined,
    classes,
    properties,
    datatypes: Array.isArray(record.datatypes) ? record.datatypes.map((d) => asString(d)) : [],
    relationship_types: Array.isArray(record.relationship_types)
      ? record.relationship_types.map((r) => asString(r))
      : [],
    generated_at: record.generated_at ? asString(record.generated_at) : undefined
  }
}

function normalizeSavedQuery(raw: unknown): SavedQuery {
  const record = (raw ?? {}) as Record<string, unknown>
  return {
    id: asString(record.id),
    project_id: asString(record.project_id),
    name: asString(record.name),
    dialect: asString(record.dialect) || 'sparql',
    query_text: asString(record.query_text),
    visibility: asString(record.visibility) || 'private',
    tags: Array.isArray(record.tags) ? record.tags.map((tag) => asString(tag)) : [],
    created_at: asString(record.created_at),
    updated_at: asString(record.updated_at)
  }
}

export async function fetchIntrospection(
  projectId: string,
  branch?: string
): Promise<IntrospectionFragment> {
  const payload = await apiRequest<unknown>(
    'query-library',
    'introspection',
    {
      method: 'GET',
      url: withQuery(`/projects/${encodeURIComponent(projectId)}/introspection`, { branch })
    },
    { projectId, branch }
  )
  return normalizeIntrospection(payload)
}

export async function listSavedQueries(projectId: string): Promise<SavedQuery[]> {
  const payload = await apiRequest<unknown>(
    'query-library',
    'listSavedQueries',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(projectId)}/saved_queries`
    },
    { projectId }
  )
  const record = (payload ?? {}) as Record<string, unknown>
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(record.queries)
      ? record.queries
      : Array.isArray(record.data)
        ? record.data
        : []
  return list.map(normalizeSavedQuery)
}

export async function createSavedQuery(
  projectId: string,
  payload: SavedQueryPayload
): Promise<SavedQuery> {
  const created = await apiRequest<unknown>(
    'query-library',
    'createSavedQuery',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(projectId)}/saved_queries`,
      data: payload
    },
    { projectId }
  )
  return normalizeSavedQuery(created)
}

export async function updateSavedQuery(
  projectId: string,
  queryId: string,
  payload: SavedQueryPayload
): Promise<SavedQuery> {
  const updated = await apiRequest<unknown>(
    'query-library',
    'updateSavedQuery',
    {
      method: 'PUT',
      url: `/projects/${encodeURIComponent(projectId)}/saved_queries/${encodeURIComponent(queryId)}`,
      data: payload
    },
    { projectId, queryId }
  )
  return normalizeSavedQuery(updated)
}

export async function deleteSavedQuery(projectId: string, queryId: string): Promise<void> {
  await apiRequest<void>(
    'query-library',
    'deleteSavedQuery',
    {
      method: 'DELETE',
      url: `/projects/${encodeURIComponent(projectId)}/saved_queries/${encodeURIComponent(queryId)}`
    },
    { projectId, queryId }
  )
}

export async function createQueryExport(projectId?: string): Promise<QueryExportJob> {
  const payload = await apiRequest<unknown>(
    'query-library',
    'createQueryExport',
    {
      method: 'POST',
      url: '/user/queries/export',
      data: projectId ? { project_id: projectId } : {}
    },
    { projectId }
  )
  const record = (payload ?? {}) as Record<string, unknown>
  return {
    job_id: asString(record.job_id),
    status: asString(record.status) || 'processing',
    download_url: record.download_url ? asString(record.download_url) : undefined,
    filename: record.filename ? asString(record.filename) : undefined,
    expires_at: record.expires_at ? asString(record.expires_at) : undefined,
    query_count: typeof record.query_count === 'number' ? record.query_count : undefined
  }
}
