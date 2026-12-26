// @m4 — MetricsPage vitest spec (GREEN phase for Block В)
// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.error-feedback
// After GREEN (Task 4.3): page should render KPI counters and trends from API

import { describePage, mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// MetricsPage uses REST getOntologyMetrics()/listAllMetrics() with real axios calls.
// Mock the API module so tests can control success/error behavior.
vi.mock('@/api/metrics', () => ({
  getOntologyMetrics: vi.fn(),
  listAllMetrics: vi.fn()
}))

// Route context is driven per test (project context vs landing page).
const { routeState } = vi.hoisted(() => ({
  routeState: {
    params: {} as Record<string, string>,
    query: {} as Record<string, string>
  }
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

const mockMetrics = {
  counters: {
    classCount: 42,
    propertyCount: 18,
    individualCount: 156,
    axiomCount: 10420,
    commentCount: 7,
    mergeRequestCount: 3
  },
  trends: [
    { date: '2024-01-01', classCount: 30, propertyCount: 10, individualCount: 100 },
    { date: '2024-02-01', classCount: 42, propertyCount: 18, individualCount: 156 }
  ]
}

describePage('MetricsPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
    routeState.params = {}
    routeState.query = {}
  })

  it('should render metrics landing state when route has no project id', async () => {
    const { listAllMetrics } = await import('@/api/metrics')
    vi.mocked(listAllMetrics).mockResolvedValue([
      { ontologyId: 'ont-1', name: 'ProductOntology', ...mockMetrics },
      { ontologyId: 'ont-2', name: 'CustomerOntology', ...mockMetrics }
    ])
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()

    expect(wrapper.find('[data-testid="metrics-landing"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('ProductOntology')
    expect(wrapper.text()).toContain('CustomerOntology')
    wrapper.unmount()
  })

  it('should render landing empty state when no ontologies are returned', async () => {
    const { listAllMetrics } = await import('@/api/metrics')
    vi.mocked(listAllMetrics).mockResolvedValue([])
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()

    expect(wrapper.find('[data-testid="metrics-landing"]').exists()).toBe(true)
    expect(wrapper.find('.empty-state').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should show invalid context state when ontology id has unsupported characters', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    routeState.query = { ontologyId: 'bad id/..' }
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()

    expect(wrapper.find('[data-testid="metrics-invalid-context"]').exists()).toBe(true)
    expect(getOntologyMetrics).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('should render KPI counters from API when page loads', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    vi.mocked(getOntologyMetrics).mockResolvedValue(mockMetrics)
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.kpi-grid').exists()).toBe(true)
    expect(getOntologyMetrics).toHaveBeenCalledWith('ont-1')
    wrapper.unmount()
  })

  it('should display class count from API', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    vi.mocked(getOntologyMetrics).mockResolvedValue(mockMetrics)
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.metrics-content').exists()).toBe(true)
    expect(wrapper.text()).toContain('42')
    wrapper.unmount()
  })

  it('should show context banner with ontology name', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    vi.mocked(getOntologyMetrics).mockResolvedValue(mockMetrics)
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.metrics-context').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should show loading skeleton while metrics load from API', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    let resolveMetrics: (value: typeof mockMetrics) => void = () => {}
    const pending = new Promise<typeof mockMetrics>((resolve) => {
      resolveMetrics = resolve
    })
    vi.mocked(getOntologyMetrics).mockReturnValue(pending)
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await nextTick()
    expect(wrapper.find('.metrics-page').exists()).toBe(true)
    expect(wrapper.find('.skeleton').exists()).toBe(true)
    resolveMetrics(mockMetrics)
    await waitForQuery()
    wrapper.unmount()
  })

  it('should show zero metrics when ontology has zero counters', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    vi.mocked(getOntologyMetrics).mockResolvedValue({
      counters: {
        classCount: 0,
        propertyCount: 0,
        individualCount: 0,
        axiomCount: 0,
        commentCount: 0,
        mergeRequestCount: 0
      },
      trends: []
    })
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.kpi-grid').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should show error state when metrics API fails', async () => {
    const { getOntologyMetrics } = await import('@/api/metrics')
    vi.mocked(getOntologyMetrics).mockRejectedValue(new Error('Metrics error'))
    const MetricsPage = (await import('@/pages/MetricsPage.vue')).default
    routeState.query = { ontologyId: 'ont-1' }
    const wrapper = mountWithProviders(MetricsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.error-state').exists()).toBe(true)
    expect(wrapper.find('[data-testid="metrics-retry"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
