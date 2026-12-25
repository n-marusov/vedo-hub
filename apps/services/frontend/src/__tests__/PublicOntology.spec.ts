// Validates: REQ-FR-ui.experience.public-landing
// Validates: ADR-DES.INFRA.ontology-publishing
import { flushPromises } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'

const getMock = vi.fn()

vi.mock('axios', () => ({
  default: {
    create: () => ({
      get: getMock,
      interceptors: {
        request: { use: vi.fn() },
        response: { use: vi.fn() }
      }
    }),
    isAxiosError: (error: unknown) =>
      Boolean((error as { isAxiosError?: boolean } | null)?.isAxiosError)
  }
}))

describe('usePublicOntology', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should request the anonymous public prefix when loading a published ontology', async () => {
    // given: a published snapshot response from the gateway public route
    getMock.mockResolvedValue({
      data: {
        id: 'pub-1',
        name: 'Published Ontology',
        description: null,
        class_count: 2,
        property_count: 1,
        individual_count: 3,
        published_at: '2026-12-24T00:00:00Z',
        format: 'turtle',
        class_tree: []
      }
    })

    // when: the composable loads the ontology
    const { usePublicOntology } = await import('@/composables/usePublicOntology')
    const state = usePublicOntology('pub-1')
    await flushPromises()

    // then: the public endpoint is used and metadata is populated
    expect(getMock).toHaveBeenCalledWith('/public/ontologies/pub-1')
    expect(state.metadata.value?.name).toBe('Published Ontology')
    expect(state.loading.value).toBe(false)
  })

  it('should surface an explicit not-found marker when the snapshot is missing', async () => {
    // given: the gateway public route answers 404
    getMock.mockRejectedValue({
      isAxiosError: true,
      message: 'Request failed with status code 404',
      response: { status: 404, headers: {}, data: {} }
    })

    // when: the composable loads a missing ontology
    const { usePublicOntology } = await import('@/composables/usePublicOntology')
    const state = usePublicOntology('missing')
    await flushPromises()

    // then: an explicit not-found marker is exposed for the page to localize
    expect(state.error.value).toBe('PUBLISHED_ONTOLOGY_NOT_FOUND')
    expect(state.loading.value).toBe(false)
  })
})
