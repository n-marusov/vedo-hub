import { defineConfig, devices } from '@playwright/test';

/**
 * M7 real-stack smoke configuration — MVP demo chain + MCP JSON-RPC smoke.
 * Runs against the seeded isolated test stack (docker-compose.test.yml) with
 * the deterministic document-extractor stub provider (LLM_PROVIDER=stub).
 *
 * Usage:
 *   pnpm exec playwright test --config=config/playwright.m7.demo.config.ts
 */
export default defineConfig({
  testDir: '../specs/m7',
  globalSetup: '../scripts/global-setup',
  timeout: 120_000,
  // Real-stack specs share the live test stack and persistence restarts
  // services; run serially so restarts cannot race other specs.
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: '../test-results/m7-results.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:13000',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command:
      'docker compose --env-file ../../../config/.env.test -f ../../../deploy/docker-compose.test.yml up -d --wait --wait-timeout 240',
    url: 'http://localhost:13000/health',
    reuseExistingServer: process.env.E2E_REUSE_EXISTING === '1',
    timeout: 600_000,
  },
});
