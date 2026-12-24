import { mountWithProviders } from '@/__tests__/setup/mock-providers'
// Validates: REQ-FR-ui.experience.commit-propose-changes
// Validates: BR-integrity.branch-protection
// Validates: BR-action.merge-request-workflow
import { ApiError } from '@/api/errors'
import CommitChangesDialog from '@/components/organisms/CommitChangesDialog.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/api/versioning', () => ({
  createBranch: vi.fn(),
  createCommit: vi.fn()
}))

vi.mock('@/api/merge-requests', () => ({
  createMergeRequest: vi.fn()
}))

vi.mock('@/api/validation', () => ({
  runValidation: vi.fn()
}))

const TeleportStub = { template: '<div><slot /></div>' }

function mountDialog(overrides: Record<string, unknown> = {}, attach = false) {
  return mountWithProviders(CommitChangesDialog, {
    ...(attach ? { attachTo: document.body } : {}),
    props: {
      open: true,
      ontologyId: 'ont-1',
      branch: 'main',
      isProtected: true,
      dirty: true,
      draftChanges: [
        {
          field: 'create:class',
          oldValue: null,
          newValue: 'Compliance',
          timestamp: 1
        }
      ],
      ...overrides
    },
    global: { stubs: { Teleport: TeleportStub } }
  })
}

