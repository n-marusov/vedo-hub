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
    // given: the active item sits below the visible sidebar viewport
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('sidebar-item--active')) {
          return { top: 120, bottom: 150 } as DOMRect
        }
        if (this.classList.contains('shell-sidebar')) {
          return { top: 0, bottom: 100 } as DOMRect
        }
        return { top: 0, bottom: 0 } as DOMRect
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
    expect((wrapper.get('.shell-sidebar').element as HTMLElement).scrollTop).toBe(50)
    rectSpy.mockRestore()
    wrapper.unmount()
  })

  it('should use the project section as the sidebar heading without repeating it', async () => {
    // given: only project-scoped navigation items are supplied
    routeState.path = '/project/p1/versioning/commits'
    const projectItems = items.filter((item) => item.section === 'Project')
    const wrapper = mountWithProviders(WorkspaceSidebar, {
      props: { items: projectItems, collapsed: false }
    })
    await nextTick()

    // then: the project section is the heading and no duplicate section label is rendered
    expect(wrapper.get('.sidebar-header-text').text()).toBe('Project')
    expect(wrapper.find('.sidebar-section').exists()).toBe(false)
    expect(wrapper.findAll('.sidebar-nav .sidebar-item')).toHaveLength(projectItems.length)

    wrapper.unmount()
  })
})
