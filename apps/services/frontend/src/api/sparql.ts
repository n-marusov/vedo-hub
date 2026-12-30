// REST API client for SPARQL/CYPHER query execution and NL query generation.
// Per ADR-DES.API.rest-graphql-mutation-boundary.md, execution is REST-only so
// it goes through the gateway DoS defenses and read-only enforcement.

import { createAuthenticatedClient } from '@/api/auth-client'
import { mapApiError } from '@/api/errors'
import { normalizeQueryResponse } from '@/api/query-result'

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

/**
 * Execute a read-only SPARQL query against the ontology through the REST
 * endpoint. Bearer JWT is attached by the request interceptor.
 *
 * Errors:
 *   - 400 SPARQL-SYNTAX-ERROR       — malformed SPARQL
 *   - 400 SPARQL-FORBIDDEN-PATTERN  — pre-filter level 1 blocked the query
 *                                     (see ADR-DES.API.sparql-dos-protection § 2)
 *   - 429 SPARQL-RATE-LIMITED       — gateway rate limit exceeded
 *   - 503 SPARQL-CIRCUIT-OPEN       — circuit breaker is open
 *
 * Re-throws as a plain Error so callers can render `.message` directly.
 */
export async function executeSparql(req: SparqlRequest): Promise<SparqlResult> {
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