describe('CommitChangesDialog', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const { runValidation } = await import('@/api/validation')
    vi.mocked(runValidation).mockResolvedValue({
      status: 'passed',
      violations: [],
      validatedAt: '2026-12-22T00:00:00Z'
    })
    const { createBranch, createCommit } = await import('@/api/versioning')
    vi.mocked(createBranch).mockResolvedValue({
      id: 'br-1',
      name: 'feature/review-ont-1',
      ontologyId: 'ont-1',
      headCommitId: null,
      createdAt: '2026-12-22T00:00:00Z',
      isProtected: false,
      lastCommitMessage: null,
      lastCommitAuthor: null,
      aheadCount: 1,
      behindCount: 0
    })
    vi.mocked(createCommit).mockResolvedValue({
      id: 'commit-1',
      branchId: 'br-1',
      parentCommitId: null,
      message: 'Add compliance',
      authorId: 'u1',
      authorName: 'alice',
      totalChanges: 1,
      createdAt: '2026-12-22T00:00:00Z'
    })
    const { createMergeRequest } = await import('@/api/merge-requests')
    vi.mocked(createMergeRequest).mockResolvedValue({
      id: '1',
      iid: 12,
      title: 'Add compliance',
      description: null,
      sourceBranch: 'feature/review-ont-1',
      targetBranch: 'main',
      authorName: 'alice',
      status: 'opened',
      mergeStatus: 'can_be_merged',
      createdAt: '2026-12-22T00:00:00Z',
      commentCount: 0
    })
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('should disable submit until a commit message is present', async () => {
    // given: dialog opened with empty message
    const wrapper = mountDialog()

    // then: submit is disabled and no API call is made
    expect(wrapper.get('[data-testid="commit-submit"]').attributes('disabled')).toBeDefined()
    const { createCommit } = await import('@/api/versioning')
    expect(createCommit).not.toHaveBeenCalled()
  })

  it('should force proposal branch and create branch, commit, and MR when main is protected', async () => {
    // given: protected main with draft changes
    const wrapper = mountDialog()
    expect(wrapper.get('[data-testid="commit-mode-commit"]').attributes('disabled')).toBeDefined()

    // when: message is entered and submitted
    await wrapper.get('[data-testid="commit-message"]').setValue('Add compliance classes')
    await wrapper.get('[data-testid="commit-submit"]').trigger('click')
    await flushPromises()
    await nextTick()

    // then: proposal branch, commit, and MR are created; no direct commit to main
    const { createBranch, createCommit } = await import('@/api/versioning')
    const { createMergeRequest } = await import('@/api/merge-requests')
    expect(createBranch).toHaveBeenCalledWith('ont-1', {
      name: 'feature/review-ont-1',
      ref: 'main'
    })
    expect(createCommit).toHaveBeenCalledWith('ont-1', {
      message: 'Add compliance classes',
      branch: 'feature/review-ont-1'
    })
    expect(createCommit).not.toHaveBeenCalledWith(
      'ont-1',
      expect.objectContaining({ branch: 'main' })
    )
    expect(createMergeRequest).toHaveBeenCalledWith(
      'ont-1',
      expect.objectContaining({
        sourceBranch: 'feature/review-ont-1',
        targetBranch: 'main'
      })
    )
    expect(wrapper.emitted('committed')?.[0]?.[0]).toMatchObject({
      mode: 'proposal',
      branch: 'feature/review-ont-1',
      commitId: 'commit-1',
      mergeRequestIid: 12
    })
  })

  it('should commit directly when branch is not protected and commit mode is chosen', async () => {
    // given: unprotected feature branch
    const wrapper = mountDialog({
      isProtected: false,
      branch: 'feature/work'
    })
    await wrapper.get('[data-testid="commit-mode-commit"]').setValue(true)
    await wrapper.get('[data-testid="commit-message"]').setValue('Update class')

    // when: submitted
    await wrapper.get('[data-testid="commit-submit"]').trigger('click')
    await flushPromises()

    // then: direct commit is sent to the feature branch and no MR is opened
    const { createBranch, createCommit } = await import('@/api/versioning')
    const { createMergeRequest } = await import('@/api/merge-requests')
    expect(createBranch).not.toHaveBeenCalled()
    expect(createCommit).toHaveBeenCalledWith('ont-1', {
      message: 'Update class',
      branch: 'feature/work'
    })
    expect(createMergeRequest).not.toHaveBeenCalled()
  })

  it('should block commit on validation errors and allow warnings', async () => {
    // given: pre-commit validation returns a blocking error
    const { runValidation } = await import('@/api/validation')
    vi.mocked(runValidation).mockResolvedValueOnce({
      status: 'failed',
      violations: [
        {
          path: 'Compliance',
          message: 'Missing label',
          severity: 'error',
          node: 'cls-1'
        }
      ],
      validatedAt: '2026-12-22T00:00:00Z',
      blockingCount: 1
    })
    const wrapper = mountDialog({ isProtected: false, branch: 'feature/work' })
    await wrapper.get('[data-testid="commit-message"]').setValue('Update class')

    // when: submitted with blocking error
    await wrapper.get('[data-testid="commit-submit"]').trigger('click')
    await flushPromises()
    const { createCommit } = await import('@/api/versioning')
    expect(createCommit).not.toHaveBeenCalled()
    expect(wrapper.find('[data-testid="commit-validation-error"]').exists()).toBe(true)

    // when: validation has only warnings
    vi.mocked(runValidation).mockResolvedValueOnce({
      status: 'passed',
      violations: [
        {
          path: 'Compliance',
          message: 'Style warning',
          severity: 'warning',
          node: 'cls-1'
        }
      ],
      validatedAt: '2026-12-22T00:00:00Z',
      warningCount: 1
    })
    await wrapper.get('[data-testid="commit-submit"]').trigger('click')
    await flushPromises()

    // then: commit proceeds and warning is shown
    expect(createCommit).toHaveBeenCalledTimes(1)
    expect(wrapper.find('[data-testid="commit-validation-warning"]').exists()).toBe(true)
  })

  it('should preserve commit input when API submission fails', async () => {
    // given: createCommit rejects with a network error
    const { createCommit } = await import('@/api/versioning')
    vi.mocked(createCommit).mockRejectedValueOnce(
      new ApiError('network', { message: 'Network down', retryable: true })
    )
    const wrapper = mountDialog({ isProtected: false, branch: 'feature/work' })
    const input = wrapper.get('[data-testid="commit-message"]')
    await input.setValue('Keep this message')

    // when: submitted
    await wrapper.get('[data-testid="commit-submit"]').trigger('click')
    await flushPromises()

    // then: error is shown and input is unchanged
    expect(wrapper.find('[data-testid="commit-error"]').text()).toContain('Network down')
    expect((input.element as HTMLTextAreaElement).value).toBe('Keep this message')
  })

  it('should not submit when there are no draft changes', async () => {
    // given: dialog opened without draft changes
    const wrapper = mountDialog({ dirty: false, draftChanges: [] })
    await wrapper.get('[data-testid="commit-message"]').setValue('Nothing to commit')
    const submit = wrapper.get('[data-testid="commit-submit"]')

    // then: submit is disabled and no API call is made
    expect(submit.attributes('disabled')).toBeDefined()
    expect(wrapper.find('[data-testid="commit-no-changes"]').exists()).toBe(true)
  })

  it('should close on Escape and return focus to the previously focused element', async () => {
    // given: a focused trigger button outside the dialog
    const trigger = document.createElement('button')
    trigger.textContent = 'Commit'
    document.body.appendChild(trigger)
    trigger.focus()
    const wrapper = mountDialog({}, true)
    await nextTick()

    // when: Escape is pressed
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

    // then: close is emitted
    expect(wrapper.emitted('close')).toBeTruthy()

    // when: parent closes the dialog
    await wrapper.setProps({ open: false })
    await nextTick()

    // then: focus returns to the trigger
    expect(document.activeElement).toBe(trigger)
    wrapper.unmount()
  })
})
