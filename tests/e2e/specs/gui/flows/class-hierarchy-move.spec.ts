// Validates: specs/known-issues.md KI-073
// Validates: US-editor.classes.hierarchy-drag-drop
import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures';
import { OntologyWorkspacePage } from '../../../pages/ontology-workspace.page';

type ClassNode = { id: string; label: string; comment: string | null; children: ClassNode[] };

async function mockWorkspace(page: Page, options: { cycle?: boolean } = {}) {
  let dogParent = 'Mammal';
  const requests: Array<{ method: string; url: string; body: Record<string, unknown> }> = [];

  await page.route('**/api/v1/ontologies/*', async (route) => {
    const url = route.request().url();
    if (route.request().method() !== 'GET' || /\/classes|\/properties|\/individuals|\/validate/.test(url)) {
      return route.continue();
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'University',
        name: 'University',
        label: 'University',
        branch: 'main',
        description: 'Academic ontology',
        class_count: 4,
        property_count: 1,
        individual_count: 0,
      }),
    });
  });

  await page.route('**/api/v1/graphql', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.operationName === 'ClassTree') {
      const dog: ClassNode = { id: 'Dog', label: 'Dog', comment: null, children: [] };
      const mammal: ClassNode = {
        id: 'Mammal',
        label: 'Mammal',
        comment: null,
        children: dogParent === 'Mammal' ? [dog] : [],
      };
      const animal: ClassNode = {
        id: 'Animal',
        label: 'Animal',
        comment: null,
        children: dogParent === 'Animal' ? [dog, mammal] : [mammal],
      };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            classTree: [
              animal,
              { id: 'Plant', label: 'Plant', comment: null, children: [] },
            ],
          },
        }),
      });
      return;
    }
    if (body.operationName === 'Ontology' || body.operationName === 'VersionContext') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: {
            ontology: { id: 'University', name: 'University', branch: 'main', commit: 'abc123', dirty: false },
          },
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: {} }) });
  });

  await page.route('**/api/v1/ontologies/*/classes/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const match = url.pathname.match(/\/classes\/([^/]+)$/);
    const classId = decodeURIComponent(match?.[1] || '');
    if (request.method() === 'GET') {
      const parents = classId === 'Dog' ? [dogParent] : [];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: classId, label: classId, comment: null, parents, children: [] }),
      });
      return;
    }
    const body = JSON.parse(request.postData() || '{}');
    requests.push({ method: request.method(), url: request.url(), body });
    if (request.method() !== 'PUT') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({}) });
      return;
    }
    if (options.cycle && url.searchParams.has('precheck')) {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'ONT-CLASS-CYCLE',
          detail: 'cycle',
          details: { cycle_path: ['Dog', 'Animal', 'Dog'] },
        }),
      });
      return;
    }
    if (url.searchParams.has('precheck')) {
      const parents = Array.isArray(body.parents) ? body.parents.map(String) : [];
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          class_id: classId,
          new_parents: parents,
          lost_properties: parents.includes('Animal') ? ['hasFur'] : [],
        }),
      });
      return;
    }
    const parents = Array.isArray(body.parents) ? body.parents.map(String) : [];
    if (parents.includes('Animal') && !url.searchParams.has('confirm')) {
      await route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({
          error: 'ONT-CLASS-INHERITED-PROPERTIES-LOST',
          detail: 'lost properties',
          details: { lost_properties: ['hasFur'] },
        }),
      });
      return;
    }
    if (classId === 'Dog' && parents.includes('Animal')) dogParent = 'Animal';
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: classId, label: body.label || classId, comment: body.comment || null, parents }),
    });
  });

  return requests;
}

async function expandAnimalAndMammal(page: Page) {
  await expect(page.locator('.class-tree__label', { hasText: 'Animal' })).toBeVisible();
  const animalToggle = page
    .locator('.class-tree__node[data-node-id="Animal"]')
    .locator('.class-tree__toggle')
    .first();
  if (await animalToggle.isVisible().catch(() => false)) {
    await animalToggle.click();
  }
  await expect(page.locator('.class-tree__label', { hasText: 'Mammal' })).toBeVisible();
  const mammalToggle = page
    .locator('.class-tree__node[data-node-id="Mammal"]')
    .locator('.class-tree__toggle')
    .first();
  await mammalToggle.click();
}

test.use({ viewport: { width: 1440, height: 900 } })

test.describe('Class hierarchy move E2E', () => {
  test('should warn before losing inherited properties and persist confirmed move when confirmed', async ({ page }) => {
    const requests = await mockWorkspace(page);
    const workspace = new OntologyWorkspacePage(page);
    await workspace.openOntology('University')
    await workspace.ensureClassTreeVisible();
    await expandAnimalAndMammal(page);
    await expect(page.locator('.class-tree__label', { hasText: 'Dog' })).toBeVisible();

    await page
      .locator('.class-tree__node[data-node-id="Dog"] > .class-tree__row')
      .dragTo(page.locator('.class-tree__node[data-node-id="Animal"] > .class-tree__row').first());

    const confirm = page.getByTestId('workspace-class-move-confirm-confirm');
    await expect(confirm).toBeVisible();
    await expect(page.locator('.dialog__description')).toContainText('hasFur');
    await confirm.click();

    await expect(page.locator('[data-testid="organism-class-tree-move-status"]')).toHaveAttribute(
      'data-state',
      'success'
    );
    expect(requests.some((r) => r.url.includes('precheck=true'))).toBe(true);
    expect(
      requests.some((r) => r.method === 'PUT' && r.url.includes('confirm=true') && Array.isArray(r.body.parents) && (r.body.parents as string[]).includes('Animal'))
    ).toBe(true);
  });

  test('should show a visible cycle error when the backend rejects a cyclic target', async ({ page }) => {
    await mockWorkspace(page, { cycle: true });
    const workspace = new OntologyWorkspacePage(page);
    await workspace.openOntology('University')
    await workspace.ensureClassTreeVisible();
    await expandAnimalAndMammal(page);
    await expect(page.locator('.class-tree__label', { hasText: 'Dog' })).toBeVisible();

    await page
      .locator('.class-tree__node[data-node-id="Dog"] > .class-tree__row')
      .dragTo(page.locator('.class-tree__node[data-node-id="Animal"] > .class-tree__row').first());

    const status = page.locator('[data-testid="organism-class-tree-move-status"]');
    await expect(status).toHaveAttribute('data-state', 'error');
    await expect(status).toContainText(/cycle|цикл/i);
  });
});
