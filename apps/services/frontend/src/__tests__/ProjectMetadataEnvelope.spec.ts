// Validates: REQ-FR-org.organization.rest-endpoints
// Validates: REQ-FR-ui.experience.gui-implementation
import type * as HttpModule from '@/api/http'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpModule>()
  return {
    ...actual,
    apiRequest: vi.fn()
  }
})

describe('Project metadata envelope normalization', () => {
  afterEach(async () => {
    const { useVersionContext } = await import('@/composables/useVersionContext')
    useVersionContext().reset()
    vi.clearAllMocks()
  })

  it('should show project name instead of UUID when metadata is wrapped in data', async () => {
    // given: gateway returns { data: { id, name } }
    const { apiRequest } = await import('@/api/http')
    vi.mocked(apiRequest).mockResolvedValue({
      data: {
        id: 'e5717df6-2b82-414e-8708-1bf41c27e01a',
        name: 'Organization',
        default_branch: 'main'
      }
    })
    const { useVersionContext } = await import('@/composables/useVersionContext')

    // when: version context loads from REST
    const result = await useVersionContext().loadFromRest('e5717df6-2b82-414e-8708-1bf41c27e01a')

    // then: project name and canonical id are resolved from the envelope
    expect(useVersionContext().projectName.value).toBe('Organization')
    expect(result.projectId).toBe('e5717df6-2b82-414e-8708-1bf41c27e01a')
  })

  it('should unwrap data envelope in getOntologyOverview', async () => {
    // given: gateway returns { data: { id, name } }
    const { apiRequest } = await import('@/api/http')
    vi.mocked(apiRequest).mockResolvedValue({
      data: { id: 'p1', name: 'Organization', ontologyId: 'ont-1' }
    })
    const { getOntologyOverview } = await import('@/api/ontology')

    // when/then: overview shows the project name
    const overview = await getOntologyOverview('p1')
    expect(overview.id).toBe('p1')
    expect(overview.name).toBe('Organization')
  })

  it('should unwrap data envelope in listOntologyClasses', async () => {
    // given: gateway returns { data: { items, total } }
    const { apiRequest } = await import('@/api/http')
    vi.mocked(apiRequest).mockResolvedValue({
      data: { items: [{ id: 'Employee', label: 'Employee', parents: [] }], total: 3 }
    })
    const { listOntologyClasses } = await import('@/api/ontology')

    // when/then: classes and total are normalized
    const classes = await listOntologyClasses('ont-1', { perPage: 1 })
    expect(classes.total).toBe(3)
    expect(classes.items[0]?.id).toBe('Employee')
  })
})
