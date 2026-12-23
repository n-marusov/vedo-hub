import { defineConfig, devices } from '@playwright/test';

/**
 * GUI test configuration — page rendering, user stories, a11y, keyboard nav.
 * Runs AFTER API tests in CI gates. Stops on first failure for fast feedback.
 *
 * Usage:
 *   pnpm exec playwright test --config=playwright.gui.config.ts
 */
export default defineConfig({
  testDir: '../specs/gui',
  testIgnore: '**/*-wired.spec.ts',
  globalSetup: '../scripts/global-setup',
  timeout: 30_000,
  retries: 0,           // no retries — first failure stops the run
  maxFailures: 1,        // stop entire run after 1 failure
  reporter: [['list'], ['html'], ['json', { outputFile: '../test-results/gui-results.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:13000',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    // Rebuild the frontend so route/component changes reach the test stack.
    command: 'docker compose --env-file ../../../config/.env.test -f ../../../deploy/docker-compose.test.yml up -d --build --wait --wait-timeout 240',
    url: 'http://localhost:13000/health',
    // Fail fast if a stale dev stack is already bound to the test port.
    reuseExistingServer: process.env.E2E_REUSE_EXISTING === '1',
    timeout: 600_000
  }
});
