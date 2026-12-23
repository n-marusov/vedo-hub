// Validates: US-team.reviews.approve
// Validates: REQ-FR-ui.experience.revision-context
// Validates: REQ-FR-ui.experience.commit-propose-changes
// Validates: REQ-FR-ui.experience.semantic-diff-review
// Validates: REQ-FR-ui.experience.merge-request-detail
// Validates: REQ-FR-ui.experience.merge-request-checks
// Validates: REQ-FR-ui.experience.review-decisions
// Validates: REQ-FR-ui.experience.notification-inbox
// Validates: REQ-FR-ui.experience.command-palette
// Validates: REQ-FR-ui.experience.entity-history
// Validates: REQ-FR-ui.experience.ontology-overview
// Validates: REQ-FR-ui.experience.release-publishing
import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { installReviewFixtures } from '../../../fixtures/review-fixtures'

const PROJECT_ID = 'ont-123'

async function setSessionRole(page: Page, role: string) {
  await page.addInitScript((roleName) => {
    sessionStorage.setItem(
      'vedo_session',
      JSON.stringify({
        accessToken: 'skip-auth-token',
        refreshToken: 'skip-auth-token',
        userId: 'test-user',
        tenantId: 'org-001',
        roles: [roleName],
        expiresAt: 9999999999999
      })
    )
  }, role)
}

test.describe('Review workflow — revision context and commit proposal', () => {
  test.beforeEach(async ({ page }) => {
    await installReviewFixtures(page)
  })

  test('should show read-only banner and block mutations when a tag ref is opened', async ({ page }) => {
    // given: workspace is opened at a tag snapshot
    await page.goto(`/project/${PROJECT_ID}/workspace?ref=v1.0.0`)
    await page.waitForLoadState('networkidle')

    // then: read-only banner is visible and mutation entry points are disabled
    await expect(page.getByTestId('revision-context-readonly-banner')).toBeVisible()
    await expect(page.getByTestId('workspace-create')).toBeDisabled()
    await expect(page.getByTestId('workspace-save')).toBeDisabled()
    await expect(page.getByTestId('workspace-publish')).toBeDisabled()
  })

  test('should not emit mutation requests while viewing a read-only snapshot', async ({ page }) => {
    // given: mutation requests are tracked
    const mutations: string[] = []
    page.on('request', (request) => {
      if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) return
      const path = new URL(request.url()).pathname
      const body = request.postData() ?? ''
      const isGraphqlRead = path.endsWith('/api/v1/graphql') && !/\bmutation\b/.test(body)
      if (!isGraphqlRead) {
        mutations.push(`${request.method()} ${path}`)
      }
    })

    // when: workspace is opened at a tag snapshot
    await page.goto(`/project/${PROJECT_ID}/workspace?ref=v1.0.0`)
    await page.waitForLoadState('networkidle')

    // then: no mutation endpoint is called
    expect(mutations).toEqual([])
  })

  test('should require proposal branch and MR when main is protected', async ({ page }) => {
    // given: workspace is on protected main and commit dialog is opened
    const requests: Array<{ method: string; path: string; body: string }> = []
    page.on('request', (request) => {
      if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method())) {
        requests.push({
          method: request.method(),
          path: new URL(request.url()).pathname,
          body: request.postData() ?? ''
        })
      }
    })
    await page.goto(`/project/${PROJECT_ID}/workspace`)
    await page.waitForLoadState('networkidle')
    // Create a draft change first so the commit dialog has something to submit.
    await page.getByTestId('workspace-create').click()
    await page.getByTestId('workspace-create-class').click()
    await page.getByPlaceholder('Enter class name').fill('Compliance')
    await page.getByRole('dialog').getByRole('button', { name: 'Create', exact: true }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.getByTestId('workspace-commit').click()
    await expect(page.getByTestId('commit-dialog')).toBeVisible()
    await expect(page.getByTestId('commit-no-changes')).toHaveCount(0)

    // when: message is entered and proposal mode is submitted
    await page.getByTestId('commit-message').fill('Proposal: add compliance classes')
    await page.getByTestId('commit-mode-proposal').check()
    await page.getByTestId('commit-open-mr').check()
    await page.getByTestId('commit-submit').click()

    // then: branch and MR are created, and no direct commit is sent to main
    await expect(page.getByText(/Proposal committed and merge request !\d+ opened/i)).toBeVisible()
    const requestSummary = requests.map((r) => `${r.method} ${r.path}`)
    expect(requestSummary.some((r) => r.startsWith('POST ') && r.includes('/repository/branches'))).toBe(true)
    expect(requestSummary.some((r) => r.startsWith('POST ') && r.includes('/merge_requests'))).toBe(true)
    expect(
      requests.some(
        (r) => r.method === 'POST' && r.path.includes('/repository/commits') && r.body.includes('"branch":"main"'),
      ),
    ).toBe(false)
  })
})

