// Validates: REQ-FR-ui.experience.dangerous-actions-recovery
// Validates: ADR-DES.UI.dangerous-actions-recovery-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const TeleportStub = { template: '<div><slot /></div>' }

function mountDialog(props: Record<string, unknown>) {
  return mountWithProviders(ConfirmDialog, {
    props: {
      open: true,
      title: 'Delete branch?',
      description: 'Branch feature will be deleted.',
      testId: 'test-confirm',
      ...props
    },
    global: { stubs: { Teleport: TeleportStub } }
  })
}

describe('ConfirmDialog', () => {
  it('should emit cancel when cancel button is clicked', async () => {
    const wrapper = mountDialog({})
    await wrapper.get('[data-testid="test-confirm-cancel"]').trigger('click')
    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('should emit confirm when confirm button is clicked without typed requirement', async () => {
    const wrapper = mountDialog({})
    await wrapper.get('[data-testid="test-confirm-confirm"]').trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })

  it('should keep confirm disabled when typed text does not match requirement', async () => {
    const wrapper = mountDialog({ requireTyped: 'main' })
    const confirm = wrapper.get('[data-testid="test-confirm-confirm"]')
    expect(confirm.attributes('disabled')).toBeDefined()

    await wrapper.get('[data-testid="test-confirm-input"]').setValue('wrong')
    await nextTick()
    expect(confirm.attributes('disabled')).toBeDefined()
    await confirm.trigger('click')
    expect(wrapper.emitted('confirm')).toBeUndefined()
  })

  it('should enable confirm and emit when typed text matches requirement', async () => {
    const wrapper = mountDialog({ requireTyped: 'main' })
    await wrapper.get('[data-testid="test-confirm-input"]').setValue('main')
    await nextTick()
    const confirm = wrapper.get('[data-testid="test-confirm-confirm"]')
    expect(confirm.attributes('disabled')).toBeUndefined()
    await confirm.trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)
  })
})
