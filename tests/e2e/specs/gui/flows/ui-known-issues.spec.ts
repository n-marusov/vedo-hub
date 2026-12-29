import { test, testViewer, expect } from '../../fixtures'
import { test as baseTest, type Page } from '@playwright/test'
import { installReviewFixtures } from '../../../fixtures/review-fixtures'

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
    const switcher = page.locator('.workspace-center-bar')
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

const PROJECT_ID = 'ont-123'

async function openWithEnglishLocale(page: Page, path: string) {
  await page.addInitScript(() => {
    localStorage.setItem('vedo-locale', 'en')
  })
  await installReviewFixtures(page)
  await page.goto(path)
  await page.waitForLoadState('networkidle')
}

baseTest.describe('UI known issues — project context, history, and navigation', () => {
  baseTest('should show the project name in Workspace and Overview breadcrumbs and title', async ({
    page
  }) => {
    // given/when: workspace opens for a project UUID
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/workspace`)

    // then: breadcrumb and toolbar show the project name, not the raw UUID
    const workspaceCrumbs = page.locator('.workspace-breadcrumbs')
    await expect(workspaceCrumbs).toContainText('ProductOntology')
    await expect(page.locator('.ontology-toolbar__ontology')).toHaveCount(0)
    await expect(page.getByTestId('workspace-commit')).toBeVisible()

    // when: overview opens
    await page.goto(`/project/${PROJECT_ID}/overview`)
    await page.waitForLoadState('networkidle')

    // then: breadcrumbs include Projects and project context, and the title is the project name
    const crumbs = page.locator('.breadcrumbs')
    await expect(crumbs).toContainText('Projects')
    await expect(crumbs).toContainText('ProductOntology')
    await expect(page.locator('.page-header__title')).toContainText('ProductOntology')
  })

  baseTest('should include Projects and project context in Members and Merge requests breadcrumbs', async ({
    page
  }) => {
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/members`)
    await expect(page.locator('.breadcrumbs')).toContainText('Projects')
    await expect(page.locator('.breadcrumbs')).toContainText('ProductOntology')

    await page.goto(`/project/${PROJECT_ID}/merge_requests`)
    await page.waitForLoadState('networkidle')
    await expect(page.locator('.breadcrumbs')).toContainText('Projects')
    await expect(page.locator('.breadcrumbs')).toContainText('ProductOntology')
    await expect(page.getByTestId('mr-row-1')).toBeVisible()
  })

  baseTest('should agree on overview checklist, validation history, and merge requests', async ({
    page
  }) => {
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/overview`)

    // then: checklist reflects real project data fetched from the shared surfaces
    await expect(page.getByTestId('overview-checklist-item-create-class')).toContainText(
      'completed'
    )
    await expect(page.getByTestId('overview-checklist-item-run-validation')).toContainText(
      'completed'
    )
    await expect(page.getByTestId('overview-checklist-item-review-mr')).toContainText('completed')
    await expect(page.getByTestId('overview-last-validation')).not.toContainText('2026-12-22T')

    // when: validation page opens
    await page.goto(`/project/${PROJECT_ID}/validation`)
    await page.waitForLoadState('networkidle')

    // then: single validation CTA and the same stored validation date is shown
    await expect(page.locator('.run-btn')).toHaveCount(1)
    await expect(page.locator('.validation-context')).not.toContainText('Never')
  })

  baseTest('should expose accessible graph controls and commit metadata in the revision switcher', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1365, height: 768 })
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/workspace`)

    // when: TBox graph view opens from the center switch
    await page.getByTestId('workspace-center-view-toggle').getByRole('radio', { name: /navigation/i }).click()
    const kindToggle = page.getByTestId('graph-kind-toggle')
    if (await kindToggle.isVisible().catch(() => false)) {
      await kindToggle.getByRole('radio', { name: 'TBox' }).click()
    }

    // then: graph is a region with named controls and no duplicate Vue Flow controls
    const graph = page.locator('.graph-viz')
    await expect(graph).toHaveAttribute('role', 'region')
    await expect(page.getByRole('button', { name: 'Zoom in' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Zoom out' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Fit view' })).toBeVisible()
    await expect(page.locator('.vue-flow__controls')).toHaveCount(0)
    await expect(page.getByTestId('graph-view-toggle').getByRole('radio', { name: 'Table' })).toBeVisible()

    // when: revision switcher opens
    await page.getByTestId('revision-context-trigger').click()

    // then: commit options show message/author instead of raw UUID, and the trigger has a separator
    await expect(page.getByTestId('revision-context-trigger')).toContainText('·')
    const listbox = page.getByTestId('revision-context-listbox')
    await expect(listbox).toContainText('Add Product class hierarchy')
    await expect(listbox).toContainText('Alice Smith')
  })

  baseTest('should keep the inspector reachable at 1200px and avoid duplicate mobile tree labels', async ({
    page
  }) => {
    // given: 1200px viewport (1024–1280 range)
    await page.setViewportSize({ width: 1200, height: 768 })
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/workspace`)

    // then: inspector drawer control is available and opens the panel
    const inspectorToggle = page.locator('button[aria-controls="workspace-inspector-drawer"]')
    await expect(inspectorToggle).toBeVisible()
    await inspectorToggle.click()
    await expect(page.locator('#workspace-inspector-drawer')).toBeVisible()

    // when: viewport shrinks to 375px
    await page.setViewportSize({ width: 375, height: 812 })
    await page.reload()
    await page.waitForLoadState('networkidle')

    // then: tree drawer button has a stable control and opens the class drawer
    const drawerToggle = page.getByTestId('workspace-tree-drawer-toggle')
    await expect(drawerToggle).toBeVisible()
    const activeViewText = await page
      .getByTestId('workspace-center-view-toggle')
      .locator('[role="radio"][aria-checked="true"]')
      .innerText()
    const drawerText = await drawerToggle.innerText()
    expect(drawerText.trim()).not.toBe(activeViewText.trim())
  })

  baseTest('should link dialog labels and render embedded entity history/blame without duplication', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await openWithEnglishLocale(
      page,
      `/project/${PROJECT_ID}/workspace?ref=main&entity=class-product`
    )

    // when: Create Class dialog opens from the class panel toolbar
    await page.getByTestId('workspace-create-class').click()

    // then: visible labels are programmatically linked to the fields
    await expect(page.getByLabel('rdfs:label *')).toBeVisible()
    await expect(page.getByLabel('rdfs:comment')).toBeVisible()
    await page.keyboard.press('Escape')

    // when: history tab opens
    await page.getByTestId('property-panel-tab-history').click()

    // then: no nested header/tabs; history and copy actions render
    await expect(page.getByTestId('entity-history-entry-a1b2c3d4e5f6')).toBeVisible()
    await expect(page.locator('.entity-history__header')).toHaveCount(0)
    await expect(page.locator('.entity-history__tabs')).toHaveCount(0)
    await expect(page.getByTestId('entity-copy-iri')).toBeVisible()

    // when: blame tab opens
    await page.getByTestId('property-panel-tab-blame').click()
    await expect(page.getByTestId('entity-blame-row-ax-1')).toBeVisible()
  })

  baseTest('should group project navigation, keep the active item visible, and define distinct MR labels', async ({
    page
  }) => {
    await page.setViewportSize({ width: 1365, height: 768 })
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/versioning/commits`)

    // then: project rail uses the project section as its heading and keeps the active item visible
    await expect(page.locator('.sidebar-header-text')).toContainText('Project')
    await expect(page.locator('.sidebar-section')).toHaveCount(0)
    const active = page.locator('.sidebar-item--active')
    await expect(active).toContainText('Versioning')
    await expect(active).toBeVisible()

    // then: project and global MR items have distinct labels
    const labels = await page.locator('.sidebar-item-label').allInnerTexts()
    expect(labels).toContain('Merge requests')
    expect(labels).not.toContain('All requests')

    await page.goto('/dashboard/home')
    await page.waitForLoadState('networkidle')
    const globalLabels = await page.locator('.sidebar-item-label').allInnerTexts()
    expect(globalLabels).toContain('All requests')
    expect(globalLabels).not.toContain('Merge requests')
  })

  baseTest('should give links and controls at least 24px hit targets', async ({ page }) => {
    await page.setViewportSize({ width: 1365, height: 768 })
    await openWithEnglishLocale(page, `/project/${PROJECT_ID}/overview`)

    for (const locator of [
      page.locator('[data-testid="overview-last-validation"] .overview-card__link'),
      page.locator('[data-testid="overview-recent-commits"] .overview-card__link')
    ]) {
      const box = await locator.boundingBox()
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(24)
    }

    await page.goto(`/project/${PROJECT_ID}/releases`)
    await page.waitForLoadState('networkidle')
    const releaseLink = page.getByTestId('release-public-link').first()
    const releaseBox = await releaseLink.boundingBox()
    expect(releaseBox?.height ?? 0).toBeGreaterThanOrEqual(24)
  })
})
