// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FUN.PROCESS.e2e-testing
// Versioning tabs — commits with data, branches, tags, graph nodes, compare diff
import { test, expect } from '../../graphql-fixtures'
import { VersioningPage } from '../../../pages/versioning.page'

test.describe('Versioning Tabs', () => {
  test('should render commit history from API when Commits tab is active', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'commits')
    const commits = versioning.getCommits()
    await expect(commits.first()).toBeVisible()
  })

  test('should render branch list from API when Branches tab is active', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'branches')
    const branches = versioning.getBranches()
    await expect(branches.first()).toBeVisible()
  })

  test('should render tag list from API when Tags tab is active', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'tags')
    const tags = versioning.getTags()
    await expect(tags.first()).toBeVisible()
  })

  test('should render version graph when Graph tab is active', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'graph')
    const nodes = versioning.getGraphNodes()
    await expect(nodes.first()).toBeVisible()
  })

  test('should show diff view when Compare tab is active', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'compare')
    await expect(versioning.getSemanticDiff()).toBeVisible()
  })

  test('should switch tabs and show different content', async ({ page }) => {
    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'commits')
    await versioning.switchTab('branches')
    const branches = versioning.getBranches()
    await expect(branches.first()).toBeVisible()
  })

  test('should show loading state while versioning data loads when the commits request is pending', async ({ page }) => {
    const commitsGate = Promise.withResolvers<void>()
    let held = false
    await page.route('**/api/v1/projects/*/repository/commits*', async (route) => {
      if (route.request().method() !== 'GET') {
        await route.fallback()
        return
      }
      if (!held) {
        held = true
        await commitsGate.promise
      }
      await route.fallback()
    })

    const versioning = new VersioningPage(page)
    await versioning.goto('ont-123', 'commits')

    const loading = page.getByTestId('versioning-loading')
    await expect(loading).toBeVisible()
    await expect(loading).toHaveAttribute('role', 'status')
    await expect(loading.getByTestId('ui-kit-skeleton').first()).toBeVisible()

    commitsGate.resolve()
    await expect(page.getByTestId('versioning-loading')).toHaveCount(0)
    await expect(versioning.getCommits().first()).toBeVisible()
  })
})
