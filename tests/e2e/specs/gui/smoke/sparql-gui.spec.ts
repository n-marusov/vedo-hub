// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FUN.PROCESS.e2e-testing
// SPARQL GUI — enter query, run, results table, loading, error, export
import { test, expect } from '../../graphql-fixtures'
import { SparqlPage } from '../../../pages/sparql.page'

test.describe('SPARQL GUI', () => {
  test('should enter a SPARQL query when user types in the editor', async ({ page }) => {
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT * WHERE { ?s ?p ?o } LIMIT 10')
    const editor = page.locator('.sparql-editor textarea, .cm-editor')
    await expect(editor).not.toBeEmpty()
  })

  test('should run query and display results table when execute is clicked', async ({ page }) => {
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT * WHERE { ?s ?p ?o } LIMIT 10')
    await sparql.runQuery()
    const results = sparql.getResults()
    await expect(results).toBeVisible()
  })

  test('should show loading state while query is executing', async ({ page }) => {
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT * WHERE { ?s ?p ?o } LIMIT 10')
    await sparql.runQuery()
    await expect(page.locator('.spq-loading')).toBeVisible({ timeout: 2000 })
  })

  test('should show error message when query execution fails', async ({ page }) => {
    await page.route('**/api/v1/sparql', route => {
      route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'SPARQL-SYNTAX-ERROR', message: 'Query error' } }),
      })
    })
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT INVALID')
    await sparql.runQuery()
    await expect(page.getByRole('alert').filter({ hasText: /query error/i }).first()).toBeVisible()
  })

  test('should format query when format button is clicked', async ({ page }) => {
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT * WHERE { ?s ?p ?o }')
    await sparql.formatQuery()
  })

  test('should export results when export button is clicked', async ({ page }) => {
    const sparql = new SparqlPage(page)
    await sparql.goto('ont-123')
    await sparql.enterQuery('SELECT * WHERE { ?s ?p ?o } LIMIT 10')
    await sparql.runQuery()
    await page.getByRole('button', { name: /export/i }).click()
  })
})
