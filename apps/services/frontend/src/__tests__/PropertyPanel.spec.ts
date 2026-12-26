// Validates: REQ-FR-ui.experience.entity-history
// Validates: REQ-NFR-ui.usability.design-system-consistency
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import PropertyPanel from '@/components/organisms/PropertyPanel.vue'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/versioning', () => ({
  getEntityHistory: vi.fn(),
  getEntityBlame: vi.fn()
}))

const entity = {
  id: 'Employee',
  label: 'Employee',
  type: 'class',
  description: 'Person employed by the organization',
  properties: [{ name: 'rdfs:label', type: 'string', value: 'Employee' }],
  relations: []
}

function mountPanel() {
  return mountWithProviders(PropertyPanel, {
    props: { entity, ontologyId: 'ont-1', currentRef: 'main' }
  })
}

describe('PropertyPanel', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const versioning = await import('@/api/versioning')
    vi.mocked(versioning.getEntityHistory).mockResolvedValue([
      {
        commitId: 'a1b2c3d4e5f6',
        authorName: 'Alice Smith',
        message: 'Add Employee class',
        createdAt: '2026-12-22T09:30:00Z',
        changeType: 'added',
        changes: []
      }
    ])
    vi.mocked(versioning.getEntityBlame).mockResolvedValue([
      {
        entityId: 'Employee',
        axiomId: 'Employee|rdfs:label|Employee',
        commitId: 'a1b2c3d4e5f6',
        authorName: 'Alice Smith',
        message: 'Add Employee class',
        createdAt: '2026-12-22T09:30:00Z'
      }
    ])
  })

  it('should localize entity type and expose history and blame as top-level tabs', async () => {
    // given/when: panel mounts
    const wrapper = mountPanel()
    await flushPromises()

    // then: raw "class" is localized and both history tabs exist
    expect(wrapper.text()).toContain('Class')
    expect(wrapper.find('[data-testid="property-panel-tab-history"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="property-panel-tab-blame"]').exists()).toBe(true)
    expect(wrapper.find('.property-inspector').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should embed entity history without duplicate header or nested tabs', async () => {
    // given: panel mounted
    const wrapper = mountPanel()
    await flushPromises()

    // when: history tab is selected
    await wrapper.get('[data-testid="property-panel-tab-history"]').trigger('click')
    await flushPromises()

    // then: only the inspector header/tabs remain and history data renders
    expect(wrapper.findAll('.entity-history__header').length).toBe(0)
    expect(wrapper.findAll('.entity-history__tabs').length).toBe(0)
    expect(wrapper.find('[data-testid="entity-history-entry-a1b2c3d4e5f6"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should load blame when the blame tab is selected', async () => {
    // given: panel mounted
    const { getEntityBlame } = await import('@/api/versioning')
    const wrapper = mountPanel()
    await flushPromises()

    // when: blame tab is selected
    await wrapper.get('[data-testid="property-panel-tab-blame"]').trigger('click')
    await flushPromises()

    // then: blame API is called and rows render
    expect(getEntityBlame).toHaveBeenCalledWith('ont-1', 'Employee', 'main')
    expect(
      wrapper.find('[data-testid="entity-blame-row-Employee|rdfs:label|Employee"]').exists()
    ).toBe(true)
    wrapper.unmount()
  })
})
