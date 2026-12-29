// @m5 — OntologyWorkspace center view/three-panel navigation spec.
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-FR-ui.experience.abox-editor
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
      return {
        data: {
          id: 'ont-1',
          name: 'Test Ontology',
          default_branch: 'main',
          head_commit: 'abc1234'
        }
      }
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

const createClassStub = {
  name: 'CreateClassDialog',
  props: ['open', 'ontologyId', 'availableClasses', 'initialParentId'],
  template: '<div class="create-class-stub" />'
}

const createPropertyStub = {
  name: 'CreatePropertyDialog',
  props: ['open', 'ontologyId', 'initialDomain'],
  template: '<div class="create-property-stub" />'
}

describePage('OntologyWorkspaceViews', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  async function mountWorkspace() {
    const OntologyWorkspace = (await import('@/pages/OntologyWorkspace.vue')).default
    const wrapper = mountWithProviders(OntologyWorkspace, {
      global: {
        stubs: {
          CreateClassDialog: createClassStub,
          CreatePropertyDialog: createPropertyStub,
          CreateIndividualDialog: true,
          GraphVisualization: graphStub,
          AiSuggestionPanel: true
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

  it('should remove the legacy view tabs and keep the class tree mounted when workspace loads', async () => {
    // given/when: workspace mounts
    const wrapper = await mountWorkspace()
    // then: legacy three-view switcher is absent and class tree is present
    expect(wrapper.find('.nav-switcher').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Class Hierarchy')
    expect(wrapper.text()).not.toContain('TBox Graph')
    expect(wrapper.text()).not.toContain('ABox Graph')
    expect(wrapper.find('.class-tree').exists()).toBe(true)
    expect(wrapper.text()).toContain('owl:Thing')
  })

  it('should switch the center between Objects and Navigation while keeping the class tree', async () => {
    // given: workspace mounted in Objects mode
    const wrapper = await mountWorkspace()
    const centerToggle = wrapper.get('[data-testid="workspace-center-view-toggle"]')
    expect(centerToggle.findAll('[role="radio"]')[0]?.attributes('aria-checked')).toBe('true')
    expect(centerToggle.text()).toContain('Objects')
    expect(centerToggle.text()).toContain('Navigation')
    expect(wrapper.find('[data-testid="abox-objects-toolbar"]').exists()).toBe(true)
    // when: Navigation tab is selected
    await centerToggle.findAll('[role="radio"]')[1]?.trigger('click')
    await nextTick()
    // then: graph renders and class tree remains available
    expect(wrapper.find('.graph-stub').exists()).toBe(true)
    expect(wrapper.find('.class-tree').exists()).toBe(true)
    // when: Objects tab is selected back
    await centerToggle.findAll('[role="radio"]')[0]?.trigger('click')
    await nextTick()
    // then: Objects toolbar returns
    expect(wrapper.find('[data-testid="abox-objects-toolbar"]').exists()).toBe(true)
  })

  it('should expose ABox/TBox, 2D/3D/Table and depth controls and pass them to the graph', async () => {
    // given: workspace switched to Navigation mode
    const wrapper = await mountWorkspace()
    await wrapper
      .get('[data-testid="workspace-center-view-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await nextTick()
    const graph = wrapper.findComponent({ name: 'GraphVisualization' })
    // then: controls exist with 2D default and no scope toggle
    expect(wrapper.find('[data-testid="graph-kind-toggle"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="graph-view-toggle"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="graph-neighborhood-depth"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="graph-scope-toggle"]').exists()).toBe(false)
    expect(graph.props('graphKind')).toBe('tbox')
    expect(graph.props('viewMode')).toBe('2d')
    // when: ABox, 3D and full depth are selected
    await wrapper
      .get('[data-testid="graph-kind-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await wrapper
      .get('[data-testid="graph-view-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await wrapper.get('[data-testid="graph-neighborhood-depth"]').setValue('all')
    await nextTick()
    // then: graph props reflect the new choices
    expect(graph.props('graphKind')).toBe('abox')
    expect(graph.props('viewMode')).toBe('3d')
    expect(graph.props('neighborhoodDepth')).toBe('all')
  })

  it('should switch navigation to the Table view', async () => {
    // given: workspace switched to Navigation mode
    const wrapper = await mountWorkspace()
    await wrapper
      .get('[data-testid="workspace-center-view-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await nextTick()
    // when: Table view is selected (third option)
    await wrapper
      .get('[data-testid="graph-view-toggle"]')
      .findAll('[role="radio"]')[2]
      ?.trigger('click')
    await nextTick()
    // then: graph receives table view mode
    const graph = wrapper.findComponent({ name: 'GraphVisualization' })
    expect(graph.props('viewMode')).toBe('table')
  })

  it('should show Objects sub-tabs for objects, literals and references', async () => {
    // given: workspace mounted in Objects mode
    const wrapper = await mountWorkspace()
    const subTabs = wrapper.get('[data-testid="objects-subtabs"]')
    expect(subTabs.text()).toContain('Objects')
    expect(subTabs.text()).toContain('Literals')
    expect(subTabs.text()).toContain('References')
    // when: Literals and References sub-tabs are selected
    await subTabs.findAll('[role="radio"]')[1]?.trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="objects-literals-list"]').exists()).toBe(true)
    await wrapper
      .get('[data-testid="objects-subtabs"]')
      .findAll('[role="radio"]')[2]
      ?.trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="objects-references-list"]').exists()).toBe(true)
  })

  it('should select a class and center its neighborhood when a tree row is clicked', async () => {
    // given: workspace switched to Navigation mode
    const wrapper = await mountWorkspace()
    await wrapper
      .get('[data-testid="workspace-center-view-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await nextTick()
    // when: the root is expanded and Person is selected in the class tree
    await wrapper.get('.class-tree__toggle').trigger('click')
    await nextTick()
    const personLabel = wrapper
      .findAll('.class-tree__label')
      .find((item) => item.text() === 'Person')
    expect(personLabel).toBeTruthy()
    await personLabel?.trigger('click')
    await nextTick()
    const graph = wrapper.findComponent({ name: 'GraphVisualization' })
    // then: selected class becomes the neighborhood root
    expect(graph.props('selectedNodeId')).toBe('cls-2')
    expect(graph.props('neighborhoodDepth')).toBe(1)
  })

  it('should open CreateClassDialog from the class panel toolbar action', async () => {
    // given: workspace mounted
    const wrapper = await mountWorkspace()
    // when: create class toolbar button is clicked
    await wrapper.get('[data-testid="workspace-create-class"]').trigger('click')
    await nextTick()
    // then: dialog opens with the selected class as parent
    const dialog = wrapper.findComponent({ name: 'CreateClassDialog' })
    expect(dialog.props('open')).toBe(true)
  })

  it('should pass the selected class as the initial property domain', async () => {
    // given: Person class selected in the class tree
    const wrapper = await mountWorkspace()
    await wrapper.get('.class-tree__toggle').trigger('click')
    await nextTick()
    const personLabel = wrapper
      .findAll('.class-tree__label')
      .find((item) => item.text() === 'Person')
    expect(personLabel).toBeTruthy()
    await personLabel?.trigger('click')
    await nextTick()
    // when: property creation is opened from the selected-class entity card
    await wrapper.get('[data-testid="workspace-create-property"]').trigger('click')
    await nextTick()
    // then: CreatePropertyDialog receives the selected class as initialDomain
    const dialog = wrapper.findComponent({ name: 'CreatePropertyDialog' })
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('initialDomain')).toBe('cls-2')
  })
})
