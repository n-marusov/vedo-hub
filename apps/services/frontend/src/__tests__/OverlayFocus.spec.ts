// Validates: REQ-FR-ui.experience.command-palette
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: ADR-DES.UI.navigation-state-strategy
// Validates: ADR-DES.UI.wcag-accessibility-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import MobileNavDrawer from '@/components/layout/MobileNavDrawer.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, ref } from 'vue'

vi.mock('@/api/dashboard', () => ({
  getDashboard: vi.fn().mockRejectedValue(new Error('Dashboard unavailable'))
}))
vi.mock('@/api/inbox', () => ({
  getInboxCounters: vi.fn().mockRejectedValue(new Error('Inbox unavailable'))
}))
vi.mock('@/api/comments', () => ({
  getCommentCount: vi.fn().mockRejectedValue(new Error('Comments unavailable'))
}))
vi.mock('@/api/versioning', () => ({
  getCommitCount: vi.fn().mockRejectedValue(new Error('Versioning unavailable'))
}))
vi.mock('@/api/deployments', () => ({
  getDeploymentCount: vi.fn().mockRejectedValue(new Error('Deployments unavailable'))
}))
vi.mock('@/api/org', () => ({
  listGroups: vi.fn().mockResolvedValue([]),
  listProjects: vi.fn().mockResolvedValue({ items: [], total: 0 })
}))
vi.mock('@/api/merge-requests', () => ({
  listMergeRequests: vi.fn().mockResolvedValue([])
}))

describe('Overlay scrim and focus contract', () => {
  afterEach(() => {
    useCommandPalette().resetCommandPalette()
    document.body.innerHTML = ''
  })

  it('should cover the topbar when command palette opens', async () => {
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App, { attachTo: document.body })
    await nextTick()

    useCommandPalette().openPalette()
    await nextTick()
    await nextTick()

    const shell = wrapper.find('.shell')
    expect(shell.exists()).toBe(true)
    expect(shell.attributes('inert')).toBeDefined()
    expect(wrapper.find('[data-testid="command-palette-overlay"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should trap focus inside mobile drawer and restore trigger focus on close', async () => {
    const items = [
      {
        key: 'nav.home',
        label: 'Home',
        icon: 'span',
        to: '/dashboard/home',
        matches: ['/dashboard/home']
      }
    ]
    const Host = defineComponent({
      components: { MobileNavDrawer },
      setup() {
        const open = ref(false)
        const trigger = ref<HTMLButtonElement | null>(null)
        return { open, trigger, items }
      },
      template:
        '<div><button ref="trigger" class="trigger" @click="open = true">Open</button>' +
        '<MobileNavDrawer :open="open" :items="items" @close="open = false" /></div>'
    })
    const wrapper = mountWithProviders(Host, { attachTo: document.body })
    const trigger = wrapper.get('.trigger')
    ;(trigger.element as HTMLElement).focus()
    await trigger.trigger('click')
    await nextTick()
    await nextTick()

    const drawer = document.body.querySelector('#mobile-nav-drawer') as HTMLElement
    expect(drawer).not.toBeNull()
    expect(drawer.contains(document.activeElement)).toBe(true)

    const focusable = drawer.querySelectorAll<HTMLElement>('button:not([disabled]), a[href]')
    const last = focusable[focusable.length - 1]
    last.focus()
    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }))
    expect(drawer.contains(document.activeElement)).toBe(true)

    drawer.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await nextTick()
    await nextTick()
    expect(document.activeElement).toBe(trigger.element)
    wrapper.unmount()
  })

  it('should not leave a focus ring on search trigger after palette close', async () => {
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App, { attachTo: document.body })
    await nextTick()
    const searchInput = wrapper.get('.header-search-input').element as HTMLInputElement
    searchInput.focus()
    expect(document.activeElement).toBe(searchInput)

    useCommandPalette().openPalette()
    await nextTick()
    await nextTick()
    useCommandPalette().closePalette()
    await nextTick()
    await nextTick()

    expect(document.activeElement).not.toBe(searchInput)
    wrapper.unmount()
  })
})
