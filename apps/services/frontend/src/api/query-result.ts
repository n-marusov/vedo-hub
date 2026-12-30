// Shared normalized query-result contract for SPARQL and CYPHER results.
// Backends may return the normalized columns/rows shape, the legacy gateway
// {results, triple_count} envelope, or SPARQL JSON results.

export type QueryDialect = 'sparql' | 'cypher'

export interface QueryResult {
  columns: string[]
  rows: unknown[][]
  total: number
  executionTimeMs: number
  dialect: QueryDialect
}

export class QueryResultShapeError extends Error {
  constructor(message = 'Unsupported query result response shape') {
    super(message)
    this.name = 'QueryResultShapeError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => String(item ?? '')) : []
}

function normalizeCell(value: unknown): unknown {
  if (isRecord(value) && 'value' in value) {
    return value.value
  }
  return value
}

function normalizeRowObjects(results: unknown[]): string[] {
  const columns: string[] = []
  const seen = new Set<string>()
  for (const row of results) {
    if (!isRecord(row)) continue
    for (const key of Object.keys(row)) {
      if (!seen.has(key)) {
        seen.add(key)
        columns.push(key)
      }
    }
  }
  return columns
}

function normalizedEnvelope(
  raw: Record<string, unknown>,
  dialect: QueryDialect
): QueryResult | null {
  if (!Array.isArray(raw.columns) || !Array.isArray(raw.rows)) return null
  const rows = raw.rows.map((row) =>
    Array.isArray(row) ? row.map(normalizeCell) : [normalizeCell(row)]
  )
  return {
    columns: stringArray(raw.columns),
    rows,
    total: finiteNumber(raw.total, rows.length),
    executionTimeMs: finiteNumber(raw.executionTimeMs ?? raw.execution_time_ms, 0),
    dialect
  }
}

function legacyGatewayEnvelope(
  raw: Record<string, unknown>,
  dialect: QueryDialect
): QueryResult | null {
  if (!Array.isArray(raw.results)) return null
  const results = raw.results
  if (results.length > 0 && results.every((item) => Array.isArray(item))) {
    const rows = results.map((row) => (row as unknown[]).map(normalizeCell))
    const columns = Array.isArray(raw.columns)
      ? stringArray(raw.columns)
      : (rows[0]?.map((_, index) => `col${index + 1}`) ?? [])
    return {
      columns,
      rows,
      total: finiteNumber(raw.triple_count ?? raw.total, rows.length),
      executionTimeMs: finiteNumber(raw.execution_time_ms ?? raw.executionTimeMs, 0),
      dialect
    }
  }
  if (results.some((item) => !isRecord(item))) {
    throw new QueryResultShapeError('Legacy results must be objects or arrays')
  }
  const columns = normalizeRowObjects(results)
  const rows = results.map((item) =>
    columns.map((column) => normalizeCell((item as Record<string, unknown>)[column]))
  )
  return {
    columns,
    rows,
    total: finiteNumber(raw.triple_count ?? raw.total, rows.length),
    executionTimeMs: finiteNumber(raw.execution_time_ms ?? raw.executionTimeMs, 0),
    dialect
  }
}

function sparqlJsonEnvelope(
  raw: Record<string, unknown>,
  dialect: QueryDialect
): QueryResult | null {
  if (!isRecord(raw.head) || !isRecord(raw.results)) return null
  const head = raw.head
  const result = raw.results
  if (!Array.isArray(head.vars) || !Array.isArray(result.bindings)) return null
  const columns = stringArray(head.vars)
  const rows = result.bindings.map((binding) => {
    const record = isRecord(binding) ? binding : {}
    return columns.map((column) => {
      const cell = record[column]
      if (isRecord(cell) && 'value' in cell) return cell.value
      return cell
    })
  })
  return {
    columns,
    rows,
    total: finiteNumber(result.total ?? result.total_results ?? raw.total_results, rows.length),
    executionTimeMs: finiteNumber(raw.execution_time_ms ?? raw.executionTimeMs, 0),
    dialect
  }
}

export function normalizeQueryResponse(raw: unknown, dialect: QueryDialect): QueryResult {
  if (!isRecord(raw)) {
    throw new QueryResultShapeError('Query result must be an object')
  }
  const normalized = normalizedEnvelope(raw, dialect)
  if (normalized) return normalized
  const legacy = legacyGatewayEnvelope(raw, dialect)
  if (legacy) return legacy
  const sparql = sparqlJsonEnvelope(raw, dialect)
  if (sparql) return sparql
  throw new QueryResultShapeError()
}
