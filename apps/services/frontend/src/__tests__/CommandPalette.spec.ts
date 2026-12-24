// Validates: REQ-FR-ui.experience.command-palette
// Validates: US-a11y.search.fulltext-keyboard
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import CommandPalette from '@/components/organisms/CommandPalette.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const push = vi.fn()

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({ push }),
    useRoute: () => ({ params: { id: 'ont-1' }, query: {} })
  }
})

vi.mock('@/api/search', () => ({
  searchGlobal: vi.fn()
}))

function delay(ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms)
  })
}

describe('CommandPalette', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useCommandPalette().resetCommandPalette()
  })

  afterEach(() => {
    useCommandPalette().resetCommandPalette()
    document.body.innerHTML = ''
  })

  it('should open with focus in input and show local actions', async () => {
    // given: palette component mounted
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()

    // when: palette is opened
    palette.openPalette()
    await nextTick()
    await nextTick()

    // then: input is focused and commands are listed
    expect(wrapper.find('[data-testid="command-palette"]').exists()).toBe(true)
    expect(document.activeElement).toBe(
      wrapper.get('[data-testid="command-palette-input"]').element
    )
    expect(wrapper.find('[data-testid="command-palette-option-command-new-class"]').exists()).toBe(
      true
    )
    expect(
      wrapper.find('[data-testid="command-palette-option-command-run-validation"]').exists()
    ).toBe(true)
  })

  it('should pass parsed qualifiers to scoped search and render results', async () => {
    // given: search API returns one entity
    const { searchGlobal } = await import('@/api/search')
    vi.mocked(searchGlobal).mockResolvedValue({
      items: [
        {
          id: 'class-product',
          type: 'class',
          label: 'Product',
          subtitle: 'Class',
          iri: 'http://vedo.app/Product',
          route: '/project/ont-1/workspace?entity=class-product'
        }
      ],
      total: 1
    })
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()

    // when: query includes qualifiers and a scope is selected
    palette.openPalette()
    palette.setScope('entities')
    palette.setQuery('Product is:open author:alice branch:main')
    await delay(160)
    await flushPromises()

    // then: API receives parsed text + qualifiers and result is rendered
    expect(searchGlobal).toHaveBeenCalledWith(
      'Product',
      expect.objectContaining({
        scope: 'entities',
        isOpen: true,
        author: 'alice',
        branch: 'main'
      })
    )
    expect(wrapper.find('[data-testid="command-palette-option-class-product"]').exists()).toBe(true)
  })

  it('should navigate with arrow keys and Enter and close palette', async () => {
    // given: one search result
    const { searchGlobal } = await import('@/api/search')
    vi.mocked(searchGlobal).mockResolvedValue({
      items: [
        {
          id: 'class-product',
          type: 'class',
          label: 'Product',
          subtitle: 'Class',
          route: '/project/ont-1/workspace?entity=class-product'
        }
      ],
      total: 1
    })
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()
    palette.openPalette()
    palette.setQuery('Product')
    await delay(160)
    await flushPromises()

    // when: Enter is pressed on active result
    const input = wrapper.get('[data-testid="command-palette-input"]')
    await input.trigger('keydown', { key: 'Enter' })

    // then: route is pushed and palette closes
    expect(push).toHaveBeenCalledWith('/project/ont-1/workspace?entity=class-product')
    expect(palette.isOpen.value).toBe(false)
  })

  it('should execute a local command from the palette', async () => {
    // given: palette open with command scope
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()
    palette.openPalette()
    palette.setScope('commands')
    palette.setQuery('validation')
    await delay(160)
    await flushPromises()

    // when: matching command is activated
    await wrapper.get('[data-testid="command-palette-input"]').trigger('keydown', { key: 'Enter' })

    // then: validation route is opened
    expect(push).toHaveBeenCalledWith('/project/ont-1/validation')
  })

  it('should close on Escape and return focus to the previously focused element', async () => {
    // given: trigger button focused and palette open
    const trigger = document.createElement('button')
    trigger.textContent = 'Open palette'
    document.body.appendChild(trigger)
    trigger.focus()
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()
    palette.openPalette()
    await nextTick()
    await nextTick()
    const input = wrapper.get('[data-testid="command-palette-input"]')
    expect(document.activeElement).toBe(input.element)

    // when: Escape is pressed
    await input.trigger('keydown', { key: 'Escape' })
    await nextTick()

    // then: palette closes and focus returns to trigger
    expect(palette.isOpen.value).toBe(false)
    expect(document.activeElement).toBe(trigger)
    wrapper.unmount()
  })

  it('should show empty state when search returns no results', async () => {
    // given: search returns empty
    const { searchGlobal } = await import('@/api/search')
    vi.mocked(searchGlobal).mockResolvedValue({ items: [], total: 0 })
    const wrapper = mountWithProviders(CommandPalette, {
      attachTo: document.body
    })
    const palette = useCommandPalette()
    palette.openPalette()
    palette.setQuery('zzzz-no-match')
    await delay(160)
    await flushPromises()

    // then: empty state is rendered
    expect(wrapper.find('[data-testid="command-palette-empty"]').exists()).toBe(true)
  })
})
