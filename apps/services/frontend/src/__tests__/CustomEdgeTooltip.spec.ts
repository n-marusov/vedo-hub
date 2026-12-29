// Validates: REQ-FR-ui.experience.graph-navigation
import CustomEdge from '@/components/organisms/CustomEdge.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

function mountEdge(label?: string) {
  return mount(CustomEdge, {
    props: {
      id: 'edge-1',
      sourceX: 0,
      sourceY: 0,
      targetX: 100,
      targetY: 40,
      label
    }
  })
}

describe('CustomEdge hover tooltip events', () => {
  it('emits hover with the edge explanation and leave when the pointer leaves', async () => {
    const wrapper = mountEdge('OntologyArtifact — hasBranch — Branch')

    await wrapper.get('.custom-edge__hit').trigger('mousemove', { clientX: 50, clientY: 20 })
    expect(wrapper.emitted('hover')?.[0]?.[0]).toMatchObject({
      label: 'OntologyArtifact — hasBranch — Branch'
    })

    await wrapper.get('.custom-edge__group').trigger('mouseleave')
    expect(wrapper.emitted('leave')).toHaveLength(1)
  })

  it('attaches the edge to circular node boundaries when radius is provided', () => {
    const wrapper = mount(CustomEdge, {
      props: {
        id: 'edge-circle',
        sourceX: 0,
        sourceY: 0,
        targetX: 100,
        targetY: 0,
        sourceRadius: 20,
        targetRadius: 20,
        label: 'A — p — B'
      }
    })
    const path = wrapper.get('.custom-edge')
    expect(path.attributes('d')).toBe('M20,0 L80,0')
  })

  it('does not emit hover when the edge has no label', async () => {
    const wrapper = mountEdge()

    await wrapper.get('.custom-edge__hit').trigger('mousemove', { clientX: 50, clientY: 20 })
    expect(wrapper.emitted('hover')).toBeUndefined()
  })
})
