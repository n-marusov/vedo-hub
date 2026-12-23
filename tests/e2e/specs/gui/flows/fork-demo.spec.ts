// Validates: US-projects.lifecycle.fork
import { test, expect } from '../../fixtures';
import { ProjectsPage } from '../../../pages/projects.page';

const DEMO_PROJECTS = [
  {
    id: 'org-1',
    name: 'Organization',
    description: 'Организационная структура',
    classCount: 5,
    propertyCount: 3,
    domain: 'organization',
  },
  {
    id: 'product-1',
    name: 'Product',
    description: 'Продукт и его свойства',
    classCount: 4,
    propertyCount: 2,
    domain: 'product',
  },
];

test.describe('Fork demo project', () => {
  test.beforeEach(async ({ page }) => {
    await page.route((url) => url.pathname === '/api/v1/projects', async (route) => {
      if (route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: [], total: 0 }),
        });
      } else {
        await route.fallback();
      }
    });

    await page.route(
      (url) => url.pathname === '/api/v1/groups/vedo-demos/projects',
      async (route) => {
        if (route.request().method() === 'GET') {
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ projects: DEMO_PROJECTS }),
          });
        } else {
          await route.fallback();
        }
      }
    );
  });

  test('US-projects.lifecycle.fork: forks a demo project and opens its workspace', async ({ page }) => {
    await page.route('**/api/v1/projects/org-1/fork', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            project_id: 'new-1',
            ontology_id: 'ont-new-1',
            upstream_project_id: 'org-1',
          }),
        });
      } else {
        await route.fallback();
      }
    });

    const projects = new ProjectsPage(page);
    await projects.goto();

    await page.getByRole('button', { name: /Fork demo project/i }).click();
    const dialog = page.getByRole('dialog', { name: /Fork demo project/i });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Organization', exact: true })).toBeVisible();

    const forkRequest = page.waitForRequest(
      (request) => request.url().includes('/api/v1/projects/org-1/fork') && request.method() === 'POST'
    );
    await dialog.getByTestId('fork-org-1').click();
    await forkRequest;

    await expect(page).toHaveURL(/\/projects\/new-1\/workspace/);
  });

  test('US-projects.lifecycle.fork: shows an access error when fork is forbidden', async ({ page }) => {
    await page.route('**/api/v1/projects/org-1/fork', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Access denied' }),
        });
      } else {
        await route.fallback();
      }
    });

    const projects = new ProjectsPage(page);
    await projects.goto();

    await page.getByRole('button', { name: /Fork demo project/i }).click();
    const dialog = page.getByRole('dialog', { name: /Fork demo project/i });
    await dialog.getByTestId('fork-org-1').click();

    await expect(dialog.locator('.fork-dialog-error')).toContainText(/Access denied/i);
  });
});
