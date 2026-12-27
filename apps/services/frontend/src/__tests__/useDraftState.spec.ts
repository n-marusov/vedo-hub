import { ApiError } from '@/api/errors'
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: specs/known-issues.md KI-071
import { useDraftState } from '@/composables/useDraftState'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { putMock } = vi.hoisted(() => ({ putMock: vi.fn() }))

vi.mock('@/api/auth-client', () => ({
  createAuthenticatedClient: () => ({
    put: putMock
  })
}))

describe('useDraftState', () => {
  beforeEach(() => {
    putMock.mockReset()
    const draft = useDraftState()
    draft.reset()
    draft.setOntologyContext('ont-draft-1')
    useErrorPresentation().clearAll()
  })

  it('should persist changes and clear dirty state when save succeeds', async () => {
    // given: a tracked change and a successful gateway response
    const draft = useDraftState()
    draft.trackChange('label', 'Old', 'New')
    putMock.mockResolvedValue({ data: { saved: true, changeCount: 1 } })

    // when: the draft is saved
    const saved = await draft.saveDraft()

    // then: the request carries the contract body + idempotency key and state clears
    expect(saved).toBe(true)
    expect(putMock).toHaveBeenCalledTimes(1)
    const [url, body, config] = putMock.mock.calls[0] as [
      string,
      { changes: { fields: unknown[] } },
      { headers: Record<string, string> }
    ]
    expect(url).toBe('/ontologies/ont-draft-1/draft')
    expect(body.changes.fields).toHaveLength(1)
    expect(config.headers['Idempotency-Key']).toBeTruthy()
    expect(draft.hasUnsavedChanges.value).toBe(false)
    expect(draft.changeCount.value).toBe(0)
  })

  it('should keep dirty state and register a mapped error when save fails', async () => {
    // given: a tracked change and a 500 response from the gateway
    const draft = useDraftState()
    draft.trackChange('label', 'Old', 'New')
    putMock.mockRejectedValue(
      new ApiError('server', {
        status: 500,
        message: 'Failed to save draft.',
        domainCode: 'GATEWAY-DRAFT-SAVE-FAILED'
      })
    )

    // when: the draft save fails
    const saved = await draft.saveDraft()

    // then: changes stay dirty and the error is registered with a mapped code
    expect(saved).toBe(false)
    expect(draft.hasUnsavedChanges.value).toBe(true)
    expect(draft.getAllChanges()).toHaveLength(1)
    const errors = useErrorPresentation().activeErrors.value
    expect(errors).toHaveLength(1)
    expect(errors[0].code).toBeTruthy()
    expect(errors[0].message).not.toContain('GATEWAY-DRAFT-SAVE-FAILED')
  })

  it('should not call the API when there are no tracked changes', async () => {
    // given: a clean draft context
    const draft = useDraftState()

    // when: saveDraft is invoked
    const saved = await draft.saveDraft()

    // then: no request is sent
    expect(saved).toBe(false)
    expect(putMock).not.toHaveBeenCalled()
  })
})
