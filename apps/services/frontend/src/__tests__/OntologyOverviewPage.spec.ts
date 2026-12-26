// Validates: REQ-FR-ui.experience.ontology-overview
// Validates: REQ-FR-ui.experience.usability-metrics
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => ({ params: { id: 'ont-1' }, query: {} })
  }
})

vi.mock('@/api/ontology', () => ({
  getOntologyOverview: vi.fn(),
  listOntologyClasses: vi.fn()
}))
vi.mock('@/api/metrics', () => ({ getOntologyMetrics: vi.fn() }))
vi.mock('@/api/versioning', () => ({ listCommits: vi.fn() }))
vi.mock('@/api/merge-requests', () => ({ listMergeRequests: vi.fn() }))
vi.mock('@/api/org', () => ({ listMembers: vi.fn() }))
vi.mock('@/api/validation', () => ({ getValidationHistory: vi.fn() }))
vi.mock('@/api/releases', () => ({ listReleases: vi.fn() }))

describe('OntologyOverviewPage', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    localStorage.clear()
    const ontology = await import('@/api/ontology')
    vi.mocked(ontology.listOntologyClasses).mockResolvedValue({
      items: [{ id: 'cls-1', label: 'Employee', comment: null, parents: [] }],
      total: 3
    })
    vi.mocked(ontology.getOntologyOverview).mockResolvedValue({
      id: 'ont-1',
      name: 'ProductOntology',
      description: 'Product catalog and taxonomy',
      visibility: 'internal',
      updatedAt: '2026-12-22T10:00:00Z',
      ontologyId: 'ont-1'
    })
    const metrics = await import('@/api/metrics')
    vi.mocked(metrics.getOntologyMetrics).mockResolvedValue({
      counters: {
        classCount: 12,
        propertyCount: 8,
        individualCount: 34,
        axiomCount: 120,
        commentCount: 2,
        mergeRequestCount: 1
      },
      trends: []
    })
    const versioning = await import('@/api/versioning')
    vi.mocked(versioning.listCommits).mockResolvedValue({
      items: [
        {
          id: 'a1b2c3d4',
          branchId: 'main',
          parentCommitId: null,
          message: 'Add Product class',
          authorId: 'u-1',
          authorName: 'Alice Smith',
          totalChanges: 1,
          createdAt: '2026-12-22T09:30:00Z'
        }
      ],
      total: 1,
      page: 0,
      perPage: 5
    })
    const mrs = await import('@/api/merge-requests')
    vi.mocked(mrs.listMergeRequests).mockResolvedValue([
      {
        id: '1',
        iid: 1,
        projectId: 'ont-1',
        title: 'Add compliance module classes',
        description: null,
        sourceBranch: 'feature/compliance',
        targetBranch: 'main',
        authorName: 'Bob Johnson',
        status: 'opened',
        mergeStatus: 'can_be_merged',
        createdAt: '2026-12-22T09:30:00Z',
        commentCount: 0
      }
    ])
    const org = await import('@/api/org')
    vi.mocked(org.listMembers).mockResolvedValue([
      {
        userId: 'u-1',
        username: 'alice',
        avatarUrl: null,
        role: 'Maintainer',
        addedAt: null
      }
    ])
    const validation = await import('@/api/validation')
    vi.mocked(validation.getValidationHistory).mockResolvedValue([
      {
        id: 'h1',
        status: 'passed',
        blockingCount: 0,
        warningCount: 1,
        createdAt: '2026-12-22T09:00:00Z'
      }
    ])
    const releases = await import('@/api/releases')
    vi.mocked(releases.listReleases).mockResolvedValue([])
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  async function renderPage() {
    const OntologyOverviewPage = (await import('@/pages/OntologyOverviewPage.vue')).default
    const wrapper = mountWithProviders(OntologyOverviewPage, {
      global: {
        stubs: {
          'router-link': { template: '<a><slot /></a>' }
        }
      }
    })
    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('should render project description, metrics, validation, activity, members, and checklist', async () => {
    // given/when: overview page loads
    const wrapper = await renderPage()

    // then: all overview sections render real data
    expect(wrapper.get('[data-testid="overview-page"]').text()).toContain(
      'Product catalog and taxonomy'
    )
    expect(wrapper.get('[data-testid="overview-stat-classes"]').text()).toContain('12')
    expect(wrapper.get('[data-testid="overview-stat-properties"]').text()).toContain('8')
    expect(wrapper.get('[data-testid="overview-stat-individuals"]').text()).toContain('34')
    expect(wrapper.get('[data-testid="overview-stat-axioms"]').text()).toContain('120')
    expect(wrapper.get('[data-testid="overview-last-validation"]').text()).toContain('passed')
    expect(wrapper.get('[data-testid="overview-recent-commits"]').text()).toContain(
      'Add Product class'
    )
    expect(wrapper.get('[data-testid="overview-recent-mrs"]').text()).toContain(
      'Add compliance module classes'
    )
    expect(wrapper.get('[data-testid="overview-members"]').text()).toContain('alice')
    expect(wrapper.find('[data-testid="overview-checklist"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="overview-checklist-item-create-class"]').exists()).toBe(true)
  })

  it('should persist skipped checklist without blocking the page', async () => {
    // given: overview page loaded
    const wrapper = await renderPage()

    // when: checklist is skipped
    await wrapper.get('[data-testid="overview-checklist-skip"]').trigger('click')
    await nextTick()

    // then: skipped state is shown and stored; remount remains skipped
    expect(wrapper.find('[data-testid="overview-checklist-skipped"]').exists()).toBe(true)
    expect(localStorage.getItem('vedo-overview-checklist-dismissed-ont-1')).toBe('true')
    const remounted = await renderPage()
    expect(remounted.find('[data-testid="overview-checklist-skipped"]').exists()).toBe(true)
  })

  it('should show unavailable metrics honestly while keeping project data', async () => {
    // given: metrics endpoint fails
    const metrics = await import('@/api/metrics')
    vi.mocked(metrics.getOntologyMetrics).mockRejectedValue(new Error('Metrics unavailable'))

    // when: page loads
    const wrapper = await renderPage()

    // then: metrics unavailable note appears; classes fall back to the real
    // class list so the checklist agrees with the Workspace, while remaining
    // counters stay honest placeholders
    expect(wrapper.text()).toContain('Metrics are not available')
    expect(wrapper.get('[data-testid="overview-stat-classes"]').text()).toContain('3')
    expect(wrapper.get('[data-testid="overview-stat-properties"]').text()).toContain('—')
    expect(wrapper.get('[data-testid="overview-page"]').text()).toContain('ProductOntology')
  })

  it('should mark the class checklist item complete from the class list when metrics are unavailable', async () => {
    // given: metrics endpoint fails but the project has classes
    const metrics = await import('@/api/metrics')
    vi.mocked(metrics.getOntologyMetrics).mockRejectedValue(new Error('Metrics unavailable'))

    // when: page loads
    const wrapper = await renderPage()

    // then: the create-class checklist item reflects real workspace data
    expect(wrapper.get('[data-testid="overview-checklist-item-create-class"]').text()).toContain(
      'completed'
    )
  })

  it('should render error state with retry when project overview fails', async () => {
    // given: project endpoint fails
    const ontology = await import('@/api/ontology')
    vi.mocked(ontology.getOntologyOverview).mockRejectedValue(new Error('Project unavailable'))

    // when: page loads
    const wrapper = await renderPage()

    // then: mapped error message and retry are visible
    expect(wrapper.get('[data-testid="overview-error"]').text()).toContain(
      'The operation could not be completed'
    )
    expect(wrapper.get('[data-testid="overview-error"]').text()).not.toContain(
      'Project unavailable'
    )
    expect(wrapper.text()).toContain('Retry')
  })
})
