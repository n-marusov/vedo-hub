// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-FR-ui.experience.graph-navigation
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  setMockOperationResult,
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

const aiStub = {
  name: 'AiSuggestionPanel',
  template: '<div class="ai-suggestions" />'
}

describePage('OntologyWorkspaceInspector', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  async function mountWorkspace() {
    setMockOperationResult('ListIndividuals', {
      individuals: {
        items: [
          {
            id: 'ind-1',
            __typename: 'Individual',
            label: 'Alice',
            comment: null,
            classId: 'cls-2',
            classLabel: 'Person',
            literalValues: [],
            referenceValues: []
          }
        ],
        total: 1,
        page: 0,
        perPage: 50
      }
    })
    const OntologyWorkspace = (await import('@/pages/OntologyWorkspace.vue')).default
    const wrapper = mountWithProviders(OntologyWorkspace, {
      global: {
        stubs: {
          CreateClassDialog: true,
          CreatePropertyDialog: true,
          CreateIndividualDialog: true,
          GraphVisualization: graphStub,
          AiSuggestionPanel: aiStub
        }
      }
    })
    await waitForQuery()
    await nextTick()
    for (
      let attempt = 0;
      attempt < 10 && !wrapper.find('.class-tree__label').exists();
      attempt += 1
    ) {
      await waitForQuery()
      await nextTick()
    }
    return wrapper
  }

  it('should render only the entity card and AI section in the right rail', async () => {
    // given/when: workspace mounts with no entity selected
    const wrapper = await mountWorkspace()
    const rail = wrapper.get('.property-panel')
    // then: rail is an entity card without individuals list or bulk controls
    expect(rail.find('.property-inspector').exists()).toBe(true)
    expect(rail.text()).toContain('Select an entity')
    expect(rail.find('[data-testid="abox-search-input"]').exists()).toBe(false)
    expect(rail.find('[data-testid="abox-bulk-toolbar"]').exists()).toBe(false)
    expect(rail.find('.indiv-row').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should keep the AI suggestions section open by default when a class is selected', async () => {
    // given: workspace mounted
    const wrapper = await mountWorkspace()
    // when: the root is expanded and Person class is selected in the tree
    await wrapper.get('.class-tree__toggle').trigger('click')
    await nextTick()
    const personLabel = wrapper
      .findAll('.class-tree__label')
      .find((item) => item.text() === 'Person')
    await personLabel?.trigger('click')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // then: AI section is present, open, and suggestions remain visible
    expect(wrapper.find('.workspace-ai-suggestions').exists()).toBe(true)
    const section = wrapper.get('.workspace-ai-suggestions')
    expect(section.attributes('open')).toBeDefined()
    expect(wrapper.find('.ai-suggestions').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should restore the previous class context when inspector Back is clicked', async () => {
    // given: Person class selected
    const wrapper = await mountWorkspace()
    await wrapper.get('.class-tree__toggle').trigger('click')
    await nextTick()
    const personLabel = wrapper
      .findAll('.class-tree__label')
      .find((item) => item.text() === 'Person')
    await personLabel?.trigger('click')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // when: an individual is opened in the inspector
    const openButton = wrapper.find('[data-testid="abox-row-open"]')
    expect(openButton.exists()).toBe(true)
    await openButton.trigger('click')
    await nextTick()
    await nextTick()
    // then: Back appears and restores the class selection
    const back = wrapper.find('[data-testid="workspace-inspector-back"]')
    expect(back.exists()).toBe(true)
    await back.trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="workspace-inspector-back"]').exists()).toBe(false)
    const selectedRow = wrapper.find('[role="treeitem"][aria-selected="true"]')
    expect(selectedRow.text()).toContain('Person')
    wrapper.unmount()
  })
})