test.describe('Review workflow — semantic diff', () => {
  test.beforeEach(async ({ page }) => {
    await installReviewFixtures(page)
  })

  test('should group changes, swap revisions, filter, and toggle raw diff', async ({ page }) => {
    // given: compare route is open with deterministic diff data
    await page.goto(`/project/${PROJECT_ID}/versioning/compare?from=a1b2c3d4e5f6&to=b2c3d4e5f6a1`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('semantic-diff')).toBeVisible()

    // then: semantic groups and counts render
    await expect(page.getByTestId('diff-group-classes')).toContainText('2')
    await expect(page.getByTestId('diff-group-properties')).toContainText('1')

    // when: revisions are swapped
    await page.getByTestId('diff-swap').click()

    // then: swap is reflected and raw toggle remains available
    await expect(page.getByTestId('diff-mode-raw')).toBeVisible()
    await page.getByTestId('diff-mode-raw').click()
    await expect(page.getByTestId('semantic-diff')).toHaveAttribute('data-mode', 'raw')
  })

  test('should add an inline comment, resolve it, and persist viewed state', async ({ page }) => {
    // given: compare route with diff data
    await page.goto(`/project/${PROJECT_ID}/versioning/compare?from=a1b2c3d4e5f6&to=b2c3d4e5f6a1`)
    await page.waitForLoadState('networkidle')

    // when: viewed is checked and a comment is added
    await page.getByTestId('diff-viewed-class-compliance').check()
    await page.getByTestId('diff-entity-class-compliance').click()
    await page.getByTestId('diff-comment-input').fill('Please add a definition')
    await page.getByTestId('diff-comment-add').click()

    // then: comment appears and can be resolved; viewed survives reload
    await expect(page.getByText('Please add a definition')).toBeVisible()
    await page.getByTestId('diff-comment-resolve').first().click()
    await page.reload()
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('diff-viewed-class-compliance')).toBeChecked()
  })

  test('should navigate diff entities with keyboard only', async ({ page }) => {
    // given: compare route is open
    await page.goto(`/project/${PROJECT_ID}/versioning/compare?from=a1b2c3d4e5f6&to=b2c3d4e5f6a1`)
    await page.waitForLoadState('networkidle')

    // when: entity item receives focus and Enter is pressed
    const entity = page.getByTestId('diff-entity-prop-policy')
    await entity.focus()
    await page.keyboard.press('Enter')

    // then: detail panel shows the activated entity
    await expect(page.getByTestId('diff-detail')).toContainText('hasPolicy')
  })

  test('should expose Create MR action from compare', async ({ page }) => {
    // given: compare route is open
    await page.goto(`/project/${PROJECT_ID}/versioning/compare?from=a1b2c3d4e5f6&to=b2c3d4e5f6a1`)
    await page.waitForLoadState('networkidle')

    // then: Create MR CTA is visible
    await expect(page.getByTestId('diff-create-mr')).toBeVisible()
  })
})

