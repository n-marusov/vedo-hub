// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-NFR-ui.usability.accessibility
import DropdownMenu from '@/components/ui-kit/DropdownMenu.vue'
import { type VueWrapper, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const items = [
  { id: 'new-project', label: 'New project' },
  { id: 'disabled-action', label: 'Unavailable', disabled: true },
  { id: 'new-group', label: 'New group' }
]

function mountMenu() {
  return mount(DropdownMenu, {
    props: { items, label: 'Create' },
    slots: {
      trigger: `<template #trigger="{ attrs }">
        <button type="button" class="menu-trigger" v-bind="attrs">Create</button>
      </template>`
    },
    attachTo: document.body
  })
}

async function openWithKeyboard(wrapper: VueWrapper) {
  await wrapper.get('.menu-trigger').trigger('keydown', { key: 'ArrowDown' })
  await nextTick()
  await nextTick()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('DropdownMenu', () => {
  it('should expose menu button aria attributes when closed and opened', async () => {
    // given: a closed dropdown menu
    const wrapper = mountMenu()
    const trigger = wrapper.get('.menu-trigger')

    // then: the closed trigger advertises a menu popup
    expect(trigger.attributes('aria-haspopup')).toBe('menu')
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.attributes('aria-controls')).toBeUndefined()

    // when: the menu opens via keyboard
    await openWithKeyboard(wrapper)

    // then: the trigger references the rendered menu list
    const menu = wrapper.get('[role="menu"]')
    expect(trigger.attributes('aria-expanded')).toBe('true')
    expect(trigger.attributes('aria-controls')).toBe(menu.attributes('id'))
    wrapper.unmount()
  })

  it('should focus the first enabled item when opened with ArrowDown', async () => {
    // given: a menu whose first item is enabled
    const wrapper = mountMenu()

    // when: ArrowDown opens the menu
    await openWithKeyboard(wrapper)

    // then: focus lands on the first enabled menuitem
    expect(document.activeElement?.textContent?.trim()).toBe('New project')
    wrapper.unmount()
  })

  it('should skip disabled items when navigating with ArrowDown', async () => {
    // given: an open menu with a disabled middle item
    const wrapper = mountMenu()
    await openWithKeyboard(wrapper)

    // when: ArrowDown moves past the disabled item
    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'ArrowDown' })
    await nextTick()

    // then: focus goes to the next enabled item
    expect(document.activeElement?.textContent?.trim()).toBe('New group')
    wrapper.unmount()
  })

  it('should close and return focus to the trigger when Escape is pressed', async () => {
    // given: an open menu with focus inside
    const wrapper = mountMenu()
    await openWithKeyboard(wrapper)

    // when: Escape is pressed
    await wrapper.get('[role="menu"]').trigger('keydown', { key: 'Escape' })
    await nextTick()
    await nextTick()

    // then: the menu closes and focus returns to the trigger
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.emitted('close')?.[0]).toEqual(['escape'])
    expect(document.activeElement).toBe(wrapper.get('.menu-trigger').element)
    wrapper.unmount()
  })

  it('should emit select and close when an item is activated', async () => {
    // given: an open menu
    const wrapper = mountMenu()
    await openWithKeyboard(wrapper)

    // when: an item is clicked
    await wrapper.get('[role="menu"]').findAll('[role="menuitem"]')[0].trigger('click')
    await nextTick()

    // then: the selected item is emitted and the menu closes
    expect(wrapper.emitted('select')?.[0]?.[0]).toEqual(items[0])
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should close when a pointerdown occurs outside the menu', async () => {
    // given: an open menu
    const wrapper = mountMenu()
    await openWithKeyboard(wrapper)

    // when: the user clicks outside the component
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))

    // then: the menu closes without stealing focus
    await nextTick()
    expect(wrapper.find('[role="menu"]').exists()).toBe(false)
    expect(wrapper.emitted('close')?.[0]).toEqual(['outside'])
    wrapper.unmount()
  })
})
