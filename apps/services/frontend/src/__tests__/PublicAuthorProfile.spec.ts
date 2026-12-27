// Validates: REQ-FR-ui.experience.public-landing
// Validates: US-social.profiles.view-author-profile
// Validates: US-social.sponsorship.sponsor-author
// Validates: ADR-DES.SECURITY.public-ontology-access
// Validates: REQ-NFR-ui.usability.public-landing-accessibility
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import SponsorshipPanel from '@/components/organisms/SponsorshipPanel.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, getPublicProfileMock, listPublicOntologiesMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'author-profile',
    path: '/authors/alice',
    params: { handle: 'alice' } as Record<string, string>,
    query: {} as Record<string, string>
  },
  getPublicProfileMock: vi.fn(),
  listPublicOntologiesMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      isReady: vi.fn().mockResolvedValue(undefined)
    })
  }
})

vi.mock('@/api/social', () => ({
  getPublicProfile: getPublicProfileMock,
  listPublicOntologies: listPublicOntologiesMock,
  listSponsorshipTiers: vi.fn().mockResolvedValue([]),
  createSponsorship: vi.fn()
}))

vi.mock('@/api/dashboard', () => ({ getDashboard: vi.fn().mockRejectedValue(new Error('x')) }))
vi.mock('@/api/inbox', () => ({
  getInboxCounters: vi.fn().mockResolvedValue({ unread: 0, reviewRequested: 0 })
}))
vi.mock('@/api/comments', () => ({ getCommentCount: vi.fn().mockResolvedValue(0) }))
vi.mock('@/api/versioning', () => ({ getCommitCount: vi.fn().mockResolvedValue(0) }))
vi.mock('@/api/deployments', () => ({ getDeploymentCount: vi.fn().mockResolvedValue(0) }))
vi.mock('@/api/org', () => ({
  listGroups: vi.fn().mockResolvedValue([]),
  listProjects: vi.fn().mockResolvedValue({ items: [], total: 0 })
}))
vi.mock('@/api/merge-requests', () => ({ listMergeRequests: vi.fn().mockResolvedValue([]) }))

vi.mock('@/composables/usePublicOntology', async () => {
  const { ref } = await import('vue')
  const state = {
    loading: ref(false),
    error: ref<string | null>('failed'),
    metadata: ref<Record<string, unknown> | null>(null),
    classTree: ref([]),
    properties: ref([]),
    selectedClassId: ref<string | null>(null),
    selectClass: vi.fn(),
    reload: vi.fn()
  }
  return { usePublicOntology: () => state, __publicState: state }
})

describe('Public author profile and public ontology', () => {
  beforeEach(() => {
    routeStateRaw.name = 'author-profile'
    routeStateRaw.path = '/authors/alice'
    routeStateRaw.params = { handle: 'alice' }
    getPublicProfileMock.mockReset()
    listPublicOntologiesMock.mockReset()
    getPublicProfileMock.mockResolvedValue({
      handle: 'alice',
      display_name: 'Alice Smith',
      bio: 'Ontologist',
      avatar_url: '',
      rating: '4.9',
      fork_count: 2,
      contribution_count: 10
    })
    listPublicOntologiesMock.mockResolvedValue([
      {
        id: 'proj-atlas',
        project_id: 'proj-atlas',
        ontology_id: 'ont-atlas',
        name: 'Atlas',
        description: 'Knowledge graph',
        visibility: 'public',
        release_count: 1
      }
    ])
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should render author profile without workspace shell when route is public', async () => {
    const App = (await import('@/App.vue')).default
    const wrapper = mountWithProviders(App)
    await waitForQuery()
    await nextTick()

    expect(wrapper.find('.shell-sidebar').exists()).toBe(false)
    expect(wrapper.find('.shell-header').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should not link public author breadcrumb to authenticated dashboard', async () => {
    const AuthorProfilePage = (await import('@/pages/AuthorProfilePage.vue')).default
    const wrapper = mountWithProviders(AuthorProfilePage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    expect(wrapper.find('a[href="/dashboard/home"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Workspace')
    wrapper.unmount()
  })

  it('should separate ontology name and description in author profile', async () => {
    const AuthorProfilePage = (await import('@/pages/AuthorProfilePage.vue')).default
    const wrapper = mountWithProviders(AuthorProfilePage, {
      global: { stubs: { 'router-link': false } }
    })
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const name = wrapper.get('.profile-page__onto-name')
    const description = wrapper.get('.profile-page__onto-desc')
    expect(name.text()).toBe('Atlas')
    expect(description.text()).toBe('Knowledge graph')
    expect(name.element).not.toBe(description.element)
    expect(name.attributes('href')).toMatch(/\/project\/proj-atlas\/overview$/)
    wrapper.unmount()
  })

  it('should show one public ontology title in error state', async () => {
    const PublicOntologyPage = (await import('@/pages/PublicOntologyPage.vue')).default
    const wrapper = mountWithProviders(PublicOntologyPage)
    await nextTick()

    const headings = wrapper.findAll('h1')
    expect(headings.length).toBe(1)
    expect(headings[0].text()).toBe('Public Ontology')
    expect(wrapper.find('.public-center').exists()).toBe(false)
    expect(wrapper.find('.public-banner').exists()).toBe(false)
    wrapper.unmount()
  })

  it('should use accessible radio controls with a default tier for sponsorship', async () => {
    const wrapper = mountWithProviders(SponsorshipPanel, {
      props: {
        authorName: 'Alice',
        tiers: [
          { id: 'small', label: 'Coffee', amount: '$3' },
          { id: 'large', label: 'Lunch', amount: '$10' }
        ]
      }
    })
    await nextTick()
    const radios = wrapper.findAll('input[type="radio"]')
    expect(radios.length).toBe(2)
    expect((radios[0].element as HTMLInputElement).checked).toBe(true)
    expect(wrapper.find('[data-testid="sponsorship-tier-small"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