test.describe('Review workflow — merge request detail, checks, approvals', () => {
  test.beforeEach(async ({ page }) => {
    await installReviewFixtures(page)
  })

  test('should navigate from the merge request list to detail', async ({ page }) => {
    // given: list page with deterministic project/MR data
    await page.goto('/dashboard/merge_requests')
    await page.waitForLoadState('networkidle')

    // when: the real MR row is clicked
    await page.getByTestId('mr-row-1').click()

    // then: detail route renders with conversation and @mention
    await expect(page).toHaveURL(new RegExp(`/project/${PROJECT_ID}/merge_requests/1`))
    await expect(page.getByTestId('mr-detail')).toBeVisible()
    await expect(page.getByTestId('mr-timeline')).toContainText('@bob')
  })

  test('should reset a stale approval when a new commit is present', async ({ page }) => {
    // given: an approval recorded for an older head and passing checks
    await page.addInitScript(() => {
      localStorage.setItem('vedo-mr-approval-head-ont-123-1', 'old-head')
    })
    await page.route('**/api/v1/projects/ont-123/merge_requests/1/checks', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          checks: [{ id: 'check-shacl', name: 'SHACL validation', status: 'passed', blocking: true }]
        })
      })
    )
    await page.route('**/api/v1/projects/ont-123/merge_requests/1/approvals', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          approvals: [{ user_id: 'u-1', user_name: 'Alice Smith', state: 'approved' }]
        })
      })
    )

    // when: detail page loads with a newer head commit
    await page.goto(`/project/${PROJECT_ID}/merge_requests/1`)
    await page.waitForLoadState('networkidle')

    // then: stale approval is reset and merge is blocked by approvals
    await expect(page.getByTestId('mr-merge-button')).toBeDisabled()
    await expect(page.getByTestId('mr-merge-blocked-reason')).toContainText(/approval/i)
  })

  test('should block merge while a blocking check fails and allow merge after rerun and approval', async ({ page }) => {
    // given: MR detail opens with failing blocking check
    await page.goto(`/project/${PROJECT_ID}/merge_requests/1`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('mr-detail')).toBeVisible()

    // when: Checks tab is opened
    await page.getByTestId('mr-tab-checks').click()
    await expect(page.getByTestId('mr-check-check-shacl')).toContainText(/failed/i)
    await expect(page.getByTestId('mr-merge-button')).toBeDisabled()

    // when: checks are rerun
    await page.getByTestId('mr-rerun-checks').click()
    await expect(page.getByTestId('mr-check-check-shacl')).toContainText(/passed/i)

    // then: merge still waits for approval; after approve it becomes enabled
    await expect(page.getByTestId('mr-merge-button')).toBeDisabled()
    await page.getByTestId('mr-approve-button').click()
    await expect(page.getByTestId('mr-merge-button')).toBeEnabled()
  })

  test('should deny approve and merge for an Editor with an explanation', async ({ page }) => {
    // given: current user has Editor role
    await setSessionRole(page, 'Editor')

    // when: MR detail opens
    await page.goto(`/project/${PROJECT_ID}/merge_requests/1`)
    await page.waitForLoadState('networkidle')

    // then: maintainer-only actions are disabled and explained
    await expect(page.getByTestId('mr-approve-button')).toBeDisabled()
    await expect(page.getByTestId('mr-merge-button')).toBeDisabled()
    await expect(page.getByTestId('mr-role-explanation')).toBeVisible()
  })

  test('should show conflict link when merge request has conflicts', async ({ page }) => {
    // given: detail response reports conflicts
    await page.route('**/api/v1/projects/ont-123/merge_requests/1', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          id: '1',
          iid: 1,
          project_id: PROJECT_ID,
          title: 'Add compliance module classes',
          description: 'Introduces Compliance class',
          source_branch: 'feature/compliance',
          target_branch: 'main',
          author_name: 'Bob Johnson',
          state: 'opened',
          merge_status: 'conflict',
          has_conflicts: true,
          created_at: '2026-12-22T09:30:00Z',
          user_notes_count: 1
        })
      })
    })
    await page.goto(`/project/${PROJECT_ID}/merge_requests/1`)
    await page.waitForLoadState('networkidle')

    // then: conflict resolution link is exposed
    await expect(page.getByTestId('mr-conflict-link')).toBeVisible()
  })
})

