// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.design-system-consistency
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import WorkspaceResizeHandle from '@/components/workspace/WorkspaceResizeHandle.vue'
import { describe, expect, it } from 'vitest'

function mountHandle(props: Record<string, unknown> = {}) {
  return mountWithProviders(WorkspaceResizeHandle, {
    props: {
      modelValue: 280,
      min: 200,
      max: 480,
      label: 'Resize class panel',
      ...props
    }
  })
}

describe('WorkspaceResizeHandle', () => {
  it('should expose separator semantics with current value and bounds when mounted', () => {
    // given/when: handle mounts
    const wrapper = mountHandle()
    const handle = wrapper.get('[role="separator"]')
    // then: vertical separator ARIA reflects min/max/current values
    expect(handle.attributes('aria-orientation')).toBe('vertical')
    expect(handle.attributes('aria-valuemin')).toBe('200')
    expect(handle.attributes('aria-valuemax')).toBe('480')
    expect(handle.attributes('aria-valuenow')).toBe('280')
    expect(handle.attributes('aria-label')).toBe('Resize class panel')
    expect(handle.attributes('tabindex')).toBe('0')
  })

  it('should update width on pointer drag and clamp to min/max when dragged beyond bounds', async () => {
    // given: handle mounted
    const wrapper = mountHandle()
    const handle = wrapper.get('[role="separator"]')
    // when: pointer drags 80 px right
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }))
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 180 }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 180 }))
    // then: width updates and resize event is emitted
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([360])
    expect(wrapper.emitted('resize')?.[0]).toEqual([{ width: 360, input: 'pointer' }])

    // when: drag exceeds the maximum bound
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }))
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 400 }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 400 }))
    // then: value is clamped to 480
    expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([480])
  })

  it('should adjust width by 16 px and support Home/End when keyboard is used', async () => {
    // given: handle mounted
    const wrapper = mountHandle()
    const handle = wrapper.get('[role="separator"]')
    // when: ArrowRight, ArrowLeft, Home and End are pressed
    await handle.trigger('keydown', { key: 'ArrowRight' })
    await handle.trigger('keydown', { key: 'ArrowLeft' })
    await handle.trigger('keydown', { key: 'Home' })
    await handle.trigger('keydown', { key: 'End' })
    // then: widths update by step and clamp to bounds
    expect(wrapper.emitted('update:modelValue')).toEqual([[296], [264], [200], [480]])
    expect(
      wrapper
        .emitted('resize')
        ?.every(([payload]) => (payload as { input: string }).input === 'keyboard')
    ).toBe(true)
  })

  it('should invert drag direction when configured for the right inspector', () => {
    // given: inverted handle at 340 px
    const wrapper = mountHandle({ modelValue: 340, invert: true })
    const handle = wrapper.get('[role="separator"]')
    // when: pointer drags 60 px left
    handle.element.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 200 }))
    window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 140 }))
    window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 140 }))
    // then: inspector width grows by 60 px
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([400])
  })

  it('should emit reset when double-clicked', async () => {
    // given: handle mounted
    const wrapper = mountHandle()
    // when: double click occurs
    await wrapper.get('[role="separator"]').trigger('dblclick')
    // then: reset event is emitted
    expect(wrapper.emitted('reset')).toBeTruthy()
  })
})
