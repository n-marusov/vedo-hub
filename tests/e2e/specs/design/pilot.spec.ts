import { expect, test } from '@playwright/test';
import { applyTheme, installDesignFixtures } from './fixtures';

const PILOT_ROUTES = [
  { path: '/dashboard/home', name: 'dashboard' },
  { path: '/project/ont-123/workspace', name: 'workspace' },
  { path: '/dashboard/projects', name: 'projects' },
  { path: '/dashboard/groups', name: 'groups' },
  { path: '/project/ont-123/versioning/commits', name: 'commits' }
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
