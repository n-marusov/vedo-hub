// Validates: REQ-FR-ui.experience.command-palette
// Validates: US-a11y.search.fulltext-keyboard
// Validates: US-browse.search.command-palette
import { test, expect } from '../../fixtures';
import { SearchPage } from '../../../pages/search.page';
import type { Page, Route } from '@playwright/test';

const PROJECT_ID = 'ont-search-e2e';

const SEARCH_ITEMS = [
  {
    id: 'class-product',
    type: 'class',
    label: 'Product',
    subtitle: 'Class',
    iri: 'http://vedo.app/Product',
    projectId: PROJECT_ID,
    route: `/project/${PROJECT_ID}/workspace?entity=class-product`
  },
  {
    id: 'mr-1',
    type: 'merge_request',
    label: 'Product merge request',
    subtitle: '!1 open',
    projectId: PROJECT_ID,
    route: `/project/${PROJECT_ID}/merge_requests/1`
  },
  {
    id: 'comment-1',
    type: 'comment',
    label: 'Product comment',
    subtitle: 'alice',
    projectId: PROJECT_ID,
    route: `/project/${PROJECT_ID}/comments`
  },
  {
    id: 'project-event',
    type: 'project',
    label: 'Event Platform',
    subtitle: 'Project',
    projectId: PROJECT_ID,
    route: `/project/${PROJECT_ID}/overview`
  }
];

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
}

async function installSearchRoutes(page: Page): Promise<URLSearchParams[]> {
  const calls: URLSearchParams[] = [];
  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    const method = request.method();

    if (path === '/api/v1/search' && method === 'GET') {
      calls.push(url.searchParams);
      const query = (url.searchParams.get('q') ?? '').toLowerCase();
      const scope = url.searchParams.get('scope') ?? 'all';
      const typeForScope: Record<string, string> = {
        classes: 'class',
        properties: 'property',
        individuals: 'individual',
        comments: 'comment',
        merge_requests: 'merge_request',
        commits: 'commit',
        projects: 'project'
      };
      const items = SEARCH_ITEMS.filter((item) => {
        if (query === 'zzzz') return false;
        if (query && !item.label.toLowerCase().includes(query)) return false;
        if (scope !== 'all' && typeForScope[scope] && item.type !== typeForScope[scope]) return false;
        return true;
      });
      return json(route, { items, total: items.length });
    }
    if (path === `/api/v1/projects/${PROJECT_ID}` && method === 'GET') {
      return json(route, {
        data: { id: PROJECT_ID, name: 'Search Project', ontology_id: PROJECT_ID, visibility: 'internal' }
      });
    }
    if (path === '/api/v1/projects' && method === 'GET') {
      return json(route, { data: [{ id: PROJECT_ID, name: 'Search Project' }], total: 1 });
    }
    if (path === '/api/v1/dashboard' && method === 'GET') {
      return json(route, {
        success: true,
        data: {
          widgets: [],
          demoProjects: [],
          recentOntologies: [],
          activityFeed: [],
          attentionItems: []
        },
        metadata: { partial: false, errors: {} }
      });
    }
    if (method === 'GET') return json(route, {});
    return json(route, { error: { message: `Unmocked endpoint: ${method} ${path}` } }, 404);
  });
  return calls;
}

