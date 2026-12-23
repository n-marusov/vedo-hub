import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '../specs',
  globalSetup: '../scripts/global-setup',
  timeout: 30_000,
  retries: 2,
  reporter: [['html'], ['json', { outputFile: '../test-results/results.json' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:13000',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } }
  ],
  webServer: {
    command: 'docker compose --env-file ../../../config/.env.test -f ../../../deploy/docker-compose.test.yml up -d --build --wait --wait-timeout 240',
    url: 'http://localhost:13000/health',
    reuseExistingServer: process.env.E2E_REUSE_EXISTING === '1',
    timeout: 600_000
  }
});
