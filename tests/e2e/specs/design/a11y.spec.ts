// Validates: REQ-NFR-ui.usability.accessibility
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-FR-ui.experience.gui-implementation
import { expect, test } from '@playwright/test';
import { applyTheme, installDesignFixtures } from './fixtures';

interface AxeViolation {
  impact?: string | null;
}

declare global {
  interface Window {
    axe: {
      run: () => Promise<{ violations: AxeViolation[] }>;
    };
  }
}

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
  test(`should have no critical axe violations when ${route.name} renders`, async ({
    page
  }) => {
    await installDesignFixtures(page);
    await page.goto(route.path);
    await page.waitForLoadState('networkidle');
    await applyTheme(page, test.info().project.name);
    await page.addScriptTag({ path: require.resolve('axe-core') });

    const violations = await page.evaluate(async () => {
      const results = await window.axe.run();
      return results.violations;
    });

    const blocking = violations.filter(
      (v: AxeViolation) => v.impact === 'critical' || v.impact === 'serious'
    );
    expect(blocking).toHaveLength(0);
  });
}

test('should render theme-aware brand mark without a dark tile in light theme', async ({
  page
}) => {
  await installDesignFixtures(page);
  await page.goto('/dashboard/home');
  await page.waitForLoadState('networkidle');
  await applyTheme(page, 'light');
  const logo = page.locator('.header-brand .brand-logo');
  await expect(logo).toBeVisible();
  const background = await logo.evaluate(
    (el) => getComputedStyle(el).backgroundColor
  );
  expect(background === 'rgba(0, 0, 0, 0)' || background === 'transparent').toBe(
    true
  );
  const hidden = await logo.getAttribute('aria-hidden');
  expect(hidden).toBe('true');
});

test('should expose skip link targeting main content for keyboard users', async ({
  page
}) => {
  await installDesignFixtures(page);
  await page.goto('/dashboard/home');
  await page.waitForLoadState('networkidle');
  await applyTheme(page, 'dark');
  await page.keyboard.press('Tab');
  await expect(page.locator('.skip-link')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main-content')).toBeVisible();
});

test('should not overflow horizontally when viewport is 320px with reduced motion', async ({
  page
}) => {
  await installDesignFixtures(page);
  await page.emulateMedia({ reducedMotion: 'reduce', contrast: 'more' });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto('/project/ont-123/versioning/commits');
  await page.waitForLoadState('networkidle');
  await applyTheme(page, 'dark');
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);
});
