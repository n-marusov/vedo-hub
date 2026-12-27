// Validates: specs/known-issues.md KI-077, KI-082, KI-083, KI-094, KI-095
// Validates: US-projects.lifecycle.fork, US-org.groups.create, US-admin.access.assign-role
import type { Page } from '@playwright/test'
import { expect, test } from '../../fixtures'

const DASHBOARD = {
  widgets: [
    {
      id: 'review_requested',
      title: 'Review requested',
      count: 2,
      icon: 'git-merge',
      subtitle: 'Merge requests awaiting your review',
      time: ''
    },
    {
      id: 'projects',
      title: 'Projects',
      count: 1,
      icon: 'folder',
      subtitle: 'Visible projects',
      time: ''
    }
  ],
  demoProjects: [
    {
      id: 'org-demo',
      name: 'Organization',
      description: 'Organizational demo ontology',
      classCount: 5,
      propertyCount: 3,
      domain: 'org'
    }
  ],
  recentOntologies: [],
  activityFeed: [],
  attentionItems: []
}

const GROUP = {
  id: 'grp-1',
  slug: 'research',
  name: 'Research',
  description: 'Research group',
  visibility: 'private',
  child_count: 0,
  project_count: 1,
  member_count: 1
}

async function mockApi(page: Page) {
  const requests: Array<{ method: string; pathname: string; body: Record<string, unknown> }> = []
  let members = [
    { user_id: 'alice', username: 'alice', role: 'Owner', added_at: null }
  ]

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()
    const body = request.postData() ? JSON.parse(request.postData() as string) : {}
    if (method !== 'GET') {
      requests.push({ method, pathname: path, body: body as Record<string, unknown> })
    }

    if (path === '/api/v1/dashboard') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: DASHBOARD,
          metadata: { partial: false, errors: {} }
        })
      })
      return
    }

    if (path === '/api/v1/projects/org-demo/fork' && method === 'POST') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          project_id: 'new-project',
          ontology_id: 'new-ontology',
          upstream_project_id: 'org-demo'
        })
      })
      return
    }

    if (path === '/api/v1/groups' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: [GROUP] })
      })
      return
    }
    if (path === '/api/v1/groups/grp-1' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: GROUP })
      })
      return
    }
    if (path === '/api/v1/groups/grp-1/projects' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          projects: [
            {
              id: 'proj-1',
              name: 'Research Project',
              description: 'Research ontology project',
              visibility: 'private'
            }
          ]
        })
      })
      return
    }
    if (path === '/api/v1/groups/grp-1/members' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [{ user_id: 'alice', username: 'alice', role: 'Owner', added_at: null }]
        })
      })
      return
    }

    if (path === '/api/v1/projects/ont-1' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ data: { id: 'ont-1', name: 'University' } })
      })
      return
    }
    if (path === '/api/v1/projects/ont-1/members') {
      if (method === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: members })
        })
        return
      }
      if (method === 'POST') {
        const userId = String((body as Record<string, unknown>).user_id ?? '')
        const role = String((body as Record<string, unknown>).role ?? 'Reporter')
        const added = { user_id: userId, username: userId, role, added_at: null }
        members = [...members, added]
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ data: added })
        })
        return
      }
    }

    if (path === '/api/v1/inbox' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          items: [
            {
              id: 'in-1',
              kind: 'review_requested',
              title: 'Review MR 1',
              subtitle: 'Waiting for review',
              created_at: '2026-12-26T10:00:00Z',
              read: false,
              done: false
            },
            {
              id: 'in-2',
              kind: 'mention',
              title: 'Mention',
              subtitle: 'You were mentioned',
              created_at: '2026-12-26T11:00:00Z',
              read: false,
              done: false
            }
          ]
        })
      })
      return
    }
    if (path === '/api/v1/inbox/counters' && method === 'GET') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ unread: 2 })
      })
      return
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: [] })
    })
  })

  return { requests }
}

test.describe('M7 demo, organization, members and localization E2E', () => {
  test('should fork a demo project from the dashboard quick start when clicked', async ({ page }) => {
    const { requests } = await mockApi(page)
    await page.goto('/dashboard/home')
    await expect(page.getByTestId('dashboard-fork-quick-start-fork')).toBeVisible()
    await page.getByTestId('dashboard-fork-quick-start-fork').click()
    await expect(page).toHaveURL(/\/project\/new-project\/workspace/)
    expect(requests.some((r) => r.method === 'POST' && r.pathname.endsWith('/fork'))).toBe(true)
  })

  test('should open group detail from the groups list and render projects/members without project nav leakage', async ({
    page
  }) => {
    await mockApi(page)
    await page.goto('/dashboard/groups')
    await page.getByTestId('page-groups-row-link').click()
    await expect(page).toHaveURL(/\/dashboard\/groups\/grp-1/)
    await expect(page.getByTestId('page-group-detail-projects')).toContainText('Research Project')
    await expect(page.getByTestId('page-group-detail-members')).toContainText('alice')
    await expect(page.locator('.shell-sidebar a[href^="/project/grp-1"]')).toHaveCount(0)
  })

  test('should add a member with a full role label when the add form is submitted', async ({ page }) => {
    const { requests } = await mockApi(page)
    await page.goto('/project/ont-1/members')
    await page.getByTestId('page-members-add').click()
    await page.getByTestId('page-members-add-user').fill('carol')
    await page.locator('.members-add-form select').selectOption('Reporter')
    await page.getByTestId('page-members-add-submit').click()
    await expect(page.getByText('carol')).toBeVisible()
    expect(requests.some((r) => r.method === 'POST' && r.pathname.endsWith('/members'))).toBe(true)
    expect(
      requests.find((r) => r.method === 'POST' && r.pathname.endsWith('/members'))?.body
    ).toEqual({ user_id: 'carol', role: 'Reporter' })
  })

  test('should localize dashboard widgets and inbox plural forms when switching ru to en', async ({
    page
  }) => {
    await mockApi(page)
    await page.addInitScript(() => {
      if (!localStorage.getItem('vedo-locale')) localStorage.setItem('vedo-locale', 'ru')
    })
    await page.goto('/dashboard/home')
    await expect(page.getByText('Запрошено ревью')).toBeVisible()

    await page.goto('/dashboard/inbox')
    await expect(page.getByTestId('inbox-result-count')).toHaveText('2 элемента')

    await page.evaluate(() => localStorage.setItem('vedo-locale', 'en'))
    await page.reload()
    await expect(page.getByTestId('inbox-result-count')).toHaveText('2 items')
  })
})
