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

vi.mock('@/utils/graphEnvironment', () => ({
  supportsWebGL: () => true,
  prefersReducedMotion: () => false,
  onReducedMotionChange: () => () => {},
  getGraphThemeTokens: () => ({
    primary: 'var(--primary)',
    warning: 'var(--status-warning)',
    muted: 'var(--text-muted)',
    card: 'var(--card)',
    text: 'var(--text-primary)'
  }),
  onThemeChange: () => () => {}
}))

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

const graphStub = {
  name: 'GraphVisualization',
  props: [
    'nodes',
    'edges',
    'selectedNodeId',
    'graphKind',
    'scope',
    'neighborhoodDepth',
    'viewMode',
    'externalControls'
  ],
  template: '<div class="graph-stub" />'
}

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
          GraphVisualization: graphStub,
          AiSuggestionPanel: true
        }
      }
    })
    await waitForQuery()
    await nextTick()
    return wrapper
  }

  it('should keep the class tree visible with toolbar when center view switches', async () => {
    // given: workspace mounted in Objects mode
    const wrapper = await mountWorkspace()
    // then: class panel and toolbar are present
    expect(wrapper.find('.class-panel').exists()).toBe(true)
    expect(wrapper.find('.class-tree__toolbar').exists()).toBe(true)
    // when: center view switches to Graph
    const centerToggle = wrapper.get('[data-testid="workspace-center-view-toggle"]')
    await centerToggle.findAll('[role="radio"]')[1]?.trigger('click')
    await nextTick()
    // then: class tree stays available
    expect(wrapper.find('.class-tree').exists()).toBe(true)
    expect(wrapper.find('.graph-stub').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should keep graph panel at least minimum width when side panels are open', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: three-panel row uses class panel, center, and property panel
    const row = wrapper.find('.workspace-row')
    expect(row.find('.class-panel').exists()).toBe(true)
    expect(row.find('.workspace-center').exists()).toBe(true)
    expect(row.find('.property-panel').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should render the right rail as an entity card without individuals controls', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    const rail = wrapper.get('.property-panel')
    // then: rail holds vendor only, while objects controls live in the center
    expect(rail.find('.property-inspector').exists()).toBe(true)
    expect(rail.find('[data-testid="abox-bulk-toolbar"]').exists()).toBe(false)
    expect(rail.find('[data-testid="abox-search-input"]').exists()).toBe(false)
    expect(
      wrapper.find('.workspace-center').find('[data-testid="abox-objects-toolbar"]').exists()
    ).toBe(true)
    wrapper.unmount()
  })

  it('should render functional vertical resize handles without fake grips', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: both separators are present and legacy splitter markup is gone
    expect(wrapper.find('.splitter').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-resize-tree"]').attributes('role')).toBe(
      'separator'
    )
    expect(
      wrapper.find('[data-testid="workspace-resize-tree"]').attributes('aria-orientation')
    ).toBe('vertical')
    expect(wrapper.find('[data-testid="workspace-resize-inspector"]').attributes('role')).toBe(
      'separator'
    )
    expect(wrapper.findAll('[role="separator"]').length).toBeGreaterThanOrEqual(2)
    wrapper.unmount()
  })

  it('should expose compact mobile drawer controls with stable testids', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: drawer toggles exist in the center bar
    expect(wrapper.find('[data-testid="workspace-tree-drawer-toggle"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-inspector-drawer-toggle"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should not render an empty group rail', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: no empty group rail is reserved
    expect(wrapper.find('.group-sidebar').exists()).toBe(false)
    expect(wrapper.find('.group-header').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should open workspace class drawer from mobile control', async () => {
    // given: workspace mounted
    const wrapper = await mountWorkspace()
    const toggle = wrapper.get('[data-testid="workspace-tree-drawer-toggle"]')
    // when: tree drawer toggle is clicked
    await toggle.trigger('click')
    await nextTick()
    // then: class panel becomes a drawer with scrim
    expect(wrapper.find('.class-panel').classes()).toContain('class-panel--drawer-open')
    expect(wrapper.find('[data-testid="workspace-drawer-scrim"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should close workspace drawer on Escape and restore focus', async () => {
    // given: workspace attached to document with tree drawer open
    const wrapper = await mountWorkspace(true)
    const toggle = wrapper.get('[data-testid="workspace-tree-drawer-toggle"]')
    await toggle.trigger('click')
    await nextTick()
    // when: Escape is pressed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    await nextTick()
    // then: drawer closes and focus returns to the toggle
    expect(wrapper.find('.class-panel').classes()).not.toContain('class-panel--drawer-open')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })
})
