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
  props: ['nodes', 'edges', 'selectedNodeId', 'graphKind', 'scope', 'viewMode', 'externalControls'],
  template: '<div class="graph-stub" />'
}

describePage('OntologyWorkspaceAiPanel', () => {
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
          AiSuggestionPanel: true,
          DocumentUploader: true,
          BatchUploader: true
        }
      }
    })
    await waitForQuery()
    await nextTick()
    return wrapper
  }

  it('should render the AI panel with id and place mode toggle above the uploader', async () => {
    // given: workspace mounted
    const wrapper = await mountWorkspace()
    // when: AI import is opened
    await wrapper.get('[data-testid="workspace-ai-import"]').trigger('click')
    await nextTick()
    // then: panel has stable id and mode toggle precedes uploader section
    expect(wrapper.find('#workspace-ai-panel').exists()).toBe(true)
    const panel = wrapper.get('#workspace-ai-panel')
    const elements = Array.from(
      panel.element.querySelectorAll('.ai-panel__mode-toggle, .ai-panel__section')
    )
    expect(elements.length).toBeGreaterThanOrEqual(2)
    expect(elements[0]?.classList.contains('ai-panel__mode-toggle')).toBe(true)
    expect(panel.find('[aria-label]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should close the AI panel from its close button and return focus to the toolbar trigger', async () => {
    // given: AI panel open
    const wrapper = await mountWorkspace()
    const trigger = wrapper.get('[data-testid="workspace-ai-import"]')
    await trigger.trigger('click')
    await nextTick()
    // when: close button is clicked
    await wrapper.get('[data-testid="workspace-ai-close"]').trigger('click')
    await nextTick()
    await nextTick()
    // then: panel is closed and focus returns to the AI trigger
    expect(wrapper.find('#workspace-ai-panel').exists()).toBe(false)
    expect(document.activeElement).toBe(trigger.element)
    wrapper.unmount()
  })
})
