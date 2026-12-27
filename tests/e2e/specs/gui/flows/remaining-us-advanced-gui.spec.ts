// Validates: US-api.saved-queries.crud
// Validates: US-api.query.export
// Validates: US-api.sparql.execute
// Validates: US-releases.lifecycle.publish-doi
// Validates: US-deployments.lifecycle.track

import { test, expect } from '../../fixtures';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

test.describe('Query library, DOI and deployments UI', () => {
  test('loads a saved query, runs it, and saves a new query', async ({ page }) => {
    const queries: Array<Record<string, unknown>> = [
      {
        id: 'q1',
        project_id: 'p1',
        name: 'Saved Q',
        dialect: 'sparql',
        query_text: 'SELECT ?s WHERE { ?s ?p ?o }',
        visibility: 'private',
        tags: [],
        created_at: '2026-12-23T00:00:00Z',
        updated_at: '2026-12-23T00:00:00Z',
      },
    ];

    await page.route('**/api/v1/projects/p1/introspection*', async (route) => {
      await route.fulfill(json({ classes: [], properties: [], individuals: [], generated_at: '2026-12-23T00:00:00Z' }));
    });
    await page.route('**/api/v1/projects/p1/saved_queries', async (route) => {
      if (route.request().method() === 'POST') {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        const created = {
          id: 'q2',
          project_id: 'p1',
          name: body.name,
          dialect: body.dialect,
          query_text: body.query_text,
          visibility: body.visibility,
          tags: body.tags ?? [],
          created_at: '2026-12-23T00:00:01Z',
          updated_at: '2026-12-23T00:00:01Z',
        };
        queries.push(created);
        await route.fulfill(json(created, 201));
      } else {
        await route.fulfill(json({ queries, total: queries.length }));
      }
    });
    await page.route('**/api/v1/sparql', async (route) => {
      await route.fulfill(
        json({ columns: ['s'], rows: [['http://example.org/a']], total: 1, executionTimeMs: 7 })
      );
    });

    await page.goto('/project/p1/query');
    await page.getByRole('button', { name: 'Saved Q', exact: true }).click();
    await expect(page.getByLabel('SPARQL query input')).toHaveValue('SELECT ?s WHERE { ?s ?p ?o }');

    await page.getByRole('button', { name: /Run/ }).click();
    await expect(page.getByTestId('query-results-table')).toContainText('http://example.org/a');
    await expect(page.getByTestId('query-results-export-csv')).toBeVisible();

    await page.getByTestId('saved-query-name').fill('Second query');
    await page.getByTestId('saved-query-save').click();
    await expect(page.getByTestId('saved-query-q2')).toContainText('Second query');
  });

  test('registers a DOI and shows the identifier', async ({ page }) => {
    await page.route('**/api/v1/projects/p1/releases/rel-1/doi', async (route) => {
      await route.fulfill(
        json({
          id: 'rel-1',
          tag_name: 'v1.0.0',
          name: 'First release',
          commit_id: 'c1',
          doi: '10.5555/vedo.abcdef123456',
        })
      );
    });
    await page.route('**/api/v1/projects/p1/releases/rel-1/citation', async (route) => {
      await route.fulfill(json({ citation: 'First release (v1.0.0). DOI: 10.5555/vedo.abcdef123456.' }));
    });
    await page.route('**/api/v1/projects/p1/releases', async (route) => {
      await route.fulfill(
        json({
          releases: [
            {
              id: 'rel-1',
              tag_name: 'v1.0.0',
              name: 'First release',
              commit_id: 'c1',
              created_at: '2026-12-23T00:00:00Z',
            },
          ],
          total: 1,
        })
      );
    });
    await page.route('**/api/v1/projects/p1/star', async (route) => {
      await route.fulfill(json({ starred: false, count: 0 }));
    });
    await page.route('**/api/v1/projects/p1/members', async (route) => {
      await route.fulfill(json({ data: [], total: 0 }));
    });

    await page.goto('/project/p1/releases');
    await expect(page.getByTestId('doi-citation-card')).toBeVisible();
    await page.getByTestId('doi-register-button').click();
    await expect(page.getByTestId('doi-value')).toContainText('10.5555/vedo.abcdef123456');
  });

  test('lists deployments from the REST API', async ({ page }) => {
    await page.route('**/api/v1/deployments*', async (route) => {
      await route.fulfill(
        json({
          deployments: [
            {
              id: 'dep-1',
              project_id: 'p1',
              status: 'active',
              branch: 'main',
              environment: 'production',
              created_at: '2026-12-23T00:00:00Z',
            },
          ],
          total: 1,
        })
      );
    });

    const responsePromise = page.waitForResponse((res) => res.url().includes('/api/v1/deployments'));
    await page.goto('/dashboard/deployments');
    await responsePromise;
    await expect(page.getByRole('heading', { name: /deployments/i })).toBeVisible();
    await expect(page.getByTestId('page-deployments-show-stopped')).toBeVisible();
  });
});
