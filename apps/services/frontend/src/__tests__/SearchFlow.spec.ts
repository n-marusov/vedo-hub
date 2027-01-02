// Validates: REQ-FR-ui.experience.command-palette
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.error-feedback
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import CommandPalette from '@/components/organisms/CommandPalette.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick, reactive } from 'vue'

const { routeStateRaw, replaceMock, pushMock, searchGlobalMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'search',
    path: '/search',
    params: {} as Record<string, string>,
    query: {} as Record<string, string>
  },
  replaceMock: vi.fn(),
  pushMock: vi.fn(),
  searchGlobalMock: vi.fn()
}))

const routeState = reactive(routeStateRaw)

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({
      replace: replaceMock,
      push: pushMock,
      isReady: vi.fn().mockResolvedValue(undefined)
    })
  }
})

vi.mock('@/api/search', () => ({
  searchGlobal: searchGlobalMock
}))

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

const searchResults = {
  items: [
    {
      id: 'proj-1',
      type: 'project' as const,
      label: 'Event Platform',
      subtitle: 'Project',
      route: '/project/proj-1/overview'
    }
  ],
  total: 1
}

describe('Search flow and command palette', () => {
  beforeEach(() => {
    routeState.name = 'search'
    routeState.path = '/search'
    routeState.params = {}
    routeState.query = {}
    replaceMock.mockReset()
    pushMock.mockReset()
    searchGlobalMock.mockReset()
    useCommandPalette().resetCommandPalette()
  })

  afterEach(() => {
    useCommandPalette().resetCommandPalette()
    document.body.innerHTML = ''
  })

  it('should open command palette with query when header search is submitted', async () => {
    routeState.name = 'dashboard-home'
    routeState.path = '/dashboard/home'
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App, { route: '/dashboard/home' })
    await nextTick()
    const input = wrapper.get('.header-search-input')
    await input.setValue('event')
    await input.trigger('keydown', { key: 'Enter' })
    await nextTick()

    const palette = useCommandPalette()
    expect(palette.isOpen.value).toBe(true)
    expect(palette.query.value).toBe('event')
    expect((wrapper.get('.header-search-input').element as HTMLInputElement).value).toBe('')
    wrapper.unmount()
  })

  it('should render results on /search when q is present', async () => {
    searchGlobalMock.mockResolvedValue(searchResults)
    routeState.query = { q: 'event' }
    const SearchPage = (await import('@/pages/SearchPage.vue')).default
    const wrapper = mountWithProviders(SearchPage)
    await nextTick()
    await flushPromises()
    await waitForQuery()

    const inline = wrapper.find('[data-testid="search-inline"]')
    expect(inline.exists()).toBe(true)
    expect(wrapper.text()).toContain('Event Platform')
    expect(searchGlobalMock).toHaveBeenCalledWith('event')
    wrapper.unmount()
  })

  it('should preserve query on failed search and retry', async () => {
    searchGlobalMock.mockRejectedValueOnce(new Error('search failed'))
    searchGlobalMock.mockResolvedValueOnce(searchResults)
    routeState.query = { q: 'event' }
    const SearchPage = (await import('@/pages/SearchPage.vue')).default
    const wrapper = mountWithProviders(SearchPage)
    await nextTick()
    await flushPromises()
    await waitForQuery()

    expect(wrapper.find('[data-testid="search-inline-error"]').exists()).toBe(true)
    expect(
      (wrapper.get('[data-testid="search-inline-input"]').element as HTMLInputElement).value
    ).toBe('event')
    await wrapper.get('[data-testid="search-inline-retry"]').trigger('click')
    await flushPromises()
    await waitForQuery()
    expect(wrapper.text()).toContain('Event Platform')
    wrapper.unmount()
  })

  it('should keep desktop and mobile search entry points behaviorally identical', async () => {
    routeState.name = 'dashboard-home'
    routeState.path = '/dashboard/home'
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App, { route: '/dashboard/home' })
    await nextTick()
    const palette = useCommandPalette()

    await wrapper.get('[data-testid="header-search-trigger"]').trigger('click')
    await nextTick()
    expect(palette.isOpen.value).toBe(true)
    palette.closePalette()
    await nextTick()

    const input = wrapper.get('.header-search-input')
    await input.setValue('event')
    await input.trigger('keydown', { key: 'Enter' })
    await nextTick()
    expect(palette.isOpen.value).toBe(true)
    expect(palette.query.value).toBe('event')
    wrapper.unmount()
  })

  it('should render /search?q= inline without opening the global palette', async () => {
    searchGlobalMock.mockResolvedValue(searchResults)
    routeState.query = { q: 'event' }
    const Host = defineComponent({
      components: { CommandPalette },
      setup() {
        return {}
      },
      template: '<div><CommandPalette /></div>'
    })
    const SearchPage = (await import('@/pages/SearchPage.vue')).default
    const wrapper = mountWithProviders(
      defineComponent({
        components: { Host, SearchPage },
        template: '<div><SearchPage /><Host /></div>'
      }),
      { attachTo: document.body }
    )
    await flushPromises()
    await nextTick()
    const palette = useCommandPalette()
    expect(palette.isOpen.value).toBe(false)
    expect(wrapper.find('[data-testid="search-inline"]').exists()).toBe(true)

    routeState.query = { q: 'alpha' }
    await flushPromises()
    await nextTick()
    expect(palette.isOpen.value).toBe(false)
    expect(wrapper.find('[data-testid="search-inline"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
