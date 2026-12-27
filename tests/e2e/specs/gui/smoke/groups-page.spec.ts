// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FUN.PROCESS.e2e-testing
// Validates: REQ-FUN.ORG.group-crud
// Validates: REQ-FR-org.organization.group-dashboard-navigation
// Groups page — hierarchy, expand/collapse, search, create group
import { test, expect } from '../../graphql-fixtures'
import { GroupsPage } from '../../../pages/groups.page'

test.describe('Groups Page', () => {
  test('should render group hierarchy from API when page loads', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    const items = groups.getGroups()
    await expect(items.first()).toBeVisible()
  })

  test('should expand group to reveal children when expand is clicked', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await groups.expandGroup('Engineering')
    const children = page.locator('.group-child-row')
    await expect(children.first()).toBeVisible()
  })

  test('should collapse group and hide children when collapse is clicked', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await groups.expandGroup('Engineering')
    await groups.collapseGroup('Engineering')
    const children = page.locator('.group-child-row')
    await expect(children).toHaveCount(0)
  })

  test('should filter groups when search query is entered', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await groups.search('Engineering')
    const items = groups.getGroups()
    await expect(items.first()).toBeVisible()
  })

  test('should render group names as links and navigate to the group page', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    const groupLink = groups.getGroupLink('Research')
    await expect(groupLink).toHaveAttribute('href', '/dashboard/groups/grp-003')
    await groupLink.click()
    await expect(page).toHaveURL(/\/dashboard\/groups\/grp-003$/)
  })

  test('should indent nested groups one step per nesting level', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    await groups.expandGroup('Engineering')
    await expect(groups.getGroupRow('Data Science')).toBeVisible()
    await expect(groups.getIndentWidth('Data Science')).toHaveAttribute('style', /width:\s*24px/)

    await groups.expandGroup('Data Science')
    await expect(groups.getGroupRow('ML Platform')).toBeVisible()
    await expect(groups.getIndentWidth('ML Platform')).toHaveAttribute('style', /width:\s*48px/)

    const parentBox = await groups.getFolderIcon('Data Science').boundingBox()
    const childBox = await groups.getFolderIcon('ML Platform').boundingBox()
    expect(parentBox).toBeTruthy()
    expect(childBox).toBeTruthy()
    expect(childBox!.x - parentBox!.x).toBeCloseTo(24, 0)

    await groups.collapseGroup('Data Science')
    await expect(groups.getGroupRow('ML Platform')).toHaveCount(0)
  })

  test('should not render project rows for a leaf group with projects', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    const researchRow = groups.getGroupRow('Research')
    await expect(researchRow).toBeVisible()
    await expect(researchRow.locator('.gp-row-chevron-btn')).toHaveCount(0)
    await expect(groups.getProjectRows()).toHaveCount(0)
  })

  test('should show tooltips on subgroup, project and member counter icons', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    const cases = [
      ['subgroups', /(Subgroups|Подгруппы):\s*1/],
      ['projects', /(Projects|Проекты):\s*5/],
      ['members', /(Members|Участники):\s*12/]
    ] as const

    for (const [kind, pattern] of cases) {
      const tooltip = groups.getCounterTooltip('Engineering', kind)
      await expect(tooltip).toBeHidden()
      await groups.hoverCounterIcon('Engineering', kind)
      await expect(tooltip).toBeVisible()
      await expect(tooltip).toHaveText(pattern)
    }
  })

  test('should render localized relative created time on group rows', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await expect(groups.getCreatedLabel('Engineering')).toHaveText(
      /(Created 3 months ago|Создано 3 месяца назад)/
    )
  })

  test('should render role badge and row actions menu', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await expect(groups.getRoleBadge('Engineering')).toHaveText(/(Owner|Владелец)/)

    await groups.getRowActions('Engineering').click()
    await expect(page.getByRole('menuitem', { name: /(Open group|Открыть группу)/ })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: /(Copy link|Копировать ссылку)/ })).toBeVisible()
  })

  test('should switch between member and inactive tabs', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()
    await expect(groups.getTab('member')).toHaveAttribute('aria-selected', 'true')

    await groups.getTab('inactive').click()
    await expect(page.locator('[data-testid="groups-inactive-empty-state"]')).toBeVisible()
    await expect(groups.getProjectRows()).toHaveCount(0)

    await groups.getTab('member').click()
    await expect(groups.getGroups().first()).toBeVisible()
  })
})

test.describe('Create Group', () => {
  test('should create a private group and show it in the list', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    // "New group" navigates to the create page (not a dialog)
    await groups.clickNewGroup()
    await expect(page).toHaveURL(/\/dashboard\/groups\/new/)

    // Fill the create-group form
    await page.locator('.cgp-input').fill('Research Team')

    // Submit
    await page.locator('.cgp-btn-create').click()

    // Should redirect to the new group detail page, then back to list shows the group
    await expect(page).toHaveURL(/\/dashboard\/groups\/[^/]+/, { timeout: 5000 })
    await page.goto('/dashboard/groups')
    await expect(groups.getGroupByName('Research Team')).toBeVisible()
  })

  test('should show validation error when creating group with empty name', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    // Navigate to create page
    await groups.clickNewGroup()
    await expect(page).toHaveURL(/\/dashboard\/groups\/new/)

    // Submit empty form
    await page.locator('.cgp-btn-create').click()

    // Validation error should appear (Russian locale)
    await expect(page.locator('.cgp-error-text')).toBeVisible()
  })

  test('should create a group with public visibility', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    await groups.clickNewGroup()
    await expect(page).toHaveURL(/\/dashboard\/groups\/new/)

    // Fill name and pick public visibility
    await page.locator('.cgp-input').fill('Open Research')
    await page.locator('input.cgp-vis-radio[value="public"]').check()

    await page.locator('.cgp-btn-create').click()

    // Should redirect to the new group detail page
    await expect(page).toHaveURL(/\/dashboard\/groups\/[^/]+/, { timeout: 5000 })
    await page.goto('/dashboard/groups')
    await expect(groups.getGroupByName('Open Research')).toBeVisible()
  })

  test('should close create page on cancel', async ({ page }) => {
    const groups = new GroupsPage(page)
    await groups.goto()

    await groups.clickNewGroup()
    await expect(page).toHaveURL(/\/dashboard\/groups\/new/)

    // Cancel returns to the groups list
    await page.locator('.cgp-btn-cancel').click()
    await expect(page).toHaveURL(/\/dashboard\/groups$/)
  })
})
