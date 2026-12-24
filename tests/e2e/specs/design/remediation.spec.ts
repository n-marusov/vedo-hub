// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-FR-ui.experience.public-landing
// Validates: REQ-NFR-ui.usability.error-feedback
import { expect, test } from '@playwright/test'
import { installDesignFixtures } from './fixtures'

interface AxeViolation {
  impact?: string | null
}

declare global {
  interface Window {
    axe: { run: () => Promise<{ violations: AxeViolation[] }> }
  }
}

test('should render the in-app help page from the sidebar help action', async ({ page }) => {
  await installDesignFixtures(page)
  await page.goto('/dashboard/home')
  await page.waitForLoadState('networkidle')
  await page.goto('/help')
  await page.waitForLoadState('networkidle')

  await expect(page.locator('#help-title')).toBeVisible()
  await expect(page.locator('a.help-link')).toHaveCount(2)
})

test('should resolve /metrics to the SPA metrics page rather than Prometheus text', async ({
  page
}) => {
  await installDesignFixtures(page)
  await page.goto('/metrics')
  await page.waitForLoadState('networkidle')

  await expect(page.locator('.metrics-page')).toBeVisible()
  await expect(page.locator('body')).not.toContainText('# HELP')
})

test('should open the create menu with New project and New group actions', async ({ page }) => {
  await installDesignFixtures(page)
  await page.goto('/dashboard/home')
  await page.waitForLoadState('networkidle')

  await page.getByTestId('header-create-trigger').click()
  await expect(page.getByRole('menuitem', { name: 'New project' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'New group' })).toBeVisible()
})

test('should open the user menu with identity and sign-out', async ({ page }) => {
  await installDesignFixtures(page)
  await page.goto('/dashboard/home')
  await page.waitForLoadState('networkidle')

  await page.getByTestId('header-user-trigger').click()
  await expect(page.getByRole('menuitem', { name: /Sign out/i })).toBeVisible()
})

test('should render the public read-only banner anonymously', async ({ page }) => {
  await installDesignFixtures(page)
  await page.goto('/public/pub-1')
  await page.waitForLoadState('networkidle')

  await expect(page.getByRole('status').filter({ hasText: /read-only|Только чтение/i })).toBeVisible()
  await expect(page.locator('.public-banner')).toBeVisible()
})

test('should show a planned notice when merge requests endpoint is planned', async ({ page }) => {
  await installDesignFixtures(page)
  await page.route('**/api/v1/merge_requests*', (route) =>
    route.fulfill({
      status: 501,
      headers: { 'x-vedo-status': 'planned' },
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Not implemented — planned for M10', x_vedo_status: 'planned' })
    })
  )
  await page.route('**/api/v1/projects/*/merge_requests*', (route) =>
    route.fulfill({
      status: 501,
      headers: { 'x-vedo-status': 'planned' },
      contentType: 'application/json',
      body: JSON.stringify({ message: 'Not implemented — planned for M10', x_vedo_status: 'planned' })
    })
  )
  await page.goto('/dashboard/merge_requests')
  await page.waitForLoadState('networkidle')

  await expect(page.getByTestId('mr-planned')).toBeVisible()
})

test('should have no critical axe violations on the help page', async ({ page }) => {
  await installDesignFixtures(page)
  await page.goto('/help')
  await page.waitForLoadState('networkidle')
  await page.addScriptTag({ path: require.resolve('axe-core') })

  const violations = await page.evaluate(async () => (await window.axe.run()).violations)
  const blocking = violations.filter(
    (violation: AxeViolation) =>
      violation.impact === 'critical' || violation.impact === 'serious'
  )
  expect(blocking).toHaveLength(0)
})
