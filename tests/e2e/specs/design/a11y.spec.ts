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
  { path: '/project/ont-123/versioning/commits', name: 'commits' }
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
