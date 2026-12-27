// Validates: REQ-NFR-ui.usability.accessibility
// Validates: REQ-FR-ui.experience.graph-navigation
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import GraphVisualization from '@/components/organisms/GraphVisualization.vue'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { zoomInMock, zoomOutMock, fitViewMock } = vi.hoisted(() => ({
  zoomInMock: vi.fn(),
  zoomOutMock: vi.fn(),
  fitViewMock: vi.fn()
}))

vi.mock('@vue-flow/core', () => ({
  VueFlow: {
    name: 'VueFlow',
    template: '<div class="vue-flow-stub"><slot /></div>',
    props: ['nodes', 'edges']
  },
  useVueFlow: () => ({
    zoomIn: zoomInMock,
    zoomOut: zoomOutMock,
    fitView: fitViewMock
  })
}))

vi.mock('@vue-flow/background', () => ({
  Background: { name: 'Background', template: '<div />' }
}))

function mountGraph() {
  return mountWithProviders(GraphVisualization, {
    props: {
      nodes: [
        { id: 'cls-1', label: 'Employee', type: 'class' as const, x: 0, y: 0 },
        { id: 'ind-1', label: 'Alice', type: 'individual' as const, x: 10, y: 10 }
      ],
      edges: [],
      showTableFallback: false
    },
    global: {
      stubs: {
        CustomEdge: true
      }
    }
  })
}

describe('GraphVisualization accessibility and controls', () => {
  it('should expose the graph as an interactive region with named zoom controls', () => {
    // given/when: graph mounts
    const wrapper = mountGraph()

    // then: root is not an image role, toolbar controls have accessible names
    const root = wrapper.get('.graph-viz')
    expect(root.attributes('role')).toBe('region')
    expect(root.attributes('aria-label')).toBeTruthy()
    expect(wrapper.find('[role="img"]').exists()).toBe(false)
    const tools = wrapper.findAll('.graph-viz__tool')
    expect(tools.length).toBe(4)

    const zoomButtons = wrapper.findAll('.graph-viz__tool:not(.graph-viz__tool--table)')
    expect(zoomButtons.length).toBe(3)
    for (const button of zoomButtons) {
      expect(button.attributes('aria-label')).toBeTruthy()
      expect(button.attributes('title')).toBeTruthy()
    }
    expect(wrapper.get('.graph-viz__tool--table').text()).toBeTruthy()
    expect(wrapper.find('.vue-flow__controls').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should keep the table toggle label unclipped and localize table types', async () => {
    // given/when: graph mounts and the table fallback is opened
    const wrapper = mountGraph()
    const tableButton = wrapper.get('.graph-viz__tool--table')
    expect(tableButton.text()).toBeTruthy()
    await tableButton.trigger('click')
    await nextTick()

    // then: table rows use localized entity types
    const table = wrapper.get('.graph-viz__table')
    expect(table.text()).toContain('Employee')
    expect(table.text()).toContain('Class')
    expect(table.text()).toContain('Individual')
    wrapper.unmount()
  })
})
