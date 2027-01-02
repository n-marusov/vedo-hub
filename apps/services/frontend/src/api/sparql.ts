// REST API client for SPARQL/CYPHER query execution and NL query generation.
// Per ADR-DES.API.rest-graphql-mutation-boundary.md, execution is REST-only so
// it goes through the gateway DoS defenses and read-only enforcement.

import { createAuthenticatedClient } from '@/api/auth-client'
import { mapApiError } from '@/api/errors'
import { apiRequest, withQuery } from '@/api/http'
import { type QueryDialect, type QueryResult, normalizeQueryResponse } from '@/api/query-result'

const SPARQL_BASE = '/api/v1'
const api = createAuthenticatedClient({ baseURL: SPARQL_BASE })

export interface SparqlRequest {
  ontologyId: string
  query: string
  limit?: number
  offset?: number
}

export interface SparqlResult {
  columns: string[]
  rows: unknown[][]
  total: number
  executionTimeMs: number
}

export interface SparqlErrorResponse {
  error: {
    code: string
    message: string
  }
}

async function executeQuery(
  req: SparqlRequest,
  path: '/sparql' | '/cypher',
  dialect: QueryDialect
): Promise<QueryResult> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: dialect === 'cypher' ? 'cypher.rest.request' : 'sparql.rest.request',
      ontologyId: req.ontologyId,
      queryLength: req.query?.length ?? 0,
      limit: req.limit,
      offset: req.offset,
      ts: new Date().toISOString()
    })
  )

  try {
    const response = await api.post<unknown>(path, {
      ontologyId: req.ontologyId,
      query: req.query,
      limit: req.limit,
      offset: req.offset
    })
    const result = normalizeQueryResponse(response.data, dialect)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: dialect === 'cypher' ? 'cypher.rest.success' : 'sparql.rest.success',
        ontologyId: req.ontologyId,
        totalResults: result.total,
        executionTimeMs: result.executionTimeMs,
        ts: new Date().toISOString()
      })
    )
    return result
  } catch (err) {
    const axiosErr = err as { response?: { data?: SparqlErrorResponse }; message?: string }
    const serverMessage = axiosErr.response?.data?.error?.message
    const message = serverMessage ?? axiosErr.message ?? `${dialect.toUpperCase()} execution failed`
    console.error(
      JSON.stringify({
        level: 'error',
        msg: dialect === 'cypher' ? 'cypher.rest.failed' : 'sparql.rest.failed',
        ontologyId: req.ontologyId,
        error: message,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

export async function executeSparql(req: SparqlRequest): Promise<QueryResult> {
  return executeQuery(req, '/sparql', 'sparql')
}

export async function executeCypher(req: SparqlRequest): Promise<QueryResult> {
  return executeQuery(req, '/cypher', 'cypher')
}

export interface NlQueryProvider {
  id: string
  label: string
  external: boolean
  is_default: boolean
}

export interface NlQueryPolicy {
  available: boolean
  external_provider: boolean
  provider_name: string
  providers: NlQueryProvider[]
  default_provider: string
  ontology_id: string
  ontology_visibility: string
  external_allowed: boolean
  max_length: number
}

export async function fetchNlQueryPolicy(projectId: string): Promise<NlQueryPolicy> {
  const data = await apiRequest<NlQueryPolicy>(
    'sparql',
    'nlPolicy',
    {
      method: 'GET',
      url: withQuery(`/projects/${encodeURIComponent(projectId)}/query/nl-policy`, {})
    },
    { projectId }
  )
  return {
    available: Boolean(data?.available),
    external_provider: Boolean(data?.external_provider),
    provider_name: String(data?.provider_name ?? ''),
    providers: Array.isArray(data?.providers) ? data.providers : [],
    default_provider: String(data?.default_provider ?? data?.provider_name ?? ''),
    ontology_id: String(data?.ontology_id ?? projectId),
    ontology_visibility: String(data?.ontology_visibility ?? 'private'),
    external_allowed: Boolean(data?.external_allowed),
    max_length: typeof data?.max_length === 'number' ? data.max_length : 2000
  }
}

export interface GenerateNlQueryPayload {
  query: string
  dialect: QueryDialect
  provider?: string
  consent?: boolean
  model?: string
}

export async function generateNlQuery(
  projectId: string,
  payload: GenerateNlQueryPayload
): Promise<{
  query: string
  dialect: QueryDialect
  provider_name: string
  external_provider: boolean
  tokens_used: number
}> {
  const data = await apiRequest<Record<string, unknown>>(
    'sparql',
    'nlGenerate',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(projectId)}/query/generate`,
      data: payload
    },
    { projectId, dialect: payload.dialect, queryLength: payload.query.length }
  )
  return {
    query: String(data?.query ?? ''),
    dialect: (String(data?.dialect ?? payload.dialect) === 'cypher'
      ? 'cypher'
      : 'sparql') as QueryDialect,
    provider_name: String(data?.provider_name ?? ''),
    external_provider: Boolean(data?.external_provider),
    tokens_used: typeof data?.tokens_used === 'number' ? data.tokens_used : 0
  }
}

export async function recordNlConsent(
  projectId: string,
  payload: { decision: 'granted' | 'denied'; provider_name: string }
): Promise<void> {
  await apiRequest<void>(
    'sparql',
    'nlConsent',
    {
      method: 'POST',
      url: `/projects/${encodeURIComponent(projectId)}/query/nl-consent`,
      data: payload
    },
    { projectId, decision: payload.decision }
  )
}
