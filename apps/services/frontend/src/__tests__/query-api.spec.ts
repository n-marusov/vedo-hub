// Validates: REQ-FR-api.contract.cypher-query-language
// Validates: US-query.results.unified-response
// Validates: REQ-FR-ui.experience.external-llm-consent
import { ApiError } from '@/api/errors'
import type * as HttpModule from '@/api/http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { postMock } = vi.hoisted(() => ({ postMock: vi.fn() }))

vi.mock('@/api/auth-client', () => ({
  createAuthenticatedClient: () => ({ post: postMock })
}))

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpModule>()
  return {
    ...actual,
    apiRequest: vi.fn()
  }
})

import { apiRequest } from '@/api/http'
import {
  executeCypher,
  executeSparql,
  fetchNlQueryPolicy,
  generateNlQuery,
  recordNlConsent
} from '@/api/sparql'

describe('query API clients', () => {
  beforeEach(() => {
    postMock.mockReset()
    vi.mocked(apiRequest).mockReset()
    vi.spyOn(console, 'info').mockImplementation(() => undefined)
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should execute SPARQL through /sparql when normalized result is returned', async () => {
    // given: the gateway returns the normalized SPARQL response shape
    postMock.mockResolvedValueOnce({
      data: {
        columns: ['s', 'p', 'o'],
        rows: [['Person', 'rdf:type', 'Class']],
        total: 1,
        execution_time_ms: 12
      }
    })

    // when: SPARQL is executed
    const result = await executeSparql({
      ontologyId: 'ont-1',
      query: 'SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10',
      limit: 10,
      offset: 0
    })

    // then: the normalized result and request payload are returned
    expect(postMock).toHaveBeenCalledWith('/sparql', {
      ontologyId: 'ont-1',
      query: 'SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10',
      limit: 10,
      offset: 0
    })
    expect(result).toMatchObject({
      columns: ['s', 'p', 'o'],
      rows: [['Person', 'rdf:type', 'Class']],
      total: 1,
      executionTimeMs: 12,
      dialect: 'sparql'
    })
  })

  it('should execute CYPHER through /cypher when legacy results array is returned', async () => {
    // given: the gateway returns the legacy {results, triple_count} envelope
    postMock.mockResolvedValueOnce({
      data: {
        results: [{ n: 'Organization', r: 'hasDepartment', m: 'Department' }],
        triple_count: 1,
        execution_time_ms: 7
      }
    })

    // when: CYPHER is executed
    const result = await executeCypher({
      ontologyId: 'ont-1',
      query: 'MATCH (n:Organization)-[r:hasDepartment]->(m:Department) RETURN n, r, m LIMIT 10'
    })

    // then: the response is normalized with CYPHER dialect and derived columns
    expect(postMock).toHaveBeenCalledWith(
      '/cypher',
      expect.objectContaining({ ontologyId: 'ont-1', query: expect.stringContaining('MATCH') })
    )
    expect(result).toMatchObject({
      columns: ['n', 'r', 'm'],
      rows: [['Organization', 'hasDepartment', 'Department']],
      total: 1,
      executionTimeMs: 7,
      dialect: 'cypher'
    })
  })

  it('should preserve server domain errors when query execution fails', async () => {
    // given: the gateway rejects a query with a stable domain code
    postMock.mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 403,
        data: {
          error: {
            code: 'GATEWAY-NL-CONSENT-REQUIRED',
            message: 'Explicit consent is required'
          }
        }
      },
      message: 'Request failed with status code 403'
    })

    // when: the query is executed
    const failure = executeSparql({ ontologyId: 'ont-1', query: 'SELECT ?s WHERE { ?s ?p ?o }' })

    // then: the mapped error keeps the server code and message
    await expect(failure).rejects.toMatchObject({
      name: 'ApiError',
      code: 'forbidden',
      status: 403,
      domainCode: 'GATEWAY-NL-CONSENT-REQUIRED',
      message: 'Explicit consent is required'
    })
    await expect(failure).rejects.toBeInstanceOf(ApiError)
  })

  it('should read NL query policy with defaults when server omits optional fields', async () => {
    // given: the policy endpoint returns only availability flags
    vi.mocked(apiRequest).mockResolvedValueOnce({ available: true })

    // when: the policy is loaded for a project
    const policy = await fetchNlQueryPolicy('proj-1')

    // then: the endpoint is project-scoped and defaults are normalized
    expect(apiRequest).toHaveBeenCalledWith(
      'sparql',
      'nlPolicy',
      expect.objectContaining({
        method: 'GET',
        url: '/projects/proj-1/query/nl-policy'
      }),
      expect.objectContaining({ projectId: 'proj-1' })
    )
    expect(policy).toMatchObject({
      available: true,
      external_provider: false,
      provider_name: '',
      providers: [],
      default_provider: '',
      ontology_visibility: 'private',
      external_allowed: false,
      max_length: 2000
    })
  })

  it('should generate an NL query with the selected provider and consent flag', async () => {
    // given: the gateway returns a generated CYPHER query
    vi.mocked(apiRequest).mockResolvedValueOnce({
      query: 'MATCH (n:Class) RETURN n LIMIT 10',
      dialect: 'cypher',
      provider_name: 'openai',
      external_provider: true,
      tokens_used: 42
    })

    // when: generation is requested
    const result = await generateNlQuery('proj-1', {
      query: 'show classes',
      dialect: 'cypher',
      provider: 'openai',
      consent: true
    })

    // then: the project endpoint receives the payload and returns normalized metadata
    expect(apiRequest).toHaveBeenCalledWith(
      'sparql',
      'nlGenerate',
      expect.objectContaining({
        method: 'POST',
        url: '/projects/proj-1/query/generate',
        data: {
          query: 'show classes',
          dialect: 'cypher',
          provider: 'openai',
          consent: true
        }
      }),
      expect.objectContaining({ projectId: 'proj-1', dialect: 'cypher', queryLength: 12 })
    )
    expect(result).toEqual({
      query: 'MATCH (n:Class) RETURN n LIMIT 10',
      dialect: 'cypher',
      provider_name: 'openai',
      external_provider: true,
      tokens_used: 42
    })
  })

  it('should record an explicit NL consent decision through the project endpoint', async () => {
    // given: the consent endpoint acknowledges the decision
    vi.mocked(apiRequest).mockResolvedValueOnce(undefined)

    // when: the decision is recorded
    await recordNlConsent('proj-1', { decision: 'granted', provider_name: 'openai' })

    // then: the audit payload targets the project consent endpoint
    expect(apiRequest).toHaveBeenCalledWith(
      'sparql',
      'nlConsent',
      expect.objectContaining({
        method: 'POST',
        url: '/projects/proj-1/query/nl-consent',
        data: { decision: 'granted', provider_name: 'openai' }
      }),
      expect.objectContaining({ projectId: 'proj-1', decision: 'granted' })
    )
  })
})
