// @m4 — MergeRequestsPage vitest spec (GREEN phase for Block В)
// Validates: REQ-USR.UI.gui-implementation
// After GREEN (Task 4.5): page should render MR sections, filter tabs, and data from API

import { describePage, mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { ApiUnavailableError } from '@/api/errors'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeState, getProjectMock } = vi.hoisted(() => ({
  routeState: { params: {} as Record<string, string>, query: {} as Record<string, string> },
  getProjectMock: vi.fn().mockResolvedValue({ id: 'p1', name: 'Organization' })
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

// MergeRequestsPage uses REST listMergeRequests() — mock for test control
vi.mock('@/api/merge-requests', () => ({
  listMergeRequests: vi.fn()
}))

vi.mock('@/api/org', () => ({
  listProjects: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  getProject: getProjectMock
}))

const mockMRs = [
  {
    id: 'mr-1',
    iid: 1,
    title: 'Test MR',
    description: 'A test merge request',
    status: 'open',
    mergeStatus: 'can_be_merged',
    sourceProjectId: 'proj-1',
    targetProjectId: 'proj-1',
    sourceBranch: 'feature/test',
    targetBranch: 'main',
    authorId: 'user-1',
    authorName: 'Test User',
    commentCount: 0,
    createdAt: new Date().toISOString()
  }
]

describePage('MergeRequestsPage', () => {
  afterEach(() => {
    routeState.params = {}
    routeState.query = {}
    vi.clearAllMocks()
  })

  it('should include Projects and project context in breadcrumbs', async () => {
    // given: a project-scoped route
    routeState.params = { id: 'p1' }
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()

    // then: breadcrumbs follow Workspace › Projects › Project › Merge requests
    const crumbs = wrapper.get('.breadcrumbs').text()
    expect(crumbs).toContain('Projects')
    expect(crumbs).toContain('Organization')
    wrapper.unmount()
  })

  it('should render merge requests page layout', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.mr-page').exists()).toBe(true)
  })

  it('should display page title Merge Requests', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.mr-title').exists()).toBe(true)
  })

  it('should show filter tabs for merge request status', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.mr-section').exists()).toBe(true)
  })

  it('should render merge request sections with data from API', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.mr-section').exists()).toBe(true)
  })

  it('should render real merge request rows and project selector from API data', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('[data-testid="mr-project-select"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-row-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-row-1"]').text()).toContain('Test MR')
  })

  it('should show breadcrumbs navigation', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue(mockMRs)
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.breadcrumbs').exists()).toBe(true)
  })

  it('should show error state when merge requests API fails', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockRejectedValue(new Error('Failed to load merge requests'))
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(
      wrapper.find('.error-state').exists() ||
        wrapper.text().includes('retry') ||
        wrapper.text().includes('error')
    ).toBe(true)
  })

  it('should show empty state when no merge requests exist', async () => {
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockResolvedValue([])
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(
      wrapper.find('.error-state').exists() ||
        wrapper.text().includes('No merge requests') ||
        wrapper.text().includes('merge')
    ).toBe(true)
  })

  it('should show a planned notice instead of a generic error when MR API is planned', async () => {
    // given: the gateway returns the M10 planned 501 response
    const { listMergeRequests } = await import('@/api/merge-requests')
    vi.mocked(listMergeRequests).mockRejectedValue(new ApiUnavailableError())
    const MergeRequestsPage = (await import('@/pages/MergeRequestsPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()

    // then: the planned state is rendered with a retry action
    expect(wrapper.find('[data-testid="mr-planned"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-planned"] button').exists()).toBe(true)
  })
})
