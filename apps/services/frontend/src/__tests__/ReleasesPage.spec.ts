// Validates: REQ-FR-ui.experience.release-publishing
// Validates: UC-io.publish.publish-ontology-snapshot
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const routeState = vi.hoisted(() => ({
  query: {} as Record<string, string>
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useRoute: () => ({ params: { id: 'ont-1' }, query: routeState.query })
  }
})

vi.mock('@/api/releases', () => ({
  listReleases: vi.fn(),
  publishRelease: vi.fn()
}))

vi.mock('@/api/org', () => ({ listMembers: vi.fn() }))
vi.mock('@/auth/session', () => ({
  getSession: vi.fn(() => ({ userId: 'u-1' })),
  getUserRole: vi.fn(() => 'Owner')
}))

const releases = [
  {
    id: 'rel-1',
    tagName: 'v1.0.0',
    name: 'v1.0.0',
    description: 'Initial release',
    authorName: 'Alice Smith',
    createdAt: '2026-12-22T09:30:00Z',
    commitId: 'a1b2c3d4',
    publicUrl: '/public/ont-1',
    changelog: ['Add Product class']
  },
  {
    id: 'rel-0',
    tagName: 'v0.9.0',
    name: 'v0.9.0',
    description: 'Preview',
    authorName: 'Alice Smith',
    createdAt: '2026-12-01T09:30:00Z',
    commitId: '00000000',
    publicUrl: '/public/ont-1/v0.9.0',
    changelog: []
  }
]

describe('ReleasesPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    localStorage.clear()
    routeState.query = {}
    const api = await import('@/api/releases')
    vi.mocked(api.listReleases).mockResolvedValue(releases)
    vi.mocked(api.publishRelease).mockResolvedValue({
      id: 'rel-2',
      tagName: 'v1.1.0',
      name: 'v1.1.0',
      description: null,
      authorName: 'Alice Smith',
      createdAt: '2026-12-22T11:00:00Z',
      commitId: 'bbbbbbbb',
      publicUrl: '/public/ont-1/v1.1.0',
      changelog: []
    })
    const org = await import('@/api/org')
    vi.mocked(org.listMembers).mockResolvedValue([])
    const session = await import('@/auth/session')
    vi.mocked(session.getUserRole).mockReturnValue('Owner')
  })

  async function renderPage() {
    const ReleasesPage = (await import('@/pages/ReleasesPage.vue')).default
    const wrapper = mountWithProviders(ReleasesPage, {
      global: {
        stubs: {
          Teleport: { template: '<div><slot /></div>' },
          'router-link': { template: '<a><slot /></a>' }
        }
      }
    })
    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('should render releases with tag, changelog, public link, and diff link', async () => {
    // given/when: releases page loads
    const wrapper = await renderPage()

    // then: release data and actions are present
    expect(wrapper.get('[data-testid="releases-page"]').text()).toContain('v1.0.0')
    expect(wrapper.get('[data-testid="release-item-rel-1"]').text()).toContain('Add Product class')
    expect(
      wrapper
        .get('[data-testid="release-item-rel-1"] [data-testid="release-public-link"]')
        .attributes('href')
    ).toBe('/public/ont-1')
    expect(
      wrapper.find('[data-testid="release-item-rel-1"] [data-testid="release-diff-link"]').exists()
    ).toBe(true)
  })

  it('should open the publish dialog when navigated from Workspace with publish=1', async () => {
    // given: Workspace navigates to /project/:id/releases?publish=1
    routeState.query = { publish: '1' }

    // when: the releases page mounts
    const wrapper = await renderPage()

    // then: the publish dialog is open without an extra click
    expect(wrapper.find('[data-testid="publish-dialog"]').exists()).toBe(true)
  })

  it('should publish a release from the dialog and prepend it to the list', async () => {
    // given: releases page loaded
    const wrapper = await renderPage()

    // when: publish dialog is opened and submitted
    await wrapper.get('[data-testid="release-publish-button"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="publish-tag-input"]').setValue('v1.1.0')
    await wrapper.get('[data-testid="publish-submit"]').trigger('click')
    await flushPromises()

    // then: new release appears in the list
    expect(wrapper.find('[data-testid="release-item-rel-2"]').exists()).toBe(true)
  })

  it('should disable publishing for Editor role with explanation', async () => {
    // given: current user is Editor
    const session = await import('@/auth/session')
    vi.mocked(session.getUserRole).mockReturnValue('Editor')
    const wrapper = await renderPage()

    // then: publish is disabled and explanation is visible
    expect(
      wrapper.get('[data-testid="release-publish-button"]').attributes('disabled')
    ).toBeDefined()
    expect(wrapper.find('[data-testid="release-role-explanation"]').exists()).toBe(true)
  })

  it('should show unavailable state when releases API is planned', async () => {
    // given: releases endpoint is unavailable
    const { ApiUnavailableError } = await import('@/api/errors')
    const api = await import('@/api/releases')
    vi.mocked(api.listReleases).mockRejectedValue(
      new ApiUnavailableError({ message: 'Releases planned' })
    )

    // when: page loads
    const wrapper = await renderPage()

    // then: unavailable message is shown
    expect(wrapper.text()).toContain('Releases are not available')
  })
})