test.describe('Command palette and scoped search', () => {
  test('should hide project commands and show an explanation when outside a project context', async ({
    page
  }) => {
    // given: the dashboard is open and the palette is invoked with Ctrl+K
    await installSearchRoutes(page);
    const search = new SearchPage(page);
    await page.goto('/dashboard/home');
    await search.openPaletteWithKeyboard();

    // then: project commands are absent and the explanation is rendered
    await expect(page.getByTestId('command-palette-project-context-hint')).toBeVisible();
    await expect(search.getPaletteOption('command-new-class')).toHaveCount(0);
    await expect(search.getPaletteOption('command-run-validation')).toHaveCount(0);
  });

  test('should expose project commands when the palette opens inside a project route', async ({
    page
  }) => {
    // given: a project-scoped route is open
    await installSearchRoutes(page);
    const search = new SearchPage(page);
    await page.goto(`/project/${PROJECT_ID}/query`);
    await search.openPaletteWithKeyboard();

    // then: project commands are available and no project-context hint is shown
    await expect(search.getPaletteOption('command-new-class')).toBeVisible();
    await expect(search.getPaletteOption('command-run-validation')).toBeVisible();
    await expect(page.getByTestId('command-palette-project-context-hint')).toHaveCount(0);
  });

  test('should filter palette results by query and show the empty state for no matches', async ({
    page
  }) => {
    // given: the palette is open on the dashboard
    await installSearchRoutes(page);
    const search = new SearchPage(page);
    await page.goto('/dashboard/home');
    await search.openPaletteWithKeyboard();

    // when: a matching query and then a no-match query are entered
    await search.fillPalette('Product');
    await expect(search.getPaletteOption('class-product')).toBeVisible();
    await expect(search.getPaletteOption('mr-1')).toBeVisible();
    await search.fillPalette('zzzz');
    await expect(page.getByTestId('command-palette-empty')).toBeVisible();
    await expect(search.getPaletteOption('class-product')).toHaveCount(0);
  });

  test('should switch palette scopes and send the matching backend scope parameter', async ({
    page
  }) => {
    // given: the palette is open with Product results across entity types
    const calls = await installSearchRoutes(page);
    const search = new SearchPage(page);
    await page.goto('/dashboard/home');
    await search.openPaletteWithKeyboard();
    await search.fillPalette('Product');
    await expect(search.getPaletteOption('class-product')).toBeVisible();

    // when: the classes and comments scopes are selected
    const classesRequest = page.waitForRequest(
      (request) =>
        request.url().includes('/api/v1/search') &&
        new URL(request.url()).searchParams.get('scope') === 'classes'
    );
    await search.getPaletteScope('classes').click();
    await classesRequest;
    await expect(search.getPaletteOption('class-product')).toBeVisible();
    await expect(search.getPaletteOption('comment-1')).toHaveCount(0);

    const commentsRequest = page.waitForRequest(
      (request) =>
        request.url().includes('/api/v1/search') &&
        new URL(request.url()).searchParams.get('scope') === 'comments'
    );
    await search.getPaletteScope('comments').click();
    await commentsRequest;
    await expect(search.getPaletteOption('comment-1')).toBeVisible();
    await expect(search.getPaletteOption('class-product')).toHaveCount(0);

    // then: the requests carry the corresponding scope values
    expect(calls.some((params) => params.get('scope') === 'classes')).toBe(true);
    expect(calls.some((params) => params.get('scope') === 'comments')).toBe(true);
  });

  test('should render inline /search results without opening the palette and activate them with Enter', async ({
    page
  }) => {
    // given: /search?q=event is opened directly
    await installSearchRoutes(page);
    const search = new SearchPage(page);
    await search.gotoInline('event');

    // then: the inline form renders and the global palette stays closed
    await expect(search.getInlinePanel()).toBeVisible();
    await expect(search.getPalette()).toHaveCount(0);
    await expect(search.getInlineInput()).toHaveValue('event');
    const result = search.getInlineResult('project', 'project-event');
    await expect(result).toBeVisible();

    // when: the inline result is activated from the keyboard
    await result.focus();
    await page.keyboard.press('Enter');

    // then: the target route opens
    await expect(page).toHaveURL(new RegExp(`/project/${PROJECT_ID}/overview$`));
  });

  test('should navigate palette results with arrow keys and Enter and return focus on Escape', async ({
    page
  }) => {
    // given: the dashboard is open and the brand control is focused
    await installSearchRoutes(page);
    const search = new SearchPage(page);
    await page.goto('/dashboard/home');
    const brand = page.locator('.header-brand');
    await brand.focus();

    // when: the palette opens, filters results, and Enter activates the active result
    await page.keyboard.press('Control+K');
    await expect(search.getPalette()).toBeVisible();
    await search.fillPalette('Product');
    await expect(search.getPaletteOption('class-product')).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');

    // then: the result route opens and the palette closes
    await expect(page).toHaveURL(new RegExp(`/project/${PROJECT_ID}/workspace`));
    await expect(search.getPalette()).toHaveCount(0);

    // when: the palette is reopened and Escape is pressed
    await page.goto('/dashboard/home');
    await brand.focus();
    await page.keyboard.press('Control+K');
    await expect(search.getPalette()).toBeVisible();
    await page.keyboard.press('Escape');

    // then: the palette closes and focus returns to the brand control
    await expect(search.getPalette()).toHaveCount(0);
    await expect(brand).toBeFocused();
  });
});
