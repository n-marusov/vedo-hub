// Validates: REQ-NFR-ui.usability.accessibility
// Validates: ADR-DES.UI.navigation-state-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import WorkspaceSidebar, { type SidebarNavItem } from '@/components/layout/WorkspaceSidebar.vue'
import { History, Home } from '@lucide/vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeState } = vi.hoisted(() => ({
  routeState: { path: '/project/p1/versioning/commits' }
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

const items: SidebarNavItem[] = [
  { key: 'home', label: 'Home', icon: Home, to: '/dashboard/home', matches: ['/dashboard/home'] },
  {
    key: 'global-mr',
    label: 'All requests',
    icon: History,
    to: '/dashboard/merge_requests',
    matches: ['/dashboard/merge_requests'],
    badge: '2'
  },
  {
    key: 'project-versioning',
    label: 'Versioning',
    icon: History,
    to: '/project/p1/versioning/commits',
    matches: ['/project/p1/versioning'],
    section: 'Project'
  },
  {
    key: 'project-mr',
    label: 'Merge requests',
    icon: History,
    to: '/project/p1/merge_requests',
    matches: ['/project/p1/merge_requests'],
    section: 'Project'
  }
]

describe('WorkspaceSidebar navigation', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('should render a project section heading and scroll the active item into view', async () => {
    // given: scrollIntoView is available in the browser
    const scrollIntoView = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      value: scrollIntoView,
      configurable: true
    })

    // when: the sidebar mounts on a deep project route
    routeState.path = '/project/p1/versioning/commits'
    const wrapper = mountWithProviders(WorkspaceSidebar, {
      props: { items, collapsed: false }
    })
    await nextTick()
    await nextTick()

    // then: the project section is separated and the active item is scrolled in
    expect(wrapper.find('.sidebar-section').text()).toBe('Project')
    expect(wrapper.findAll('.sidebar-divider').length).toBeGreaterThanOrEqual(1)
    const active = wrapper.get('.sidebar-item--active')
    expect(active.text()).toContain('Versioning')
    expect(scrollIntoView).toHaveBeenCalled()
    wrapper.unmount()
  })
})
