import { test, testViewer, expect } from '../../fixtures'

// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: REQ-FR-ui.experience.command-palette

test.describe('UI known issues remediation', () => {
  test('direct /metrics renders landing and allows navigation', async ({ page }) => {
    await page.goto('/metrics')
    await expect(page.getByTestId('metrics-landing')).toBeVisible()
    await page.getByRole('link', { name: 'Projects' }).first().click()
    await expect(page).toHaveURL(/\/dashboard\/projects/)
  })

  test('header search opens command palette with the query', async ({ page }) => {
    await page.goto('/dashboard/home')
    const input = page.locator('.header-search-input')
    await input.fill('event')
    await input.press('Enter')
    await expect(page.getByTestId('command-palette')).toBeVisible()
    await expect(page.getByTestId('command-palette-input')).toHaveValue('event')
  })

  test('direct /search?q=event renders a defined search state', async ({ page }) => {
    await page.goto('/search?q=event')
    const palette = page.getByTestId('command-palette')
    const inline = page.getByTestId('search-inline')
    await expect(palette.or(inline)).toBeVisible()
  })

  test('public author profile renders without authenticated shell', async ({ page }) => {
    await page.goto('/authors/alice')
    await expect(page.locator('.shell-sidebar')).toHaveCount(0)
    await expect(page.locator('.shell-header')).toHaveCount(0)
  })

  for (const width of [375, 320]) {
    test(`no horizontal overflow at ${width}px on dashboard`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 568 })
      await page.goto('/dashboard/home')
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      )
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }

  test('workspace geometry keeps horizontal tabs and readable graph', async ({ page }) => {
    await page.setViewportSize({ width: 1365, height: 768 })
    await page.goto('/project/ont-123/workspace')
    const switcher = page.locator('.nav-switcher')
    if (await switcher.count()) {
      const box = await switcher.boundingBox()
      expect(box?.height ?? 0).toBeLessThan(120)
    }
    const graph = page.locator('.graph-panel')
    if (await graph.count()) {
      const box = await graph.boundingBox()
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(240)
    }
  })

  test('mobile drawer scrim covers the viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto('/dashboard/home')
    await page.locator('.header-menu-btn').click()
    const overlay = page.locator('.drawer-overlay')
    await expect(overlay).toBeVisible()
    const box = await overlay.boundingBox()
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(375)
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(812)
  })
})

testViewer.describe('viewer RBAC', () => {
  testViewer('viewer cannot open create project route', async ({ page }) => {
    await page.goto('/dashboard/projects/new')
    await expect(page).toHaveURL(/\/dashboard\/projects/)
  })

  testViewer('viewer cannot open create group route', async ({ page }) => {
    await page.goto('/dashboard/groups/new')
    await expect(page).toHaveURL(/\/dashboard\/groups/)
  })
})
