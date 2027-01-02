// Validates: US-browse.search.construct-sparql-query
// Validates: US-browse.search.execute-sparql-query
// Validates: US-browse.search.export-sparql-results
// Validates: US-query.results.unified-response
import { test, expect } from '../../fixtures';
import { SparqlPage } from '../../../pages/sparql.page';

const SPARQL_RESULT = {
  results: [
    { s: 'Person', p: 'rdf:type', o: 'Class' },
    { s: 'Student', p: 'rdfs:subClassOf', o: 'Person' },
  ],
  triple_count: 2,
  execution_time_ms: 12,
};

test.describe('SPARQL builder and results', () => {
  test('should generate a canonical multi-pattern query when builder selections use introspection IRIs', async ({
    page,
  }) => {
    // given: introspection exposes canonical class/property IRIs
    await page.route('**/api/v1/projects/ont-123', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { id: 'ont-123', name: 'Test Project', ontology_id: 'ont-123' } }),
      })
    );
    await page.route('**/api/v1/projects/ont-123/introspection*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          project_id: 'ont-123',
          branch: 'main',
          classes: [
            { id: 'Organization', iri: 'http://vedo.app/Organization', label: 'Organization' },
            { id: 'Department', iri: 'http://vedo.app/Department', label: 'Department' },
          ],
          properties: [
            {
              id: 'worksFor',
              iri: 'http://vedo.app/worksFor',
              label: 'works for',
              domains: ['Organization'],
            },
          ],
          datatypes: ['xsd:string'],
          relationship_types: ['hasDepartment'],
        }),
      })
    );
    await page.route('**/api/v1/projects/ont-123/saved_queries', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ queries: [] }),
      })
    );
    await page.route('**/api/v1/projects/ont-123/query/nl-policy', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ available: false }),
      })
    );
    let executedBody = '';
    await page.route('**/api/v1/sparql', (route) => {
      executedBody = route.request().postData() ?? '';
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(SPARQL_RESULT),
      });
    });

    // when: the visual builder selects Organization -> worksFor -> Department and runs
    const sparql = new SparqlPage(page);
    await sparql.goto('ont-123');
    await expect(page.getByTestId('sparql-builder-subject-class')).toBeVisible();
    await sparql.selectSparqlBuilder('Organization', 'worksFor', 'Department');
    const editor = page.locator('.sparql-editor textarea');
    await expect(editor).toHaveValue(/<http:\/\/vedo\.app\/Organization>/);
    await expect(editor).toHaveValue(/<http:\/\/vedo\.app\/worksFor>/);
    await expect(editor).toHaveValue(/<http:\/\/vedo\.app\/Department>/);
    await sparql.runQuery();

    // then: the executed query uses canonical IRIs and multiple triple patterns
    await expect(sparql.getResults()).toBeVisible();
    expect(executedBody).toContain('?subject a <http://vedo.app/Organization>');
    expect(executedBody).toContain('?subject <http://vedo.app/worksFor> ?object');
    expect(executedBody).toContain('?object a <http://vedo.app/Department>');
  });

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

    // Chromium cancels blob downloads in this Playwright environment; intercept
    // the generated anchor to inspect the exported filename and CSV content.
    await page.evaluate(() => {
      const target = window as unknown as {
        __sparqlExports: Array<{ filename: string; content: string }>;
      };
      target.__sparqlExports = [];
      const originalClick = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        if (!this.download) return originalClick.call(this);
        const filename = this.download;
        const href = this.href;
        void fetch(href)
          .then((response) => response.text())
          .then((content) => target.__sparqlExports.push({ filename, content }));
      };
    });

    await page.getByRole('button', { name: /export/i }).click();
    await page.waitForFunction(() => {
      const target = window as unknown as { __sparqlExports?: unknown[] };
      return Array.isArray(target.__sparqlExports) && target.__sparqlExports.length > 0;
    });
    const exported = await page.evaluate(() => {
      return (window as unknown as {
        __sparqlExports: Array<{ filename: string; content: string }>;
      }).__sparqlExports;
    });
    expect(exported[0].filename).toBe('sparql-results.csv');
    expect(exported[0].content).toContain('"Person"');
    expect(exported[0].content).toContain('"Student"');
  });
});
