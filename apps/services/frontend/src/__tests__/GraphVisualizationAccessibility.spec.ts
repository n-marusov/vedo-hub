// Validates: REQ-NFR-ui.usability.accessibility
// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-ui.usability.style-unification
// Validates: REQ-NFR-ui.usability.design-system-consistency
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import GraphVisualization from '@/components/organisms/GraphVisualization.vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { zoomInMock, zoomOutMock, fitViewMock, webglState } = vi.hoisted(() => ({
  zoomInMock: vi.fn(),
  zoomOutMock: vi.fn(),
  fitViewMock: vi.fn(),
  webglState: { supported: true }
}))

vi.mock('@/utils/graphEnvironment', () => ({
  supportsWebGL: () => webglState.supported,
  prefersReducedMotion: () => false,
  onReducedMotionChange: () => () => {},
  getGraphThemeTokens: () => ({
    primary: 'var(--primary)',
    warning: 'var(--status-warning)',
    muted: 'var(--text-muted)',
    card: 'var(--card)',
    surface: 'var(--surface-secondary)',
    text: 'var(--text-primary)'
  }),
  onThemeChange: () => () => {}
}))

vi.mock('@vue-flow/core', () => ({
  VueFlow: {
    name: 'VueFlow',
    props: ['nodes', 'edges', 'fitViewOnInit'],
    template:
      '<div class="vue-flow-stub"><template v-for="n in nodes" :key="n.id"><slot :name="`node-${n.type}`" :id="n.id" :data="n.data" :node="n" /></template></div>'
  },
  useVueFlow: () => ({
    zoomIn: zoomInMock,
    zoomOut: zoomOutMock,
    fitView: fitViewMock,
    onNodesChange: vi.fn()
  })
}))

vi.mock('@vue-flow/background', () => ({
  Background: { name: 'Background', template: '<div />' }
}))

const graphNodes = [
  { id: 'cls-1', label: 'Employee', type: 'class' as const, x: 0, y: 0 },
  { id: 'cls-2', label: 'Person', type: 'class' as const, x: 100, y: 0 },
  { id: 'cls-3', label: 'Manager', type: 'class' as const, x: 200, y: 0 },
  { id: 'ind-1', label: 'Alice', type: 'individual' as const, x: 10, y: 10 }
]

const graphEdges = [
  { source: 'cls-1', target: 'cls-2', type: 'subclass_of' as const },
  { source: 'cls-2', target: 'cls-3', type: 'subclass_of' as const }
]

function mountGraph(props: Record<string, unknown> = {}, attachToBody = false) {
  return mountWithProviders(GraphVisualization, {
    ...(attachToBody ? { attachTo: document.body } : {}),
    props: {
      nodes: graphNodes,
      edges: graphEdges,
      showTableFallback: false,
      ...props
    },
    global: {
      stubs: {
        CustomEdge: true
      }
    }
  })
}

function flowNodesOf(wrapper: ReturnType<typeof mountGraph>) {
  const flow = wrapper.findComponent({ name: 'VueFlow' })
  return (flow.props('nodes') as Array<{ id: string }>).map((node) => node.id)
}

