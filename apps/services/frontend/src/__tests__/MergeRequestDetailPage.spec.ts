// Validates: REQ-FR-ui.experience.merge-request-detail
// Validates: REQ-FR-ui.experience.merge-request-checks
// Validates: REQ-FR-ui.experience.review-decisions
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => ({ params: { id: 'ont-1', iid: '1' }, query: {} })
  }
})

vi.mock('@/api/merge-requests', () => ({
  getMergeRequest: vi.fn(),
  getMergeRequestDiffs: vi.fn(),
  getMergeRequestChecks: vi.fn(),
  getMergeRequestApprovals: vi.fn(),
  approveMergeRequest: vi.fn(),
  requestChanges: vi.fn(),
  mergeMergeRequest: vi.fn(),
  rerunMergeRequestChecks: vi.fn()
}))

vi.mock('@/api/comments', () => ({
  listMergeRequestComments: vi.fn(),
  createMergeRequestComment: vi.fn(),
  resolveCommentThread: vi.fn(),
  unresolveCommentThread: vi.fn()
}))

vi.mock('@/api/versioning', () => ({
  listCommits: vi.fn()
}))

vi.mock('@/api/validation', () => ({
  getValidationHistory: vi.fn()
}))

vi.mock('@/api/org', () => ({
  listMembers: vi.fn()
}))

vi.mock('@/auth/session', () => ({
  getSession: vi.fn(() => ({ userId: 'u-1' })),
  getUserRole: vi.fn(() => 'Owner')
}))

const TeleportStub = { template: '<div><slot /></div>' }

const baseMr = {
  id: '1',
  iid: 1,
  projectId: 'ont-1',
  title: 'Add compliance module classes',
  description: 'Introduces Compliance class',
  sourceBranch: 'feature/compliance',
  targetBranch: 'main',
  authorName: 'Bob Johnson',
  status: 'opened',
  state: 'opened',
  mergeStatus: 'cannot_be_merged',
  hasConflicts: false,
  createdAt: '2026-12-22T09:30:00Z',
  commentCount: 1,
  requiredApprovals: 1
}

