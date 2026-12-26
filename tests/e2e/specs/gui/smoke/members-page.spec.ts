// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FUN.PROCESS.e2e-testing
// Members page — list with roles, inline edit, remove with confirmation, last-owner protection
//
// NOTE: Members page uses REST API (api/org.ts: listMembers) not GraphQL.
// Switched from graphql-fixtures to fixtures + REST route mocks.
import { test, expect } from '../../fixtures'
import { MembersPage } from '../../../pages/members.page'

const MOCK_MEMBERS = [
  { user_id: 'user-456', username: 'owner_seed', avatar_url: '', role: 'Owner', added_at: '2026-01-15T10:00:00Z' },
  { user_id: 'user-789', username: 'editor_seed', avatar_url: '', role: 'Editor', added_at: '2026-02-20T14:30:00Z' },
  { user_id: 'user-012', username: 'viewer_seed', avatar_url: '', role: 'Viewer', added_at: '2026-03-10T09:15:00Z' },
]

test.describe('Members Page', () => {
  test.beforeEach(async ({ page }) => {
    // Mock members REST endpoints using the API's snake_case contract.
    await page.route('**/api/v1/projects/*/members**', async (route) => {
      const method = route.request().method()
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: MOCK_MEMBERS }),
        })
      } else if (method === 'PUT') {
        const memberId = route.request().url().split('/').pop() ?? ''
        const body = JSON.parse(route.request().postData() || '{}')
        const member = MOCK_MEMBERS.find((m) => m.user_id === memberId) ?? MOCK_MEMBERS[0]
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: { ...member, role: body.role } }),
        })
      } else {
        await route.continue()
      }
    })
  })

  test('should render member list from API when page loads', async ({ page }) => {
    const members = new MembersPage(page)
    await members.goto('ont-123')
    const items = members.getMembers()
    await expect(items.first()).toBeVisible()
  })

  test('should change member role when role select is changed', async ({ page }) => {
    const members = new MembersPage(page)
    await members.goto('ont-123')
    await members.editRole('editor_seed', 'Viewer')
    await expect(page.getByText(/role updated/i)).toBeVisible()
  })

  test('should show confirmation dialog before removing a member', async ({ page }) => {
    const members = new MembersPage(page)
    await members.goto('ont-123')
    await page.locator('.table-row', { hasText: 'viewer_seed' }).getByRole('button', { name: /remove/i }).click()
    await expect(page.getByText(/confirm/i)).toBeVisible()
  })

  test('should prevent removing the last owner', async ({ page }) => {
    const members = new MembersPage(page)
    await members.goto('ont-123')
    const lastOwner = page.locator('.table-row').filter({ hasText: 'owner_seed' }).last()
    const removeBtn = lastOwner.getByRole('button', { name: /remove/i })
    await expect(removeBtn).toBeDisabled()
    await expect(removeBtn).toHaveAttribute('title', /cannot remove last owner/i)
  })
})
