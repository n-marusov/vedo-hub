// Regression tests for KI-018: AppShell must wait for the router to resolve
// the current route before fetching shell counters, so standalone routes
// (/login, /public/:id, /auth/callback) never trigger dashboard/inbox/counter
// API calls.
import { waitForQuery } from '@/__tests__/setup/mock-providers'
import AppShell from '@/layouts/AppShell.vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

const apis = vi.hoisted(() => ({
  getDashboard: vi.fn(),
  getInboxCounters: vi.fn(),
  listMergeRequests: vi.fn(),
  listGroups: vi.fn(),
  listProjects: vi.fn(),
  getCommentCount: vi.fn(),
  getCommitCount: vi.fn(),
  getDeploymentCount: vi.fn()
}))

vi.mock('@/api/dashboard', () => ({ getDashboard: apis.getDashboard }))
vi.mock('@/api/inbox', () => ({ getInboxCounters: apis.getInboxCounters }))
vi.mock('@/api/merge-requests', () => ({ listMergeRequests: apis.listMergeRequests }))
vi.mock('@/api/org', () => ({
  listGroups: apis.listGroups,
  listProjects: apis.listProjects
}))
vi.mock('@/api/comments', () => ({ getCommentCount: apis.getCommentCount }))
vi.mock('@/api/versioning', () => ({ getCommitCount: apis.getCommitCount }))
vi.mock('@/api/deployments', () => ({ getDeploymentCount: apis.getDeploymentCount }))

const STANDALONE_ROUTES = [
  { pattern: '/login', name: 'login', target: '/login' },
  { pattern: '/public/:id', name: 'public-ontology', target: '/public/pub-1' },
  { pattern: '/auth/callback', name: 'auth-callback', target: '/auth/callback' }
]

async function mountAppShellAt(pattern: string, name: string, target: string) {
  // Keep navigation pending across mount: the regression is that AppShell
  // treats an unresolved route as a shell route and fires API calls before
  // the router finishes resolving the standalone route.
  let resolveGate: () => void = () => {}
  const gate = new Promise<void>((resolve) => {
    resolveGate = resolve
  })
  const history = createMemoryHistory()
  history.replace(target)
  const router = createRouter({
    history,
    routes: [
      {
        path: pattern,
        name,
        component: { template: '<div />' },
        beforeEnter: () => gate
      }
    ]
  })

  const wrapper = mount(AppShell, {
    global: {
      plugins: [router],
      stubs: {
        AppTopbar: true,
        WorkspaceSidebar: true,
        MobileNavDrawer: true,
        CommandPalette: true,
        RouteProgress: true,
        SkipLink: true,
        Toast: true,
        RouteErrorBoundary: { template: '<div><slot /></div>' },
        'router-view': true
      }
    }
  })

  resolveGate()
  await router.isReady()
  await flushPromises()
  await waitForQuery()
  await nextTick()
  return wrapper
}

describe('AppShell standalone routes (KI-018)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    apis.getInboxCounters.mockResolvedValue({ unread: 2, reviewRequested: 1 })
    apis.listMergeRequests.mockResolvedValue([])
    apis.listGroups.mockResolvedValue([])
    apis.listProjects.mockResolvedValue({ items: [], total: 0 })
    apis.getCommentCount.mockResolvedValue(0)
    apis.getCommitCount.mockResolvedValue(0)
    apis.getDeploymentCount.mockResolvedValue(0)
    apis.getDashboard.mockResolvedValue({ widgets: [], attentionItems: [] })
  })

  for (const route of STANDALONE_ROUTES) {
    it(`should not request shell counters on the ${route.name} route`, async () => {
      // given/when: the shell is mounted while the standalone route resolves
      await mountAppShellAt(route.pattern, route.name, route.target)

      // then: none of the shell counter/dashboard endpoints are called
      for (const [apiName, api] of Object.entries(apis)) {
        expect(api, `${apiName} must not be called on a standalone route`).not.toHaveBeenCalled()
      }
    })
  }

  it('should still request shell counters on a shell route', async () => {
    // given/when: the shell is mounted on a regular application route
    await mountAppShellAt('/dashboard/home', 'dashboard-home', '/dashboard/home')

    // then: the shell bootstrap requests its counters
    expect(apis.getInboxCounters).toHaveBeenCalledTimes(1)
    expect(apis.listMergeRequests).toHaveBeenCalledTimes(1)
  })
})
