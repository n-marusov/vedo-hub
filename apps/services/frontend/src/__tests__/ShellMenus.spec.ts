import { createMockRouter, mountWithProviders } from '@/__tests__/setup/mock-providers'
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-NFR-ui.usability.error-feedback
import AppTopbar from '@/components/layout/AppTopbar.vue'
import ProjectRow from '@/components/projects/ProjectRow.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const push = vi.fn()

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({ push })
  }
})

const topbarProps = {
  searchQuery: '',
  themeLabel: 'Switch theme',
  themeIcon: { template: '<span />' },
  displayName: 'Alice Smith',
  displayInitials: 'AS',
  navCounts: { mr: '0', comments: '0' },
  drawerOpen: false
}

describe('AppTopbar menus', () => {
  it('should expose New project and New group actions when create menu opens', async () => {
    // given: the topbar is mounted
    const wrapper = mountWithProviders(AppTopbar, { props: topbarProps })

    // when: the create trigger is activated
    await wrapper.get('[data-testid="header-create-trigger"]').trigger('click')
    await nextTick()

    // then: both create targets are exposed as menuitems
    const items = wrapper.findAll('[role="menuitem"]').map((item) => item.text())
    expect(items).toContain('New project')
    expect(items).toContain('New group')
    wrapper.unmount()
  })

  it('should emit create target when a create menu item is selected', async () => {
    // given: an open create menu
    const wrapper = mountWithProviders(AppTopbar, { props: topbarProps })
    await wrapper.get('[data-testid="header-create-trigger"]').trigger('click')
    await nextTick()

    // when: New group is selected
    const groupItem = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().includes('New group'))
    await groupItem?.trigger('click')

    // then: the shell receives the target
    expect(wrapper.emitted('create')?.[0]).toEqual(['new-group'])
    wrapper.unmount()
  })

  it('should show session identity and sign-out in the user menu', async () => {
    // given: the topbar renders an authenticated user
    sessionStorage.clear()
    localStorage.clear()
    const wrapper = mountWithProviders(AppTopbar, { props: topbarProps })

    // when: the user menu opens
    await wrapper.get('[data-testid="header-user-trigger"]').trigger('click')
    await nextTick()

    // then: identity info is shown disabled and sign-out is actionable
    const items = wrapper.findAll('[role="menuitem"]')
    expect(items[0].text()).toContain('Alice Smith')
    expect(items[0].attributes('disabled')).toBeDefined()
    expect(items.some((item) => item.text().includes('Sign out'))).toBe(true)
    wrapper.unmount()
  })
})

describe('ProjectRow actions menu', () => {
  const project = {
    id: 'p-1',
    slug: 'demo-project',
    name: 'Demo',
    visibility: 'public' as const,
    description: 'Demo project',
    tags: [],
    stars: 0,
    forks: 0,
    mergeRequests: 0,
    created: '',
    verified: false,
    logoLetter: 'D'
  }

  it('should emit the chosen action and return focus to the trigger on Escape', async () => {
    // given: a project row with an actions menu
    const wrapper = mount(ProjectRow, {
      props: { project },
      global: { plugins: [createMockRouter()] },
      attachTo: document.body
    })

    // when: the menu opens and an action is selected
    await wrapper.get('[data-testid="project-row-actions"]').trigger('click')
    await nextTick()
    await nextTick()
    const overview = wrapper
      .findAll('[role="menuitem"]')
      .find((item) => item.text().includes('Open overview'))
    await overview?.trigger('click')
    await nextTick()

    // then: the action is emitted with the item id
    expect(wrapper.emitted('action')?.[0]).toEqual(['open-overview'])

    // when: the menu reopens and Escape is pressed
    await wrapper.get('[data-testid="project-row-actions"]').trigger('click')
    await nextTick()
    await nextTick()
    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'Escape' })
    await nextTick()
    await nextTick()

    // then: the menu closes and focus returns to the trigger
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(document.activeElement).toBe(wrapper.get('[data-testid="project-row-actions"]').element)
    wrapper.unmount()
  })
})
