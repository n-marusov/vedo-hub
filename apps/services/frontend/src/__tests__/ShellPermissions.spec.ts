// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: ADR-DES.UI.navigation-state-strategy
// Validates: REQ-NFR-security.functional-suitability.organization-access-model
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import ProjectsPage from '@/pages/ProjectsPage.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, pushMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'dashboard-home',
    path: '/dashboard/home',
    params: {} as Record<string, string>,
    query: {} as Record<string, string>
  },
  pushMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({
      push: pushMock,
      replace: vi.fn(),
      resolve: (to: string) => ({ name: 'resolved', path: to }),
      isReady: vi.fn().mockResolvedValue(undefined)
    })
  }
})

vi.mock('@/api/dashboard', () => ({
  getDashboard: vi.fn().mockRejectedValue(new Error('Dashboard unavailable'))
}))
vi.mock('@/api/inbox', () => ({
  getInboxCounters: vi.fn().mockResolvedValue({ unread: 0, reviewRequested: 0 })
}))
vi.mock('@/api/comments', () => ({
  getCommentCount: vi.fn().mockResolvedValue(0)
}))
vi.mock('@/api/versioning', () => ({
  getCommitCount: vi.fn().mockResolvedValue(0)
}))
vi.mock('@/api/deployments', () => ({
  getDeploymentCount: vi.fn().mockResolvedValue(0)
}))
vi.mock('@/api/org', () => ({
  listGroups: vi.fn().mockResolvedValue([]),
  listProjects: vi.fn().mockResolvedValue({ items: [], total: 0 })
}))
vi.mock('@/api/merge-requests', () => ({
  listMergeRequests: vi.fn().mockResolvedValue([])
}))
vi.mock('@/api/social', () => ({
  getStarState: vi.fn().mockResolvedValue({ starred: false, count: 0 }),
  starProject: vi.fn(),
  unstarProject: vi.fn()
}))

function seedSession(roles: string[]): void {
  sessionStorage.setItem(
    'vedo_session',
    JSON.stringify({
      accessToken: 'test-token',
      refreshToken: 'refresh-token',
      userId: 'user-1',
      tenantId: 'org-001',
      roles,
      expiresAt: Date.now() + 3600_000
    })
  )
  localStorage.setItem('vedo-jwt-token', 'test-token')
}

describe('Shell navigation and permissions', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    routeStateRaw.name = 'dashboard-home'
    routeStateRaw.path = '/dashboard/home'
    routeStateRaw.params = {}
    routeStateRaw.query = {}
    pushMock.mockReset()
  })

  afterEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('should show active project section in sidebar when route is under /project/:id', async () => {
    routeStateRaw.name = 'ontology-workspace'
    routeStateRaw.path = '/project/p1/workspace'
    routeStateRaw.params = { id: 'p1' }
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App)
    await nextTick()
    await waitForQuery()

    const active = wrapper.findAll('.sidebar-item--active')
    expect(active.length).toBeGreaterThan(0)
    const activeTexts = active.map((item) => item.text())
    expect(activeTexts.some((text) => text.includes('Workspace'))).toBe(true)
    wrapper.unmount()
  })

  it('should expose project sub-navigation links with accessible names', async () => {
    routeStateRaw.name = 'ontology-workspace'
    routeStateRaw.path = '/project/p1/workspace'
    routeStateRaw.params = { id: 'p1' }
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App)
    await nextTick()

    const sidebarText = wrapper.find('.shell-sidebar').text()
    for (const label of [
      'Overview',
      'Workspace',
      'Releases',
      'Query',
      'Members',
      'Validation',
      'Issues',
      'Agent',
      'Versioning'
    ]) {
      expect(sidebarText).toContain(label)
    }
    wrapper.unmount()
  })

  it('should render zero-count sidebar badges and omit zero topbar badges', async () => {
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App)
    await nextTick()
    await waitForQuery()

    const sidebarBadges = wrapper.findAll('.sidebar-badge')
    expect(sidebarBadges.length).toBe(7)
    expect(sidebarBadges.every((badge) => badge.text() === '0')).toBe(true)
    expect(wrapper.findAll('.header-pill-badge').length).toBe(0)
    wrapper.unmount()
  })

  it('should hide create actions when session role is viewer', async () => {
    seedSession(['Viewer'])
    routeStateRaw.name = 'projects'
    routeStateRaw.path = '/dashboard/projects'
    const App = (await import('@/App.vue')).default
    const appWrapper = mountWithProviders(App)
    await nextTick()
    const trigger = appWrapper.get('[data-testid="header-create-trigger"]')
    expect(trigger.attributes('disabled')).toBeDefined()
    expect(trigger.attributes('aria-disabled')).toBe('true')
    appWrapper.unmount()

    const wrapper = mountWithProviders(ProjectsPage)
    await flushPromises()
    const buttons = wrapper.findAll('button')
    const newProject = buttons.find((button) => button.text().includes('New project'))
    expect(newProject).toBeTruthy()
    expect(newProject?.attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
