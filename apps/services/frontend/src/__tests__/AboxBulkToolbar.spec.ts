// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-ui.usability.style-unification
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import AboxBulkToolbar from '@/components/organisms/AboxBulkToolbar.vue'
import { describe, expect, it } from 'vitest'

describe('AboxBulkToolbar', () => {
  it('should expose shared button primitives and emit edit, export, delete, clear when clicked', async () => {
    // given: toolbar with two selected individuals
    const wrapper = mountWithProviders(AboxBulkToolbar, {
      props: { selectedCount: 2, totalCount: 5 }
    })
    // then: count is announced and testids are preserved
    expect(wrapper.get('[data-testid="abox-bulk-count"]').attributes('aria-live')).toBe('polite')
    const edit = wrapper.get('[data-testid="abox-bulk-edit"]')
    const exportButton = wrapper.get('[data-testid="abox-bulk-export"]')
    const deleteButton = wrapper.get('[data-testid="abox-bulk-delete"]')
    const clear = wrapper.get('[data-testid="abox-bulk-clear"]')
    for (const button of [edit, exportButton, deleteButton, clear]) {
      expect(button.classes()).toContain('btn')
    }
    // when: each action is clicked
    await edit.trigger('click')
    await exportButton.trigger('click')
    await deleteButton.trigger('click')
    await clear.trigger('click')
    // then: matching events are emitted
    expect(wrapper.emitted('edit')).toBeTruthy()
    expect(wrapper.emitted('export')).toBeTruthy()
    expect(wrapper.emitted('delete')).toBeTruthy()
    expect(wrapper.emitted('clear')).toBeTruthy()
  })

  it('should disable actions when no individuals are selected', () => {
    // given/when: toolbar with zero selection
    const wrapper = mountWithProviders(AboxBulkToolbar, {
      props: { selectedCount: 0, totalCount: 5 }
    })
    // then: bulk actions are disabled
    expect(wrapper.get('[data-testid="abox-bulk-edit"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="abox-bulk-delete"]').attributes('disabled')).toBeDefined()
  })
})
