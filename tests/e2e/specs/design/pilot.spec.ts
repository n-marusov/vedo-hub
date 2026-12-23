// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.accessibility
import { expect, test } from '@playwright/test';
import { applyTheme, installDesignFixtures } from './fixtures';

const PILOT_ROUTES = [
  { path: '/dashboard/home', name: 'dashboard' },
  { path: '/project/ont-123/workspace', name: 'workspace' },
  { path: '/dashboard/projects', name: 'projects' },
  { path: '/dashboard/groups', name: 'groups' },
  { path: '/project/ont-123/versioning/commits', name: 'commits' },
  { path: '/project/ont-123/versioning/compare', name: 'compare' },
  { path: '/project/ont-123/overview', name: 'overview' },
  { path: '/project/ont-123/merge_requests/1', name: 'merge-request-detail' },
  { path: '/dashboard/inbox', name: 'inbox' },
  { path: '/project/ont-123/releases', name: 'releases' }
] as const;

for (const route of PILOT_ROUTES) {
  test(`should match visual baseline when ${route.name} renders`, async ({
    page
  }) => {
    await installDesignFixtures(page);
    await page.goto(route.path);
    await page.waitForLoadState('networkidle');
    await applyTheme(page, test.info().project.name);
    await expect(page).toHaveScreenshot(`${route.name}.png`, {
      animations: 'disabled',
      caret: 'hide'
    });
  });
}
