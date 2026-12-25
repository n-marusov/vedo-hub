// Validates: REQ-FR-ui.experience.release-publishing
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: REQ-NFR-ui.usability.accessibility
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, listReleasesMock, getProjectMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'project-releases',
    path: '/project/p1/releases',
    params: { id: 'p1' } as Record<string, string>,
    query: {} as Record<string, string>
  },
  listReleasesMock: vi.fn(),
  getProjectMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
  }
})

vi.mock('@/api/org', () => ({
  listMembers: vi.fn().mockResolvedValue([]),
  getProject: getProjectMock,
  updateMemberRole: vi.fn(),
  removeMember: vi.fn()
}))

vi.mock('@/api/releases', () => ({
  listReleases: listReleasesMock,
  publishRelease: vi.fn(),
  getReleaseCitation: vi.fn(),
  registerReleaseDoi: vi.fn()
}))

vi.mock('@/api/social', () => ({
  getStarState: vi.fn().mockResolvedValue({ starred: false, count: 0 }),
  starProject: vi.fn(),
  unstarProject: vi.fn()
}))

vi.mock('@/auth/session', () => ({
  getSession: vi.fn(() => ({ userId: 'u-1' })),
  getUserRole: vi.fn(() => 'Owner')
}))

const release = {
  id: 'rel-1',
  tagName: 'v1.0.0',
  name: 'v1.0.0',
  description: 'Initial seeded ontology',
  authorName: '',
  createdAt: '2026-12-22T09:30:00.123456Z',
  commitId: 'a1b2c3d4',
  publicUrl: '/public/p1',
  changelog: []
}

describe('Releases polish', () => {
  beforeEach(() => {
    listReleasesMock.mockReset()
    getProjectMock.mockReset().mockResolvedValue({ id: 'p1', name: 'Atlas' })
    routeStateRaw.params = { id: 'p1' }
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should hide retry button when releases load successfully', async () => {
    listReleasesMock.mockResolvedValue([release])
    const ReleasesPage = (await import('@/pages/ReleasesPage.vue')).default
    const wrapper = mountWithProviders(ReleasesPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    expect(wrapper.find('[data-testid="release-publish-button"]').exists()).toBe(true)
    const retryButtons = wrapper.findAll('button').filter((button) => button.text() === 'Retry')
    expect(retryButtons.length).toBe(0)
    wrapper.unmount()
  })

  it('should format release timestamp with localized date formatter', async () => {
    listReleasesMock.mockResolvedValue([release])
    const ReleasesPage = (await import('@/pages/ReleasesPage.vue')).default
    const wrapper = mountWithProviders(ReleasesPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const text = wrapper.text()
    expect(text).not.toContain('2026-12-22T09:30:00.123456Z')
    expect(text).toContain('2026')
    wrapper.unmount()
  })

  it('should render one card per release id', async () => {
    listReleasesMock.mockResolvedValue([release, { ...release }])
    const ReleasesPage = (await import('@/pages/ReleasesPage.vue')).default
    const wrapper = mountWithProviders(ReleasesPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    expect(wrapper.findAll('.release-item').length).toBe(1)
    wrapper.unmount()
  })

  it('should not show unexplained initial-release chip', async () => {
    listReleasesMock.mockResolvedValue([release])
    const ReleasesPage = (await import('@/pages/ReleasesPage.vue')).default
    const wrapper = mountWithProviders(ReleasesPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const text = wrapper.text()
    expect(text).not.toContain('Initial seeded')
    expect(text).not.toContain('— ·')
    wrapper.unmount()
  })
})
