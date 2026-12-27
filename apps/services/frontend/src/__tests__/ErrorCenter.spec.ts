// Validates: specs/known-issues.md KI-070
// Validates: REQ-NFR-ui.usability.error-feedback
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ErrorCenter from '@/components/ui-kit/ErrorCenter.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const TeleportStub = { template: '<div><slot /></div>' }

describe('ErrorCenter', () => {
  afterEach(() => {
    useErrorPresentation().clearAll()
  })

  it('should not render when there are no presented errors', () => {
    const wrapper = mountWithProviders(ErrorCenter, {
      global: { stubs: { Teleport: TeleportStub } }
    })
    expect(wrapper.find('[data-testid="ui-kit-error-center"]').exists()).toBe(false)
  })

  it('should render code and mapped message for presented errors and allow dismiss', async () => {
    const store = useErrorPresentation()
    store.addError('CONFLICT', 'Conflict message')
    const wrapper = mountWithProviders(ErrorCenter, {
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    const item = wrapper.get('[data-testid="ui-kit-error-center-item"]')
    expect(item.attributes('role')).toBe('alert')
    expect(item.text()).toContain('CONFLICT')
    expect(item.text()).toContain('Conflict message')
    await wrapper.get('[data-testid="ui-kit-error-center-dismiss"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="ui-kit-error-center"]').exists()).toBe(false)
  })

  it('should render warnings with status role and clear all presented errors', async () => {
    const store = useErrorPresentation()
    store.addWarning('Partial source unavailable')
    store.addError('SERVER', 'Server failure')
    const wrapper = mountWithProviders(ErrorCenter, {
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    const items = wrapper.findAll('[data-testid="ui-kit-error-center-item"]')
    expect(items).toHaveLength(2)
    expect(items[0]?.attributes('role')).toBe('status')
    await wrapper.get('[data-testid="ui-kit-error-center-clear"]').trigger('click')
    await nextTick()
    expect(store.hasErrors.value).toBe(false)
    expect(wrapper.find('[data-testid="ui-kit-error-center"]').exists()).toBe(false)
  })

  it('should not render internal details in the global error center', async () => {
    const store = useErrorPresentation()
    store.addError('SERVER', 'Mapped message', 'raw stack trace secret')
    const wrapper = mountWithProviders(ErrorCenter, {
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    expect(wrapper.text()).not.toContain('raw stack trace secret')
  })
})
