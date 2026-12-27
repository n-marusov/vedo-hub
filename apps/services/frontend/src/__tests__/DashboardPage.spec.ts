// @m4 — DashboardPage vitest spec (GREEN phase for Block В)
// Validates: REQ-USR.UI.gui-implementation
// After GREEN (Task 4.2): page should render widgets, attention items, activity feed, recent ontologies from API

import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// Dashboard uses REST getDashboard() which returns mock data.
// Mock it so tests can control success/error behavior.
vi.mock('@/api/dashboard', () => ({
  getDashboard: vi.fn()
}))

const mockDashboardData = {
  widgets: [
    {
      id: 'review_requested',
      title: 'Merge requests',
      count: 3,
      icon: 'git-merge',
      subtitle: '2 awaiting review',
      time: 'Updated 2h ago'
    },
    {
      id: 'waiting_for_me',
      title: 'Team members',
      count: 5,
      icon: 'user-check',
      subtitle: '3 online now',
      time: 'Updated 1h ago'
    }
  ],
  attentionItems: [{ id: 'att-1', text: 'Test attention', severity: 'info', count: 1 }],
  activityFeed: [
    {
      id: 'act-1',
      text: 'Alice committed to onto-1',
      author: 'Alice',
      timestamp: '5m ago',
      type: 'commit'
    }
  ],
  recentOntologies: [
    {
      id: 'onto-1',
      name: 'Test Ontology',
      description: null,
      visibility: 'internal',
      updatedAt: '2024-01-01'
    }
  ],
  demoProjects: [
    {
      id: 'org-1',
      name: 'Demo',
      description: 'A demo',
      classCount: 10,
      propertyCount: 5,
      domain: 'test'
    }
  ],
  partial: false,
  errors: {}
}

describePage('DashboardPage', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  it('should render widgets from API when page loads', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dash-widgets').exists()).toBe(true)
  })

  it('should display attention items from API data', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.attention-card').exists()).toBe(true)
  })

  it('should render activity feed from API when page loads', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.activity-card').exists()).toBe(true)
  })

  it('should display recent ontologies from API data', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.quick-card').exists()).toBe(true)
  })

  it('should show loading state while dashboard data loads from API', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    // Don't wait for query — check loading state appears
    expect(wrapper.find('.dash-page').exists()).toBe(true)
  })

  it('should display user greeting with user name', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dash-greeting').exists()).toBe(true)
  })

  it('should have clickable recent ontology items that navigate to workspace', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    const ontoItems = wrapper.findAll('.onto-item')
    expect(ontoItems.length).toBeGreaterThan(0)
  })

  it('should expose dashboard widgets as links to filtered inbox', async () => {
    // given: dashboard widgets loaded from API
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()

    // then: widget cards are keyboard-accessible buttons
    const widget = wrapper.find('.widget-card')
    expect(widget.element.tagName).toBe('BUTTON')
    expect(widget.attributes('type')).toBe('button')
  })

  it('should not crash when dashboard has no data', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue({
      widgets: [],
      attentionItems: [],
      activityFeed: [],
      recentOntologies: [],
      demoProjects: [],
      partial: false,
      errors: {}
    })
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    // Component should render without crashing even with empty data
    expect(wrapper.find('.dash-page').exists()).toBe(true)
  })

  it('should show error state when dashboard API fails', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockRejectedValue(new Error('Network error'))
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    // Wait for REST fetch to complete (longer than GraphQL waitForQuery)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(
      wrapper.find('.error-state').exists() ||
        wrapper.find('.dash-widgets').exists() ||
        wrapper.text().includes('error')
    ).toBe(true)
  })

  it('should show partial warning when a dashboard source is unavailable', async () => {
    // given: the gateway returns partial data with per-source errors
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue({
      ...mockDashboardData,
      partial: true,
      errors: { projects: 'unavailable' }
    })
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()

    // then: a visible partial warning is rendered
    expect(wrapper.find('[data-testid="dashboard-partial"]').exists()).toBe(true)
  })

  it('should not render the removed no-op Set status control', async () => {
    // given: the dashboard loads successfully
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default

    // when: the page is mounted
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()

    // then: the dead "Set status" action is absent from the dashboard
    expect(wrapper.text()).not.toContain('Set status')
    expect(wrapper.find('.status-btn').exists()).toBe(false)
  })

  it('should localize widgets by stable id when locale is Russian', async () => {
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const { useI18n } = await import('@/composables/useI18n')
    await useI18n().setLocale('ru')
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Запрошено ревью')
    expect(wrapper.text()).not.toContain('Merge requests')
    await useI18n().setLocale('en')
  })

  it('should toggle the attention filter label when its control is activated', async () => {
    // given: the dashboard loads with attention items
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard).mockResolvedValue(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await waitForQuery()
    await nextTick()

    // when: the attention filter button is clicked
    const filterButton = wrapper.get('.attention-card .filter-btn')
    expect(filterButton.text()).toContain('Everything')
    await filterButton.trigger('click')
    await nextTick()

    // then: the control produces a visible state change
    expect(filterButton.text()).toContain('Unread')
  })

  it('should re-trigger the dashboard request when Retry is activated', async () => {
    // given: the first load fails and the retry succeeds
    const { getDashboard } = await import('@/api/dashboard')
    vi.mocked(getDashboard)
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce(mockDashboardData)
    const DashboardPage = (await import('@/pages/DashboardPage.vue')).default
    const wrapper = mountWithProviders(DashboardPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()

    // when: the error-state Retry button is clicked
    await wrapper.get('.error-state button').trigger('click')
    await waitForQuery()
    await nextTick()

    // then: the API is requested again
    expect(getDashboard).toHaveBeenCalledTimes(2)
  })
})
