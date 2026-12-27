// Validates: US-browse.search.construct-sparql-query
// Validates: US-browse.search.execute-sparql-query
// Validates: US-browse.search.export-sparql-results
// Validates: US-query.results.unified-response
import { readFileSync } from 'fs';
import { test, expect } from '../../fixtures';
import { SparqlPage } from '../../../pages/sparql.page';

const SPARQL_RESULT = {
  columns: ['s', 'p', 'o'],
  rows: [
    ['Person', 'rdf:type', 'Class'],
    ['Student', 'rdfs:subClassOf', 'Person'],
  ],
  total: 2,
  executionTimeMs: 12,
};

test.describe('SPARQL builder and results', () => {
  test('constructs and formats a query in the SPARQL editor', async ({ page }) => {
    // US-browse.search.construct-sparql-query: build and format a query
    const sparql = new SparqlPage(page);
    await sparql.goto('ont-123');

    await expect(page.getByRole('heading', { name: /SPARQL Query Builder/i })).toBeVisible();
    await sparql.enterQuery('select ?s ?p ?o where { ?s ?p ?o } limit 10');
    await sparql.formatQuery();

    const editor = page.locator('.sparql-editor textarea');
    await expect(editor).toHaveValue(/SELECT/);
    await expect(editor).toHaveValue(/WHERE/);
  });

  test('executes a query and shows results in a table', async ({ page }) => {
    // US-browse.search.execute-sparql-query: run query and render results
    await page.route('**/api/v1/sparql', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SPARQL_RESULT),
      });
    });

    const sparql = new SparqlPage(page);
    await sparql.goto('ont-123');
    await sparql.enterQuery('SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10');
    await sparql.runQuery();

    const results = sparql.getResults();
    await expect(results).toBeVisible();
    await expect(results).toContainText('Person');
    await expect(results).toContainText('Student');
    await expect(page.locator('.spq-results-summary')).toContainText('2 results');
  });

  test('shows a read-only error when a mutation query is submitted', async ({ page }) => {
    // US-browse.search.execute-sparql-query: reject mutating SPARQL
    await page.route('**/api/v1/sparql', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({
          error: {
            code: 'GATEWAY-QUERY-READONLY',
            message: 'Only read-only SPARQL queries are allowed',
          },
        }),
      });
    });

    const sparql = new SparqlPage(page);
    await sparql.goto('ont-123');
    await sparql.enterQuery('INSERT DATA { <urn:a> <urn:b> <urn:c> }');
    await sparql.runQuery();

    await expect(page.locator('.spq-error')).toContainText('Only read-only SPARQL queries are allowed');
  });

  test('exports query results as CSV', async ({ page }) => {
    // US-browse.search.export-sparql-results + US-query.results.unified-response
    await page.route('**/api/v1/sparql', async (route) => {
      if (route.request().method() !== 'POST') return route.fallback();
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SPARQL_RESULT),
      });
    });

    const sparql = new SparqlPage(page);
    await sparql.goto('ont-123');
    await sparql.enterQuery('SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10');
    await sparql.runQuery();
    await expect(sparql.getResults()).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /export/i }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toBe('sparql-results.csv');
    const filePath = await download.path();
    expect(filePath).not.toBeNull();
    const csv = readFileSync(filePath as string, 'utf8');
    expect(csv).toContain('"Person"');
    expect(csv).toContain('"Student"');
  });
});