describe('GraphVisualization accessibility and controls', () => {
  beforeEach(() => {
    webglState.supported = true
    localStorage.clear()
    vi.clearAllMocks()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('should expose the graph as an interactive region with named zoom controls and expand toggle', () => {
    // given/when: graph mounts
    const wrapper = mountGraph()

    // then: root is not an image role, toolbar controls have accessible names
    const root = wrapper.get('.graph-viz')
    expect(root.attributes('role')).toBe('region')
    expect(root.attributes('aria-label')).toBeTruthy()
    expect(wrapper.find('[role="img"]').exists()).toBe(false)
    const tools = wrapper.findAll('.graph-viz__tool')
    expect(tools.length).toBe(4)

    const zoomButtons = wrapper.findAll('.graph-viz__tool:not(.graph-viz__tool--expand)')
    expect(zoomButtons.length).toBe(3)
    for (const button of zoomButtons) {
      expect(button.attributes('aria-label')).toBeTruthy()
      expect(button.attributes('title')).toBeTruthy()
    }
    expect(wrapper.find('.vue-flow__controls').exists()).toBe(false)
    expect(wrapper.find('[data-testid="graph-expand-toggle"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should render the table navigation view with localized types and centered selected row', async () => {
    // given/when: graph mounts and the table view is selected
    const wrapper = mountGraph({ selectedNodeId: 'cls-1', neighborhoodDepth: 2 })
    const viewToggle = wrapper.get('[data-testid="graph-view-toggle"]')
    await viewToggle.findAll('[role="radio"]')[2]?.trigger('click')
    await nextTick()

    // then: table rows use localized entity types and selected node is first
    const table = wrapper.get('[data-testid="graph-navigation-table"]')
    expect(table.text()).toContain('Employee')
    expect(table.text()).toContain('Class')
    const rows = table.findAll('tbody tr')
    expect(rows[0]?.classes()).toContain('graph-viz__table-row--selected')
    expect(rows[0]?.text()).toContain('Employee')
    wrapper.unmount()
  })

  it('should emit node-click when a navigation table row is activated', async () => {
    // given/when: graph is in table view with Employee selected
    const wrapper = mountGraph({ selectedNodeId: 'cls-1', neighborhoodDepth: 2 })
    await wrapper
      .get('[data-testid="graph-view-toggle"]')
      .findAll('[role="radio"]')[2]
      ?.trigger('click')
    await nextTick()
    const rows = wrapper.findAll('[data-testid="graph-navigation-table"] tbody tr')
    const personRow = rows.find((row) => row.text().includes('Person'))
    expect(personRow).toBeTruthy()
    // when: the Person row is activated
    await personRow?.trigger('click')
    // then: the selected entity is emitted so the workspace re-centers its neighborhood
    expect(wrapper.emitted('node-click')?.[0]?.[0]).toMatchObject({ id: 'cls-2', type: 'class' })
    wrapper.unmount()
  })

  it('should render the edge legend with semantic labels when graph mounts', async () => {
    // given/when: graph mounts
    const wrapper = mountGraph()
    // then: all edge kinds are labelled
    const legend = wrapper.get('[data-testid="graph-legend"]')
    expect(legend.text()).toContain('Subclass')
    expect(legend.text()).toContain('Object property')
    expect(legend.text()).toContain('Datatype property')
    // when: legend toggle is pressed
    await wrapper.get('[data-testid="graph-legend-toggle"]').trigger('click')
    // then: legend hides
    expect(wrapper.find('[data-testid="graph-legend"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should expand and collapse the graph on toggle and return focus on Escape', async () => {
    // given: graph attached to document
    const wrapper = mountGraph({}, true)
    await nextTick()
    const toggle = wrapper.get('[data-testid="graph-expand-toggle"]')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    // when: expand is clicked
    await toggle.trigger('click')
    await nextTick()
    // then: graph is expanded and fitView is called
    expect(wrapper.get('.graph-viz').classes()).toContain('graph-viz--expanded')
    expect(toggle.attributes('aria-pressed')).toBe('true')
    expect(fitViewMock).toHaveBeenCalled()
    // when: Escape is pressed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    await nextTick()
    // then: graph collapses and focus returns to the toggle
    expect(wrapper.get('.graph-viz').classes()).not.toContain('graph-viz--expanded')
    expect(document.activeElement).toBe(toggle.element)
    wrapper.unmount()
  })

  it('should default to 2D and disable 3D with an explanation when WebGL is unavailable', () => {
    // given: WebGL is not supported
    webglState.supported = false
    // when: graph mounts
    const wrapper = mountGraph()
    // then: 2D is selected and 3D radio is disabled with explanation
    const viewToggle = wrapper.get('[data-testid="graph-view-toggle"]')
    const radios = viewToggle.findAll('[role="radio"]')
    expect(radios[0]?.attributes('aria-checked')).toBe('true')
    expect(radios[1]?.attributes('disabled')).toBeDefined()
    expect(wrapper.text()).toContain('3D unavailable')
    wrapper.unmount()
  })

  it('should toggle graph kind between TBox and ABox when kind control is used', async () => {
    // given/when: graph mounts
    const wrapper = mountGraph()
    const kindToggle = wrapper.get('[data-testid="graph-kind-toggle"]')
    // then: TBox is selected by default
    expect(kindToggle.findAll('[role="radio"]')[0]?.attributes('aria-checked')).toBe('true')
    // when: ABox is clicked
    await kindToggle.findAll('[role="radio"]')[1]?.trigger('click')
    // then: update:graphKind is emitted
    expect(wrapper.emitted('update:graphKind')?.[0]).toEqual(['abox'])
    wrapper.unmount()
  })

  it('should always show the selected class neighborhood and honor the depth selection', async () => {
    // given: graph with selected class and depth 1
    const wrapper = mountGraph({
      selectedNodeId: 'cls-1',
      neighborhoodDepth: 1
    })
    await nextTick()
    // then: root and immediate neighbors are visible, distant Manager is hidden
    expect(flowNodesOf(wrapper)).toEqual(['cls-1', 'cls-2'])
    expect(wrapper.find('[data-testid="graph-scope-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="graph-node-toggle-cls-2"]').exists()).toBe(false)

    // when: depth changes to "all" (full graph)
    await wrapper.get('[data-testid="graph-depth"]').setValue('all')
    await nextTick()
    await nextTick()
    // then: every node is included
    expect(flowNodesOf(wrapper)).toEqual(['cls-1', 'cls-2', 'cls-3', 'ind-1'])
    expect(wrapper.emitted('update:neighborhoodDepth')?.[0]).toEqual(['all'])
    wrapper.unmount()
  })

  it('should show a purposeful hint when no class or individual is selected', () => {
    // given/when: no selected entity
    const wrapper = mountGraph({ selectedNodeId: null })
    // then: hint is displayed instead of silently falling back
    expect(wrapper.text()).toContain('Select a class or individual to see its neighborhood')
    wrapper.unmount()
  })

  it('should visually distinguish the currently selected class or individual node', async () => {
    // given: a class is selected in the graph
    const wrapper = mountGraph({ selectedNodeId: 'cls-2' })
    await nextTick()
    // then: only the selected node carries the selected state
    let selected = wrapper.findAll('.graph-viz__flow-node--selected')
    expect(selected).toHaveLength(1)
    expect(selected[0]?.text()).toContain('Person')
    expect(selected[0]?.attributes('data-selected')).toBe('true')

    // when: an individual becomes selected instead
    await wrapper.setProps({ selectedNodeId: 'ind-1' })
    await nextTick()
    // then: highlight moves to the individual node
    selected = wrapper.findAll('.graph-viz__flow-node--selected')
    expect(selected).toHaveLength(1)
    expect(selected[0]?.text()).toContain('Alice')
    expect(selected[0]?.classes()).toContain('graph-viz__flow-node--individual')
    wrapper.unmount()
  })

  it('should redraw the neighborhood graph when depth changes in the toolbox', async () => {
    // given: depth 1 and cls-1 selected
    const wrapper = mountGraph({
      selectedNodeId: 'cls-1',
      neighborhoodDepth: 1
    })
    await nextTick()
    await nextTick()
    expect(flowNodesOf(wrapper)).toEqual(['cls-1', 'cls-2'])
    fitViewMock.mockClear()

    // when: the toolbox depth control changes to 2
    const depthSelect = wrapper.get('[data-testid="graph-depth"]')
    await depthSelect.setValue('2')
    await nextTick()
    await nextTick()
    // then: the graph is recomputed for the selected depth and re-fitted
    expect(flowNodesOf(wrapper)).toEqual(['cls-1', 'cls-2', 'cls-3'])
    expect(wrapper.emitted('update:neighborhoodDepth')?.[0]).toEqual([2])
    expect(fitViewMock).toHaveBeenCalled()
    wrapper.unmount()
  })
})
