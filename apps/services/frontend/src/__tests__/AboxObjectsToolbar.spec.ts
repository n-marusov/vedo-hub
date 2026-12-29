// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-FR-ui.experience.abox-editor
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import AboxObjectsToolbar from '@/components/organisms/AboxObjectsToolbar.vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const baseProps = {
  ontologyId: 'ont-1',
  classes: [
    { id: 'cls-1', label: 'Person' },
    { id: 'cls-2', label: 'Organization' }
  ],
  total: 12,
  page: 0,
  pageSize: 10
}

describe('AboxObjectsToolbar', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('should render ArchiGraph.MIR individuals controls with accessible names and no class-only buttons', () => {
    // given/when: toolbar mounts
    const wrapper = mountWithProviders(AboxObjectsToolbar, { props: baseProps })
    // then: toolbar role and required actions exist
    const toolbar = wrapper.get('[role="toolbar"]')
    expect(toolbar.attributes('aria-label')).toBeTruthy()
    for (const id of [
      'workspace-create-individual',
      'abox-columns-toggle',
      'abox-sort-toggle',
      'abox-filter-toggle',
      'abox-page-size',
      'abox-page-prev',
      'abox-page-next',
      'abox-page-info'
    ]) {
      expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(true)
    }
    // then: class-only favorites/tree/expand actions are absent
    expect(wrapper.find('[data-testid="class-tree-favorites"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="class-tree-view-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="class-tree-expand-toggle"]').exists()).toBe(false)
  })

  it('should persist visible columns per ontology when column checkboxes change', async () => {
    // given: toolbar mounted with default Name+Type columns
    const wrapper = mountWithProviders(AboxObjectsToolbar, { props: baseProps })
    // when: column chooser opens and Id is enabled
    await wrapper.get('[data-testid="abox-columns-toggle"]').trigger('click')
    expect(wrapper.get('[data-testid="abox-columns-toggle"]').attributes('aria-expanded')).toBe(
      'true'
    )
    const idCheckbox = wrapper.get('[data-testid="abox-column-id"]')
    await idCheckbox.setValue(true)
    // then: columns event includes Id and localStorage persists per ontology
    expect(wrapper.emitted('update:columns')?.[0]).toEqual([['name', 'type', 'id']])
    expect(JSON.parse(localStorage.getItem('vedo.abox.columns.ont-1') ?? '[]')).toEqual([
      'name',
      'type',
      'id'
    ])
  })

  it('should apply sort, filter, page-size and pagination updates when controls change', async () => {
    // given: toolbar mounted
    const wrapper = mountWithProviders(AboxObjectsToolbar, { props: baseProps })
    // when: sort menu selects name descending
    await wrapper.get('[data-testid="abox-sort-toggle"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="abox-sort-name-desc"]').trigger('click')
    // then: sort and page reset are emitted
    expect(wrapper.emitted('update:sort')?.[0]).toEqual([{ field: 'name', direction: 'desc' }])
    expect(wrapper.emitted('update:page')?.[0]).toEqual([0])

    // when: filter popover opens and search/class/clear are used
    await wrapper.get('[data-testid="abox-filter-toggle"]').trigger('click')
    await wrapper.get('[data-testid="abox-search-input"]').setValue('Alice')
    expect(wrapper.emitted('update:search')?.[0]).toEqual(['Alice'])
    await wrapper.get('[data-testid="abox-class-select"]').setValue('cls-1')
    expect(wrapper.emitted('update:selectedClassId')?.[0]).toEqual(['cls-1'])
    await wrapper.get('[data-testid="abox-filter-clear"]').trigger('click')
    const selectedClassEvents = wrapper.emitted('update:selectedClassId')
    expect(selectedClassEvents?.[selectedClassEvents.length - 1]).toEqual([null])

    // when: next page is clicked
    await wrapper.get('[data-testid="abox-page-next"]').trigger('click')
    // then: page increments and info reflects two pages
    const pageEvents = wrapper.emitted('update:page')
    expect(pageEvents?.[pageEvents.length - 1]).toEqual([1])
    expect(wrapper.get('[data-testid="abox-page-info"]').text()).toContain('Page 1 of 2')

    // when: page size changes to 25
    await wrapper.get('[data-testid="abox-page-size"]').setValue('25')
    // then: page size and page reset are emitted
    expect(wrapper.emitted('update:pageSize')?.[0]).toEqual([25])
    const pageEventsAfterSize = wrapper.emitted('update:page')
    expect(pageEventsAfterSize?.[pageEventsAfterSize.length - 1]).toEqual([0])
  })

  it('should emit create when the create individual action is clicked', async () => {
    // given/when: toolbar mounted and create clicked
    const wrapper = mountWithProviders(AboxObjectsToolbar, { props: baseProps })
    await wrapper.get('[data-testid="workspace-create-individual"]').trigger('click')
    // then: create event is emitted
    expect(wrapper.emitted('create')).toBeTruthy()
  })
})
