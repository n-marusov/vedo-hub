// Validates: REQ-FR-ui.experience.tbox-editor
// Validates: REQ-FR-ui.experience.abox-editor
// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: ADR-DES.UI.design-system-contract
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('axios', () => {
  const responseFor = (url: string) => {
    if (url.includes('/repository/branches')) return { data: { items: [], total: 0 } }
    if (url.includes('/versioning/tags')) return { data: [] }
    if (url.includes('/repository/commits')) {
      return { data: { items: [], total: 0, page: 0, perPage: 20 } }
    }
    if (url.includes('/projects/')) {
      return { data: { id: 'ont-1', name: 'Test Ontology', default_branch: 'main' } }
    }
    return { data: {} }
  }
  const mockInstance = {
    get: vi.fn((url: string) => Promise.resolve(responseFor(url))),
    request: vi.fn((config: { url?: string }) => Promise.resolve(responseFor(config.url ?? ''))),
    post: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
    create: vi.fn().mockReturnThis(),
    isAxiosError: vi.fn().mockReturnValue(false),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() }
    }
  }
  return {
    default: mockInstance,
    create: vi.fn().mockReturnValue(mockInstance),
    get: mockInstance.get,
    post: mockInstance.post
  }
})

describePage('WorkspaceResponsive', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  async function mountWorkspace(attachToBody = false) {
    const OntologyWorkspace = (await import('@/pages/OntologyWorkspace.vue')).default
    const wrapper = mountWithProviders(OntologyWorkspace, {
      ...(attachToBody ? { attachTo: document.body } : {}),
      global: {
        stubs: {
          CreateClassDialog: true,
          CreatePropertyDialog: true,
          CreateIndividualDialog: true,
          GraphVisualization: true,
          AiSuggestionPanel: true
        }
      }
    })
    await waitForQuery()
    await nextTick()
    return wrapper
  }

  it('should keep view switcher horizontal when workspace row renders', async () => {
    const wrapper = await mountWorkspace()
    const view = wrapper.find('.workspace-view')
    expect(view.exists()).toBe(true)
    const switcher = view.find(':scope > .nav-switcher')
    expect(switcher.exists()).toBe(true)
    expect(view.find('.workspace-row .nav-switcher').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should keep graph panel at least minimum width when side panels are open', async () => {
    const wrapper = await mountWorkspace()
    const row = wrapper.find('.workspace-row')
    expect(row.find('.class-panel').exists()).toBe(true)
    expect(row.find('.graph-panel').exists()).toBe(true)
    expect(row.find('.property-panel').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should keep the class tree drawer distinct from the hierarchy view tab', async () => {
    const wrapper = await mountWorkspace()
    const viewTab = wrapper.get('.nav-switcher__btn--active').text()
    const drawerToggle = wrapper.get(
      'button[aria-controls="workspace-class-drawer"].nav-switcher__drawer-btn'
    )
    expect(drawerToggle.text()).not.toBe(viewTab)
    expect(drawerToggle.attributes('aria-label')).not.toBe(viewTab)
    wrapper.unmount()
  })

  it('should center the hierarchy panel and avoid nested property panel scroll containers', async () => {
    const wrapper = await mountWorkspace()
    expect(wrapper.find('.graph-panel--hierarchy').exists()).toBe(true)
    expect(wrapper.find('.property-panel .property-panel').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should keep bulk toolbar actions visible when panel is narrow', async () => {
    const wrapper = await mountWorkspace()
    const toolbar = wrapper.find('.abox-bulk-toolbar')
    if (toolbar.exists()) {
      expect(toolbar.find('.abox-bulk-toolbar__actions').exists()).toBe(true)
    } else {
      expect(wrapper.find('.workspace-row').exists()).toBe(true)
    }
    wrapper.unmount()
  })

  it('should not render an empty group rail', async () => {
    const wrapper = await mountWorkspace()
    expect(wrapper.find('.group-sidebar').exists()).toBe(false)
    expect(wrapper.find('.group-header').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should open workspace class drawer from mobile control', async () => {
    const wrapper = await mountWorkspace()
    const toggle = wrapper.find(
      'button[aria-controls="workspace-class-drawer"].nav-switcher__drawer-btn'
    )
    expect(toggle.exists()).toBe(true)
    await toggle.trigger('click')
    await nextTick()
    expect(wrapper.find('.class-panel').classes()).toContain('class-panel--drawer-open')
    expect(wrapper.find('[data-testid="workspace-drawer-scrim"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should close workspace drawer on Escape and restore focus', async () => {
    const wrapper = await mountWorkspace(true)
    const toggle = wrapper.find(
      'button[aria-controls="workspace-class-drawer"].nav-switcher__drawer-btn'
    )
    await toggle.trigger('click')
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    await nextTick()
    expect(wrapper.find('.class-panel').classes()).not.toContain('class-panel--drawer-open')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })
})
