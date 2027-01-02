// Validates: US-query.results.unified-response
// Validates: REQ-FR-api.contract.cypher-query-language
// Validates: KI-106
import { QueryResultShapeError, normalizeQueryResponse } from '@/api/query-result'
import { describe, expect, it } from 'vitest'

// Validates: US-query.results.unified-response
// Validates: REQ-FR-api.contract.cypher-query-language
describe('normalizeQueryResponse', () => {
  it('should preserve normalized columns rows and execution time when given the native contract', () => {
    // given: a response already in the normalized columns/rows shape
    const raw = {
      columns: ['class', 'label'],
      rows: [['Person', 'Person']],
      total: 1,
      executionTimeMs: 12
    }

    // when: the response is normalized for SPARQL
    const result = normalizeQueryResponse(raw, 'sparql')

    // then: columns, rows, total and execution time are preserved
    expect(result).toEqual({
      columns: ['class', 'label'],
      rows: [['Person', 'Person']],
      total: 1,
      executionTimeMs: 12,
      dialect: 'sparql'
    })
  })

  it('should convert legacy gateway results into deterministic columns and rows when execution_time_ms is missing', () => {
    // given: a legacy gateway envelope with object rows and no timing field
    const raw = {
      results: [
        { s: { value: 'Person' }, p: 'rdf:type', o: { value: 'Class' } },
        { s: 'Student', p: 'rdfs:subClassOf', o: 'Person', extra: 'x' }
      ],
      triple_count: 42
    }

    // when: the response is normalized for SPARQL
    const result = normalizeQueryResponse(raw, 'sparql')

    // then: columns are first-row order plus sorted extras, cells unwrap values, and totals fall back to triple_count
    expect(result.columns).toEqual(['s', 'p', 'o', 'extra'])
    expect(result.rows).toEqual([
      ['Person', 'rdf:type', 'Class', undefined],
      ['Student', 'rdfs:subClassOf', 'Person', 'x']
    ])
    expect(result.total).toBe(42)
    expect(result.executionTimeMs).toBe(0)
  })

  it('should normalize SPARQL JSON bindings when given head vars and bindings', () => {
    // given: a SPARQL JSON response with typed binding values
    const raw = {
      head: { vars: ['s', 'o'] },
      results: {
        bindings: [
          {
            s: { type: 'uri', value: 'http://example/Person' },
            o: { type: 'literal', value: 'Person' }
          }
        ]
      }
    }

    // when: the response is normalized for SPARQL
    const result = normalizeQueryResponse(raw, 'sparql')

    // then: the bindings become rows in the declared column order
    expect(result.columns).toEqual(['s', 'o'])
    expect(result.rows).toEqual([['http://example/Person', 'Person']])
    expect(result.total).toBe(1)
    expect(result.dialect).toBe('sparql')
  })

  it('should return an empty result when given an empty legacy results array', () => {
    // given: a gateway response with no results
    const raw = { results: [], triple_count: 0, execution_time_ms: 4 }

    // when: the response is normalized for CYPHER
    const result = normalizeQueryResponse(raw, 'cypher')

    // then: the empty result keeps the dialect and timing
    expect(result.columns).toEqual([])
    expect(result.rows).toEqual([])
    expect(result.total).toBe(0)
    expect(result.executionTimeMs).toBe(4)
    expect(result.dialect).toBe('cypher')
  })

  it('should throw QueryResultShapeError when given an unsupported response shape', () => {
    // given: a response with no recognized result fields
    const raw = { status: 'ok' }

    // when: the response is normalized
    const normalize = () => normalizeQueryResponse(raw, 'sparql')

    // then: a typed shape error is raised
    expect(normalize).toThrow(QueryResultShapeError)
  })
})
