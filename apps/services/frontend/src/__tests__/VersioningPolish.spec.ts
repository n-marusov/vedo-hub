// Validates: REQ-FR-ui.experience.semantic-diff-review
// Validates: REQ-FR-ui.experience.revision-context
// Validates: REQ-FR-api.contract.rest-versioning
// Validates: ADR-DES.UI.merge-request-review-ui-strategy
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import SemanticDiffView from '@/components/organisms/SemanticDiffView.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, listCommitsMock, listBranchesMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'ontology-versioning',
    path: '/project/p1/versioning/commits',
    params: { id: 'p1', view: 'commits' } as Record<string, string>,
    query: {} as Record<string, string>
  },
  listCommitsMock: vi.fn(),
  listBranchesMock: vi.fn()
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

vi.mock('@/api/versioning', () => ({
  listCommits: listCommitsMock,
  listBranches: listBranchesMock,
  listTags: vi.fn().mockResolvedValue([]),
  compareRevisions: vi.fn().mockResolvedValue({ changes: [], additions: 0, deletions: 0 })
}))

vi.mock('@/api/merge-requests', () => ({
  listMergeRequests: vi.fn().mockResolvedValue([])
}))

vi.mock('@/api/org', () => ({
  getProject: vi.fn().mockResolvedValue({ id: 'p1', name: 'Atlas', slug: 'atlas' })
}))

describe('Versioning polish', () => {
  beforeEach(() => {
    listCommitsMock.mockReset()
    listBranchesMock.mockReset()
    routeStateRaw.params = { id: 'p1', view: 'commits' }
    routeStateRaw.path = '/project/p1/versioning/commits'
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should display branch name instead of branch UUID in commit history', async () => {
    listBranchesMock.mockResolvedValue({
      items: [
        { id: 'branch-uuid-1', name: 'main', isProtected: true, headCommitId: 'abc' },
        { id: 'branch-uuid-2', name: 'feature', isProtected: false, headCommitId: 'def' }
      ],
      total: 2
    })
    listCommitsMock.mockResolvedValue({
      items: [
        {
          id: 'abc1234',
          message: 'Initial commit',
          authorName: 'Alice',
          createdAt: '2026-12-01T10:00:00Z',
          branchId: 'branch-uuid-1'
        }
      ],
      total: 1
    })
    const VersioningPage = (await import('@/pages/VersioningPage.vue')).default
    const wrapper = mountWithProviders(VersioningPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const text = wrapper.text()
    expect(text).toContain('main')
    expect(text).not.toContain('branch-uuid-1')
    wrapper.unmount()
  })

  it('should keep filter gaps consistent when filters render', async () => {
    listBranchesMock.mockResolvedValue({ items: [], total: 0 })
    listCommitsMock.mockResolvedValue({
      items: [
        {
          id: 'abc1234',
          message: 'Commit',
          authorName: 'Alice',
          createdAt: '2026-12-01T10:00:00Z',
          branchId: ''
        }
      ],
      total: 1
    })
    const VersioningPage = (await import('@/pages/VersioningPage.vue')).default
    const wrapper = mountWithProviders(VersioningPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const filterRow = wrapper.get('.filter-row')
    expect(filterRow.findAll('.filter-box').length).toBe(3)
    expect(filterRow.find('.filter-box--wide').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should disable create-merge-request action when compare base or target is empty', () => {
    const wrapper = mountWithProviders(SemanticDiffView, {
      props: { changes: [], baseRef: '', targetRef: 'main', showCreateMr: true }
    })
    const button = wrapper.get('[data-testid="diff-create-mr"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBeTruthy()
    button.trigger('click')
    expect(wrapper.emitted('create-mr')).toBeFalsy()
    wrapper.unmount()
  })

  it('should disable create-merge-request action when there are no changes', () => {
    const wrapper = mountWithProviders(SemanticDiffView, {
      props: { changes: [], baseRef: 'main', targetRef: 'feature', showCreateMr: true }
    })
    const button = wrapper.get('[data-testid="diff-create-mr"]')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('title')).toBeTruthy()
    wrapper.unmount()
  })
})
