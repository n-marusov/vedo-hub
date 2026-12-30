// Validates: REQ-FR-ui.experience.tooltips
import TooltipLayer from '@/components/ui-kit/TooltipLayer.vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'

const Host = defineComponent({
  components: { TooltipLayer },
  template: `
    <div>
      <div class="workspace-page">
        <button id="text-btn" type="button">Save changes</button>
        <button id="icon-btn" type="button" aria-label="Close panel"><span aria-hidden="true">x</span></button>
        <button id="title-btn" type="button" title="Native title">T</button>
        <button id="explicit-btn" type="button" data-tooltip="Create class" aria-label="Plus">+</button>
        <input id="field" aria-label="Search classes" />
        <button id="disabled-btn" type="button" aria-label="Commit changes" disabled>Commit</button>
        <button id="described-btn" type="button" aria-describedby="existing-tip">Info</button>
        <span id="existing-tip" role="tooltip">Existing hint</span>
      </div>
      <button id="outside-btn" type="button" data-tooltip="Open global action">Outside editor</button>
      <button id="optout-btn" type="button" data-tooltip-disabled>No tooltip</button>
      <TooltipLayer />
    </div>
  `
})

async function hover(element: Element): Promise<void> {
  element.dispatchEvent(new Event('pointerover', { bubbles: true }))
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

function tooltip(): HTMLElement | null {
  return document.body.querySelector('.editor-tooltip')
}

describe('TooltipLayer', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
    Reflect.deleteProperty(document, 'elementFromPoint')
    document.body.innerHTML = ''
  })

  it('shows a tooltip for a text control after hover delay', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })

    await hover(wrapper.get('#text-btn').element)
    expect(tooltip()?.getAttribute('role')).toBe('tooltip')
    expect(tooltip()?.textContent?.trim()).toBe('Save changes')

    wrapper.unmount()
  })

  it('prefers data-tooltip, then title, then aria-label', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })

    await hover(wrapper.get('#explicit-btn').element)
    expect(tooltip()?.textContent?.trim()).toBe('Create class')

    await hover(wrapper.get('#icon-btn').element)
    expect(tooltip()?.textContent?.trim()).toBe('Close panel')

    const titleButton = wrapper.get('#title-btn').element
    await hover(titleButton)
    expect(tooltip()?.textContent?.trim()).toBe('Native title')
    // Native title is suppressed while the styled tooltip is visible.
    expect(titleButton.hasAttribute('title')).toBe(false)

    await hover(wrapper.get('#outside-btn').element)
    expect(tooltip()?.textContent?.trim()).toBe('Open global action')
    expect(titleButton.getAttribute('title')).toBe('Native title')

    wrapper.unmount()
  })

  it('shows tooltips on keyboard focus, associates them via aria-describedby, and hides on Escape', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })
    const field = wrapper.get('#field').element

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    ;(field as HTMLElement).focus()
    await nextTick()

    expect(tooltip()?.textContent?.trim()).toBe('Search classes')
    expect(field.getAttribute('aria-describedby')).toContain('editor-tooltip-')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    expect(tooltip()).toBeNull()
    expect(field.hasAttribute('aria-describedby')).toBe(false)

    wrapper.unmount()
  })

  it('works across the app, respects data-tooltip-disabled, and skips controls with an existing tooltip', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })

    await hover(wrapper.get('#outside-btn').element)
    expect(tooltip()?.textContent?.trim()).toBe('Open global action')

    await hover(wrapper.get('#optout-btn').element)
    expect(tooltip()).toBeNull()

    await hover(wrapper.get('#described-btn').element)
    expect(tooltip()).toBeNull()

    wrapper.unmount()
  })

  it('resolves disabled controls through elementFromPoint', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })
    const disabledButton = wrapper.get('#disabled-btn').element
    Object.defineProperty(document, 'elementFromPoint', {
      configurable: true,
      value: vi.fn().mockReturnValue(disabledButton)
    })

    document.dispatchEvent(
      new MouseEvent('pointermove', { bubbles: true, clientX: 10, clientY: 10 })
    )
    await vi.advanceTimersByTimeAsync(20)
    await vi.advanceTimersByTimeAsync(300)
    await nextTick()

    expect(tooltip()?.textContent?.trim()).toBe('Commit changes')

    wrapper.unmount()
  })

  it('hides the tooltip on pointerdown', async () => {
    vi.useFakeTimers()
    const wrapper = mount(Host, { attachTo: document.body })

    await hover(wrapper.get('#text-btn').element)
    expect(tooltip()).not.toBeNull()

    document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }))
    await nextTick()
    expect(tooltip()).toBeNull()

    wrapper.unmount()
  })
})
