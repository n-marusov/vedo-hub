// Validates: REQ-FR-ui.experience.entity-history
// Validates: ADR-DES.UI.navigation-state-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import EntityHistoryPanel from '@/components/organisms/EntityHistoryPanel.vue'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/versioning', () => ({
  getEntityHistory: vi.fn(),
  getEntityBlame: vi.fn()
}))

describe('EntityHistoryPanel', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const versioning = await import('@/api/versioning')
    vi.mocked(versioning.getEntityHistory).mockResolvedValue([
      {
        commitId: 'a1b2c3d4e5f6',
        authorName: 'Alice Smith',
        message: 'Add Product class',
        createdAt: '2026-12-22T09:30:00Z',
        changeType: 'modified',
        changes: [
          {
            entityId: 'class-product',
            entityType: 'class',
            entityLabel: 'Product',
            changeType: 'added',
            field: 'rdfs:label',
            oldValue: null,
            newValue: 'Product'
          }
        ]
      }
    ])
    vi.mocked(versioning.getEntityBlame).mockResolvedValue([
      {
        entityId: 'class-product',
        axiomId: 'ax-1',
        commitId: 'a1b2c3d4e5f6',
        authorName: 'Alice Smith',
        message: 'Add Product class',
        createdAt: '2026-12-22T09:30:00Z'
      }
    ])
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
      configurable: true
    })
  })

  function mountPanel(overrides: Record<string, unknown> = {}) {
    return mountWithProviders(EntityHistoryPanel, {
      props: {
        ontologyId: 'ont-1',
        entityId: 'class-product',
        entityLabel: 'Product',
        currentRef: 'feature/review',
        ...overrides
      }
    })
  }

  it('should load history and show semantic diff for the selected commit', async () => {
    // given/when: panel mounts
    const wrapper = mountPanel()
    await flushPromises()

    // then: commit entry and semantic diff are rendered
    expect(wrapper.find('[data-testid="entity-history-panel"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="entity-history-entry-a1b2c3d4e5f6"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="diff-entity-class-product"]').exists()).toBe(true)
  })

  it('should load blame when the Blame tab is selected', async () => {
    // given: panel mounted
    const { getEntityBlame } = await import('@/api/versioning')
    const wrapper = mountPanel()
    await flushPromises()

    // when: Blame tab is clicked
    await wrapper.get('[data-testid="entity-blame-tab"]').trigger('click')
    await flushPromises()

    // then: blame API is called and row renders
    expect(getEntityBlame).toHaveBeenCalledWith('ont-1', 'class-product', 'feature/review')
    expect(wrapper.find('[data-testid="entity-blame-row-ax-1"]').exists()).toBe(true)
  })

  it('should copy IRI and permalink with ref and entity', async () => {
    // given: panel mounted
    const wrapper = mountPanel()
    await flushPromises()

    // when: copy actions are clicked
    await wrapper.get('[data-testid="entity-copy-iri"]').trigger('click')
    await wrapper.get('[data-testid="entity-copy-permalink"]').trigger('click')
    await flushPromises()

    // then: clipboard receives IRI and permalink with ref/entity
    const writeText = vi.mocked(navigator.clipboard.writeText)
    expect(writeText).toHaveBeenCalledWith('class-product')
    expect(writeText).toHaveBeenCalledWith(
      expect.stringContaining('/project/ont-1/workspace?ref=feature%2Freview&entity=class-product')
    )
    expect(wrapper.find('[data-testid="entity-history-copy-status"]').exists()).toBe(true)
  })

  it('should show an error when history API is unavailable', async () => {
    // given: history endpoint fails
    const { getEntityHistory } = await import('@/api/versioning')
    vi.mocked(getEntityHistory).mockRejectedValue(new Error('History unavailable'))

    // when: panel mounts
    const wrapper = mountPanel()
    await flushPromises()

    // then: error is shown honestly
    expect(wrapper.text()).toContain('History unavailable')
  })
})
