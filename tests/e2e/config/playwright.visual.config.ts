import { defineConfig, devices } from '@playwright/test';

/**
 * Design contract gate — 5 pilot routes in dark/light:
 * visual baselines + axe WCAG 2.2 AA checks.
 *
 * Usage:
 *   pnpm exec playwright test --config=playwright.visual.config.ts
 *   pnpm exec playwright test --config=playwright.visual.config.ts --update-snapshots
 */
export default defineConfig({
  testDir: '../specs/design',
  timeout: 30_000,
  retries: 0,
  reporter: [['list'], ['html'], ['json', { outputFile: '../test-results/design-results.json' }]],
  snapshotPathTemplate: '{testDir}/__screenshots__/{projectName}/{arg}{ext}',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:13000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1
  },
  projects: [
    { name: 'dark', use: { ...devices['Desktop Chrome'], colorScheme: 'dark' } },
    { name: 'light', use: { ...devices['Desktop Chrome'], colorScheme: 'light' } }
  ],
  webServer: {
    command: 'docker compose --env-file ../../../config/.env.test -f ../../../deploy/docker-compose.test.yml up -d --build --wait --wait-timeout 240',
    url: 'http://localhost:13000/health',
    reuseExistingServer: process.env.E2E_REUSE_EXISTING === '1',
    timeout: 600_000
  }
});
