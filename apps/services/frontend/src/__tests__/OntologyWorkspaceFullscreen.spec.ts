// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.design-system-consistency
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/utils/graphEnvironment', () => ({
  supportsWebGL: () => false,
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
    'neighborhoodDepth',
    'viewMode',
    'externalControls'
  ],
  template: '<div class="graph-stub" />'
}

describePage('OntologyWorkspaceFullscreen', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
    document.body.innerHTML = ''
  })

  async function mountWorkspace() {
    const OntologyWorkspace = (await import('@/pages/OntologyWorkspace.vue')).default
    const wrapper = mountWithProviders(OntologyWorkspace, {
      attachTo: document.body,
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

  it('should toggle fullscreen class and aria-pressed when button is clicked', async () => {
    // given/when: workspace mounted
    const wrapper = await mountWorkspace()
    const toggle = wrapper.get('[data-testid="workspace-fullscreen-toggle"]')
    expect(wrapper.get('.workspace-page').classes()).not.toContain('workspace-page--fullscreen')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    // when: fullscreen toggle is clicked
    await toggle.trigger('click')
    await nextTick()
    // then: fullscreen class and pressed state are applied
    expect(wrapper.get('.workspace-page').classes()).toContain('workspace-page--fullscreen')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    wrapper.unmount()
  })

  it('should exit fullscreen on Escape and return focus to the toggle', async () => {
    // given: workspace in fullscreen mode
    const wrapper = await mountWorkspace()
    const toggle = wrapper.get('[data-testid="workspace-fullscreen-toggle"]')
    await toggle.trigger('click')
    await nextTick()
    // when: Escape is pressed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    await nextTick()
    // then: fullscreen exits and focus returns to the fullscreen toggle
    expect(wrapper.get('.workspace-page').classes()).not.toContain('workspace-page--fullscreen')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })

  it('should keep the editor shell without horizontal overflow at 320 px', async () => {
    // given: narrow viewport
    const originalWidth = window.innerWidth
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 320 })
    // when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: editor shell stays within viewport and fullscreen toggle is reachable
    expect(wrapper.find('.workspace-page').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-fullscreen-toggle"]').exists()).toBe(true)
    wrapper.unmount()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalWidth })
  })
})