describe('MergeRequestDetailPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const {
      getMergeRequest,
      getMergeRequestDiffs,
      getMergeRequestChecks,
      getMergeRequestApprovals
    } = await import('@/api/merge-requests')
    vi.mocked(getMergeRequest).mockResolvedValue(baseMr)
    vi.mocked(getMergeRequestDiffs).mockResolvedValue([
      {
        entityId: 'class-compliance',
        entityType: 'class',
        entityLabel: 'Compliance',
        changeType: 'added',
        field: 'rdfs:label',
        oldValue: null,
        newValue: 'Compliance'
      }
    ])
    vi.mocked(getMergeRequestChecks).mockResolvedValue([
      {
        id: 'check-shacl',
        name: 'SHACL validation',
        status: 'failed',
        blocking: true,
        message: '1 blocking violation'
      }
    ])
    vi.mocked(getMergeRequestApprovals).mockResolvedValue([])
    const comments = await import('@/api/comments')
    vi.mocked(comments.listMergeRequestComments).mockResolvedValue([
      {
        id: 'note-1',
        author: 'alice',
        authorName: 'Alice Smith',
        text: 'Please check the definition @bob',
        entityId: 'class-compliance',
        entityType: 'class',
        parentCommentId: null,
        createdAt: '2026-12-22T09:40:00Z',
        updatedAt: '2026-12-22T09:40:00Z'
      }
    ])
    const versioning = await import('@/api/versioning')
    vi.mocked(versioning.listCommits).mockResolvedValue({
      items: [],
      total: 0,
      page: 0,
      perPage: 50
    })
    const validation = await import('@/api/validation')
    vi.mocked(validation.getValidationHistory).mockResolvedValue([])
    const org = await import('@/api/org')
    vi.mocked(org.listMembers).mockResolvedValue([])
    const session = await import('@/auth/session')
    vi.mocked(session.getUserRole).mockReturnValue('Owner')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  async function renderPage() {
    const MergeRequestDetailPage = (await import('@/pages/MergeRequestDetailPage.vue')).default
    const wrapper = mountWithProviders(MergeRequestDetailPage, {
      global: { stubs: { Teleport: TeleportStub } }
    })
    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('should render header, tabs, conversation timeline, and sidebar', async () => {
    // given/when: page loads from API
    const wrapper = await renderPage()

    // then: MR detail structure is present
    expect(wrapper.find('[data-testid="mr-detail"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-detail-header"]').text()).toContain(
      'Add compliance module classes'
    )
    expect(wrapper.find('[data-testid="mr-tab-conversation"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-timeline"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="mr-sidebar"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Please check the definition')
  })

  it('should switch between Conversation, Commits, Changes, and Checks tabs', async () => {
    // given: page loaded
    const wrapper = await renderPage()

    // when: Checks tab is selected
    await wrapper.get('[data-testid="mr-tab-checks"]').trigger('click')
    await nextTick()

    // then: ChecksList renders check statuses
    expect(wrapper.find('[data-testid="checks-list"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="mr-check-check-shacl"]').text()).toContain('failed')

    // when: Changes tab is selected
    await wrapper.get('[data-testid="mr-tab-changes"]').trigger('click')
    await flushPromises()

    // then: semantic diff renders
    expect(wrapper.find('[data-testid="semantic-diff"]').exists()).toBe(true)
  })

  it('should block merge on failed checks and enable it after rerun and approval', async () => {
    // given: page loaded with failing blocking check
    const { rerunMergeRequestChecks, approveMergeRequest, mergeMergeRequest } = await import(
      '@/api/merge-requests'
    )
    vi.mocked(rerunMergeRequestChecks).mockResolvedValue([
      {
        id: 'check-shacl',
        name: 'SHACL validation',
        status: 'passed',
        blocking: true,
        message: 'All rules passed'
      }
    ])
    vi.mocked(approveMergeRequest).mockResolvedValue({
      userId: 'u-1',
      userName: 'Alice Smith',
      state: 'approved'
    })
    vi.mocked(mergeMergeRequest).mockResolvedValue({
      ...baseMr,
      state: 'merged',
      status: 'merged',
      mergeStatus: 'merged'
    })
    const wrapper = await renderPage()

    // then: merge is disabled while checks fail
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeDefined()

    // when: checks are rerun
    await wrapper.get('[data-testid="mr-tab-checks"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="mr-rerun-checks"]').trigger('click')
    await flushPromises()

    // then: merge still disabled until approval
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeDefined()

    // when: approval is submitted
    await wrapper.get('[data-testid="mr-approve-button"]').trigger('click')
    await flushPromises()

    // then: merge becomes enabled and calls merge API
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeUndefined()
    await wrapper.get('[data-testid="mr-merge-button"]').trigger('click')
    await nextTick()
    expect(
      wrapper.get('[data-testid="merge-confirm-dialog-confirm"]').attributes('disabled')
    ).toBeDefined()
    await wrapper.get('[data-testid="merge-confirm-dialog-input"]').setValue('merge')
    await wrapper.get('[data-testid="merge-confirm-dialog-confirm"]').trigger('click')
    await flushPromises()
    expect(mergeMergeRequest).toHaveBeenCalledWith('ont-1', 1)
  })

  it('should deny approve and merge for Editor role with an explanation', async () => {
    // given: current user is an Editor
    const session = await import('@/auth/session')
    vi.mocked(session.getUserRole).mockReturnValue('Editor')
    const wrapper = await renderPage()

    // then: actions are disabled and explanation is visible
    expect(wrapper.get('[data-testid="mr-approve-button"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="mr-role-explanation"]').exists()).toBe(true)
  })

  it('should reset stale approval when a new commit is present', async () => {
    // given: approval was recorded for an older head commit
    const { getMergeRequestApprovals, getMergeRequestChecks } = await import('@/api/merge-requests')
    const versioning = await import('@/api/versioning')
    localStorage.setItem('vedo-mr-approval-head-ont-1-1', 'old-head')
    vi.mocked(getMergeRequestChecks).mockResolvedValue([
      {
        id: 'check-shacl',
        name: 'SHACL validation',
        status: 'passed',
        blocking: true
      }
    ])
    vi.mocked(getMergeRequestApprovals).mockResolvedValue([
      { userId: 'u-1', userName: 'Alice Smith', state: 'approved' }
    ])
    vi.mocked(versioning.listCommits).mockResolvedValue({
      items: [
        {
          id: 'new-head',
          branchId: 'feature/compliance',
          parentCommitId: 'old-head',
          message: 'New commit',
          authorId: 'u-2',
          authorName: 'Bob',
          totalChanges: 1,
          createdAt: '2026-12-22T10:00:00Z'
        }
      ],
      total: 1,
      page: 0,
      perPage: 50
    })

    // when: detail page loads with the new head commit
    const wrapper = await renderPage()

    // then: stale approval is reset and merge is blocked
    expect(localStorage.getItem('vedo-mr-approval-head-ont-1-1')).toBeNull()
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="mr-merge-blocked-reason"]').text()).toContain('approval')
  })

  it('should submit requested changes with a comment', async () => {
    // given: maintainer opens MR detail and checks pass
    const { getMergeRequestChecks, requestChanges } = await import('@/api/merge-requests')
    vi.mocked(getMergeRequestChecks).mockResolvedValue([
      {
        id: 'check-shacl',
        name: 'SHACL validation',
        status: 'passed',
        blocking: true
      }
    ])
    vi.mocked(requestChanges).mockResolvedValue({
      userId: 'u-1',
      userName: 'Alice Smith',
      state: 'changes_requested'
    })
    const wrapper = await renderPage()

    // when: request changes dialog is submitted
    await wrapper.get('[data-testid="mr-request-changes-button"]').trigger('click')
    await wrapper.get('[data-testid="review-comment-input"]').setValue('Add a definition')
    await wrapper.get('[data-testid="review-comment-submit"]').trigger('click')
    await flushPromises()

    // then: API receives the comment and merge stays blocked
    expect(requestChanges).toHaveBeenCalledWith('ont-1', 1, 'Add a definition')
    expect(wrapper.get('[data-testid="mr-merge-button"]').attributes('disabled')).toBeDefined()
  })

  it('should show conflict link and open ConflictResolver when conflicts exist', async () => {
    // given: MR detail reports conflicts
    const { getMergeRequest } = await import('@/api/merge-requests')
    vi.mocked(getMergeRequest).mockResolvedValue({
      ...baseMr,
      hasConflicts: true,
      mergeStatus: 'conflict',
      conflicts: [
        {
          stepA: { entityId: 'class-compliance', sourceFile: 'a.md' },
          stepB: { entityId: 'class-compliance', sourceFile: 'b.md' },
          field: 'rdfs:label',
          valueA: 'Compliance',
          valueB: 'ComplianceRule'
        }
      ]
    })
    const wrapper = await renderPage()

    // when: conflict link is clicked
    await wrapper.get('[data-testid="mr-conflict-link"]').trigger('click')
    await nextTick()

    // then: conflict resolver dialog is shown
    expect(wrapper.text()).toContain('Resolve Conflicts')
  })
})
