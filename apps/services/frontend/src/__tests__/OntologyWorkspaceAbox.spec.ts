// Validates: REQ-FR-ui.experience.abox-editor
// Validates: REQ-FR-ui.experience.gui-implementation
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  setMockOperationResult,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { CONTROL_SELECTOR } from '@/utils/controlTooltip'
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

const createIndividualStub = {
  name: 'CreateIndividualDialog',
  props: ['open', 'ontologyId', 'initialClassId'],
  template: '<div class="create-individual-stub" />'
}

const names = [
  'Alice',
  'Bob',
  'Carol',
  'Dave',
  'Eve',
  'Frank',
  'Grace',
  'Heidi',
  'Ivan',
  'Judy',
  'Mallory',
  'Nia'
]

function individualItems() {
  return names.map((name, index) => ({
    id: `ind-${index + 1}`,
    __typename: 'Individual',
    label: name,
    comment: null,
    classId: name === 'Carol' ? 'cls-3' : 'cls-2',
    classLabel: name === 'Carol' ? 'Organization' : 'Person',
    literalValues: [],
    referenceValues: []
  }))
}

describePage('OntologyWorkspaceAbox', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  async function mountWorkspace() {
    setMockOperationResult('ClassTree', {
      classTree: [
        {
          id: 'cls-1',
          label: 'owl:Thing',
          children: [
            { id: 'cls-2', label: 'Person', children: [] },
            { id: 'cls-3', label: 'Organization', children: [] }
          ]
        }
      ]
    })
    setMockOperationResult('ListIndividuals', {
      individuals: {
        items: individualItems(),
        total: names.length,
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
          CreateIndividualDialog: createIndividualStub,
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

  it('should render the center Objects list with toolbar and contextual bulk bar', async () => {
    // given/when: workspace mounts in Objects mode
    const wrapper = await mountWorkspace()
    // then: toolbar, list, and pagination are rendered in the center
    expect(wrapper.find('[data-testid="abox-objects-toolbar"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-create-individual"]').exists()).toBe(true)
    expect(wrapper.findAll('[data-testid="abox-row-open"]').length).toBe(10)
    expect(wrapper.get('[data-testid="abox-page-info"]').text()).toContain('Page 1 of 2')
    // then: bulk bar is hidden at zero selection
    expect(wrapper.find('[data-testid="abox-bulk-toolbar"]').exists()).toBe(false)
    // when: first row is selected
    await wrapper.get('[data-testid="abox-row-checkbox"]').setValue(true)
    await nextTick()
    // then: contextual bulk bar appears
    expect(wrapper.find('[data-testid="abox-bulk-toolbar"]').exists()).toBe(true)
  })

  it('should update columns, sort, page size and pagination when Objects toolbar changes', async () => {
    // given: workspace mounted with 12 individuals
    const wrapper = await mountWorkspace()
    // when: page next is clicked
    await wrapper.get('[data-testid="abox-page-next"]').trigger('click')
    await nextTick()
    // then: second page shows the remaining two rows
    expect(wrapper.findAll('[data-testid="abox-row-open"]').length).toBe(2)
    // when: page size changes to 25
    await wrapper.get('[data-testid="abox-page-size"]').setValue('25')
    await nextTick()
    // then: all rows fit on one page
    expect(wrapper.findAll('[data-testid="abox-row-open"]').length).toBe(12)
    // when: name descending sort is applied
    await wrapper.get('[data-testid="abox-sort-toggle"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="abox-sort-name-desc"]').trigger('click')
    await nextTick()
    // then: first row is the alphabetically last name
    expect(wrapper.findAll('[data-testid="abox-row-open"]')[0]?.text()).toBe('Nia')
    // when: Id column is enabled
    await wrapper.get('[data-testid="abox-columns-toggle"]').trigger('click')
    await wrapper.get('[data-testid="abox-column-id"]').setValue(true)
    await nextTick()
    // then: Id values are rendered in rows
    expect(wrapper.find('.workspace-objects__body').text()).toContain('ind-12')
  })

  it('should filter individuals by search and class and show class-aware empty state', async () => {
    // given: workspace mounted
    const wrapper = await mountWorkspace()
    // when: filter popover search narrows to Alice
    await wrapper.get('[data-testid="abox-filter-toggle"]').trigger('click')
    await wrapper.get('[data-testid="abox-search-input"]').setValue('Alice')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // then: only Alice remains
    const rows = wrapper.findAll('[data-testid="abox-row-open"]')
    expect(rows.length).toBe(1)
    expect(rows[0]?.text()).toBe('Alice')
    // when: search is cleared and Organization class is selected
    await wrapper.get('[data-testid="abox-search-input"]').setValue('')
    await wrapper.get('[data-testid="abox-class-select"]').setValue('cls-3')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // then: only Carol is shown
    const classRows = wrapper.findAll('[data-testid="abox-row-open"]')
    expect(classRows.length).toBe(1)
    expect(classRows[0]?.text()).toBe('Carol')

    // when: a class without individuals is selected in the class tree
    const thingLabel = wrapper
      .findAll('.class-tree__label')
      .find((item) => item.text() === 'owl:Thing')
    await thingLabel?.trigger('click')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // then: class-aware empty state and show-all action appear
    expect(wrapper.get('[data-testid="abox-empty"]').text()).toContain('owl:Thing')
    const showAll = wrapper.get('[data-testid="show-all-individuals"]')
    await showAll.trigger('click')
    await nextTick()
    await waitForQuery()
    await nextTick()
    // then: resetting the filter restores the full list
    expect(wrapper.findAll('[data-testid="abox-row-open"]').length).toBe(10)
  })

  it('should open CreateIndividualDialog with the selected class preselected', async () => {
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
    // when: create individual is clicked in the Objects toolbar
    await wrapper.get('[data-testid="workspace-create-individual"]').trigger('click')
    await nextTick()
    // then: dialog opens with the selected class
    const dialog = wrapper.findComponent({ name: 'CreateIndividualDialog' })
    expect(dialog.props('open')).toBe(true)
    expect(dialog.props('initialClassId')).toBe('cls-2')
  })

  it('should give every interactive control in the editor an explicit descriptive tooltip', async () => {
    // given: workspace mounted with the objects list and class tree
    const wrapper = await mountWorkspace()
    const controls = Array.from(wrapper.element.querySelectorAll(CONTROL_SELECTOR)) as HTMLElement[]
    // when/then: every control carries an explicit hint, not just a repeated accessible label
    const missing = controls
      .filter((control) => !control.getAttribute('data-tooltip')?.trim())
      .map((control) => control.outerHTML.slice(0, 160))
    expect(controls.length).toBeGreaterThan(0)
    expect(missing).toEqual([])
  })

  it('should switch graph kind and view mode in Navigation tab while keeping Objects controls available', async () => {
    // given: workspace switched to Navigation tab
    const wrapper = await mountWorkspace()
    await wrapper
      .get('[data-testid="workspace-center-view-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await nextTick()
    // when: ABox and Table view are selected
    await wrapper
      .get('[data-testid="graph-kind-toggle"]')
      .findAll('[role="radio"]')[1]
      ?.trigger('click')
    await wrapper
      .get('[data-testid="graph-view-toggle"]')
      .findAll('[role="radio"]')[2]
      ?.trigger('click')
    await nextTick()
    // then: graph receives ABox and table props, and the class tree stays mounted
    const graph = wrapper.findComponent({ name: 'GraphVisualization' })
    expect(graph.props('graphKind')).toBe('abox')
    expect(graph.props('viewMode')).toBe('table')
    expect(wrapper.find('.class-tree').exists()).toBe(true)
  })
})