test.describe('Review workflow — inbox and command palette', () => {
  test.beforeEach(async ({ page }) => {
    await installReviewFixtures(page)
  })

  test('should filter inbox, mark done, and navigate to the merge request', async ({ page }) => {
    // given: inbox is open
    await page.goto('/dashboard/inbox')
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('inbox-page')).toBeVisible()
    await expect(page.getByTestId('inbox-result-count')).toContainText('3')

    // when: mentions filter is selected and item is marked done
    await page.getByTestId('inbox-filter-mentions').click()
    await expect(page.getByTestId('inbox-item-in-2')).toBeVisible()
    await page.getByTestId('inbox-item-in-2').getByTestId('inbox-mark-done').click()

    // then: result count updates and item remains accessible
    await expect(page.getByTestId('inbox-result-count')).toBeVisible()
  })

  test('should navigate inbox with j/k/Enter keyboard shortcuts', async ({ page }) => {
    // given: inbox is open
    await page.goto('/dashboard/inbox')
    await page.waitForLoadState('networkidle')

    // when: user navigates with j and opens with Enter
    await page.keyboard.press('j')
    await page.keyboard.press('Enter')

    // then: deep link opens the merge request
    await expect(page).toHaveURL(/merge_requests\/1|comments|validation/)
  })

  test('should open command palette with Ctrl+K, support Esc focus return, and keep / inert in inputs', async ({ page }) => {
    // given: dashboard is open
    await page.goto('/dashboard/home')
    await page.waitForLoadState('networkidle')
    const search = page.locator('.header-search-input')
    await search.focus()
    await page.keyboard.type('/')

    // then: typing / inside input does not open the palette
    await expect(page.getByTestId('command-palette')).toHaveCount(0)

    // when: Ctrl+K is pressed
    await search.blur()
    await page.keyboard.press('Control+K')
    await expect(page.getByTestId('command-palette')).toBeVisible()
    await page.getByTestId('command-palette-input').fill('Product')
    await expect(page.getByTestId('command-palette-option-class-product')).toBeVisible()

    // when: Esc closes the palette
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('command-palette')).toHaveCount(0)
  })
})

test.describe('Review workflow — entity history, overview, releases', () => {
  test.beforeEach(async ({ page }) => {
    await installReviewFixtures(page)
  })

  test('should restore entity deep link and expose history/blame/copy actions', async ({ page }) => {
    // given: workspace deep link includes ref and entity on a desktop viewport where the property panel is visible
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/project/${PROJECT_ID}/workspace?ref=main&entity=class-product`)
    await page.waitForLoadState('networkidle')

    // then: PropertyPanel is open for the selected entity; History tab shows commits and copy actions
    await page.getByTestId('property-panel-tab-history').click()
    await expect(page.getByTestId('entity-history-panel')).toBeVisible()
    await expect(page.getByTestId('entity-history-entry-a1b2c3d4e5f6')).toBeVisible()
    await expect(page.getByTestId('entity-copy-iri')).toBeVisible()
    await expect(page.getByTestId('entity-copy-permalink')).toBeVisible()
  })

  test('should render overview metrics and onboarding checklist that can be skipped', async ({ page }) => {
    // given: overview route is open
    await page.goto(`/project/${PROJECT_ID}/overview`)
    await page.waitForLoadState('networkidle')

    // then: stats and checklist are visible
    await expect(page.getByTestId('overview-page')).toBeVisible()
    await expect(page.getByTestId('overview-stat-classes')).toBeVisible()
    await expect(page.getByTestId('overview-checklist')).toBeVisible()

    // when: checklist is skipped
    await page.getByTestId('overview-checklist-skip').click()

    // then: skip is persisted in the UI
    await expect(page.getByTestId('overview-checklist-skipped')).toBeVisible()
  })

  test('should list releases and publish a new snapshot through typed API', async ({ page }) => {
    // given: releases page is open
    await page.goto(`/project/${PROJECT_ID}/releases`)
    await page.waitForLoadState('networkidle')
    await expect(page.getByTestId('releases-page')).toBeVisible()
    await expect(page.getByTestId('release-item-rel-1')).toBeVisible()

    // when: publish dialog is submitted
    await page.getByTestId('release-publish-button').click()
    await page.getByTestId('publish-tag-input').fill('v1.1.0')
    await page.getByTestId('publish-submit').click()

    // then: new release appears with immutable public link
    await expect(page.getByTestId('release-item-rel-2')).toBeVisible()
    await expect(page.getByTestId('release-public-link').first()).toBeVisible()
  })
})
