// Result serialization and download helpers for SPARQL query results.
// Supports CSV (legacy default), JSON, and Turtle exports
// (US-browse.search.export-sparql-results).

export interface SparqlResultSet {
  columns: string[]
  rows: unknown[][]
  total: number
  executionTimeMs: number
}

export type SparqlExportFormat = 'csv' | 'json' | 'turtle'

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  return `"${text.replace(/"/g, '""')}"`
}

export function serializeSparqlResults(
  result: SparqlResultSet,
  format: SparqlExportFormat
): { content: string; mime: string; extension: string } {
  if (format === 'json') {
    return {
      content: JSON.stringify(
        {
          columns: result.columns,
          rows: result.rows,
          total: result.total,
          executionTimeMs: result.executionTimeMs
        },
        null,
        2
      ),
      mime: 'application/json',
      extension: 'json'
    }
  }
  if (format === 'turtle') {
    const lines = [
      '@prefix rdf: <http://www.w3.org/1999/02/22-rdf-syntax-ns#> .',
      '@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .',
      ''
    ]
    result.rows.forEach((row, index) => {
      const subject = escapeLiteral(row[0])
      const predicate = escapeLiteral(row[1])
      const object = escapeLiteral(row[2])
      lines.push(
        `<urn:vedo:result:${index}> rdf:type rdf:Statement ;`,
        `    rdf:subject "${subject}" ;`,
        `    rdf:predicate "${predicate}" ;`,
        `    rdf:object "${object}" .`,
        ''
      )
    })
    return {
      content: lines.join('\n'),
      mime: 'text/turtle',
      extension: 'ttl'
    }
  }
  const header = result.columns.map(csvCell).join(',')
  const body = result.rows.map((row) => row.map((value) => csvCell(value)).join(',')).join('\n')
  return {
    content: `${header}\n${body}`,
    mime: 'text/csv',
    extension: 'csv'
  }
}

function escapeLiteral(value: unknown): string {
  if (value === null || value === undefined) return ''
  return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function sparqlResultFilename(format: SparqlExportFormat): string {
  const ext = format === 'turtle' ? 'ttl' : format
  return `sparql-results.${ext}`
}

export function downloadSparqlResults(result: SparqlResultSet, format: SparqlExportFormat): void {
  const { content, mime } = serializeSparqlResults(result, format)
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = sparqlResultFilename(format)
  document.body.appendChild(a)
  a.click()
  a.remove()
  // Revoking synchronously cancels the download in Chromium before it starts.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
