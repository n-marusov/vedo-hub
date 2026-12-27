// Validates: REQ-NFR-ui.usability.design-system-consistency
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.accessibility
//
// Deterministic UI-state coverage for loading skeleton -> data, error + Retry -> recovery,
// and empty state with CTA. Every response is controlled by deferred page.route handlers;
// no fixed sleeps are used.
import { test, expect } from '../../fixtures'
import { MetricsPage } from '../../../pages/metrics.page'

const MOCK_METRICS = {
  counters: {
    classCount: 156,
    propertyCount: 89,
    individualCount: 1204,
    axiomCount: 18450,
    commentCount: 42,
    mergeRequestCount: 3,
  },
  trends: [
    { date: '2026-03-01', classCount: 140, propertyCount: 80, individualCount: 1100 },
    { date: '2026-03-08', classCount: 148, propertyCount: 85, individualCount: 1150 },
    { date: '2026-03-15', classCount: 156, propertyCount: 89, individualCount: 1204 },
  ],
}

test.describe('MVP UI states', () => {
  test('should show loading skeleton then metrics data when the metrics request is deferred', async ({ page }) => {
    const gate = Promise.withResolvers<void>()
    let requestSeen = false

    await page.route('**/api/v1/metrics/ontologies/*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue()
        return
      }
      requestSeen = true
      await gate.promise
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_METRICS),
      })
    })

    const metrics = new MetricsPage(page)
    await metrics.goto('ont-123')

    const loading = page.getByTestId('metrics-loading')
    await expect(loading).toBeVisible()
    await expect(loading).toHaveAttribute('role', 'status')
    await expect(loading.getByTestId('ui-kit-skeleton').first()).toBeVisible()
    await expect.poll(() => requestSeen).toBe(true)

    gate.resolve()

    await expect(page.getByTestId('metrics-loading')).toHaveCount(0)
    await expect(metrics.getKpiCounters().first()).toBeVisible()
    await expect(page.getByText('156', { exact: true })).toBeVisible()
  })

  test('should show mapped error and recover when Retry is activated after a metrics failure', async ({ page }) => {
    let attempts = 0

    await page.route('**/api/v1/metrics/ontologies/*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue()
        return
      }
      attempts += 1
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INTERNAL', message: 'raw server failure' } }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(MOCK_METRICS),
      })
    })

    const metrics = new MetricsPage(page)
    await metrics.goto('ont-123')

    const errorState = page.getByTestId('metrics-error')
    await expect(errorState).toBeVisible()
    await expect(errorState.getByRole('alert')).toBeVisible()
    await expect(page.getByText('raw server failure')).toHaveCount(0)
    await expect(page.getByTestId('metrics-retry')).toBeVisible()

    await page.getByTestId('metrics-retry').click()

    await expect(errorState).toHaveCount(0)
    await expect(metrics.getKpiCounters().first()).toBeVisible()
    expect(attempts).toBe(2)
  })

  test('should show empty state with CTA when the metrics landing list is empty', async ({ page }) => {
    await page.route('**/api/v1/metrics/ontologies', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.continue()
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([]),
      })
    })

    await page.goto('/metrics')

    const empty = page.getByTestId('metrics-landing').getByTestId('ui-kit-empty-state')
    await expect(empty).toBeVisible()
    await expect(empty).toHaveAttribute('role', 'status')
    await expect(empty).toHaveAttribute('data-state', 'with-cta')

    const cta = empty.getByRole('link', { name: /open projects/i })
    await expect(cta).toBeVisible()
    await cta.click()
    await expect(page).toHaveURL(/\/dashboard\/projects/)
  })

  test('should retry SHACL validation when Retry is activated after a failure', async ({ page }) => {
    let attempts = 0

    await page.route('**/api/v1/projects/ont-123', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { id: 'ont-123', name: 'Atlas' } }),
      })
    })
    await page.route('**/api/v1/ontologies/*/validate*', async (route) => {
      if (route.request().method() !== 'POST') {
        await route.continue()
        return
      }
      attempts += 1
      if (attempts === 1) {
        await route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'INTERNAL', message: 'validation crashed' } }),
        })
        return
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          status: 'passed',
          violations: [],
          validated_at: '2026-12-25T00:00:00Z',
        }),
      })
    })

    await page.goto('/project/ont-123/shacl')

    await expect(page.getByTestId('shacl-empty')).toBeVisible()
    await page.getByTestId('shacl-empty-run').click()

    const errorState = page.getByTestId('shacl-error')
    await expect(errorState).toBeVisible()
    await expect(errorState.getByRole('alert')).toBeVisible()
    await expect(page.getByTestId('shacl-validation-result')).toHaveCount(0)

    await page.getByTestId('shacl-retry').click()

    await expect(errorState).toHaveCount(0)
    await expect(page.getByTestId('shacl-validation-result')).toBeVisible()
    await expect(page.getByTestId('shacl-validation-result')).toContainText(/passed|0 violation/i)
    expect(attempts).toBe(2)
  })
})
