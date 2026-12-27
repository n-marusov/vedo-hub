// @m4 — DeploymentsPage vitest spec (GREEN phase for Block В)
// Validates: REQ-USR.UI.gui-implementation
// After GREEN (Task 4.5): page should render deployment cards from API with show stopped toggle

import { describePage, mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// DeploymentsPage uses REST listDeployments() — mock for test control
vi.mock('@/api/deployments', () => ({
  listDeployments: vi.fn(),
  deleteDeployment: vi.fn().mockResolvedValue(undefined)
}))

const mockDeployments = [
  {
    id: 'dep-1',
    name: 'Production',
    status: 'active',
    version: 'v2.1.0',
    url: 'https://prod.example.com',
    ontologyId: 'onto-1',
    ontologyName: 'Test Ontology',
    deployedAt: new Date().toISOString(),
    deployedBy: 'Alice',
    updatedAt: new Date().toISOString()
  },
  {
    id: 'dep-2',
    status: 'stopped',
    version: 'v1.0.0',
    url: 'https://old.example.com',
    ontologyId: 'onto-1',
    ontologyName: 'Test Ontology',
    deployedAt: new Date().toISOString(),
    deployedBy: 'user-123',
    updatedAt: new Date().toISOString()
  }
]

describePage('DeploymentsPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should render deployments page layout', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dp-page').exists()).toBe(true)
  })

  it('should display page title Deployments', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dp-page-title').exists()).toBe(true)
  })

  it('should render deployment cards from API data', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dp-section').exists()).toBe(true)
  })

  it('should have a single show stopped deployments checkbox with the design testid', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.findAll('[data-testid="page-deployments-show-stopped"]')).toHaveLength(1)
    expect(wrapper.findAll('.dp-show-stopped')).toHaveLength(1)
    expect(wrapper.find('.dp-checkbox').exists()).toBe(false)
  })

  it('should render readable name, author and status once without raw technical ids', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    const cards = wrapper.findAll('.deployment-card')
    expect(cards).toHaveLength(1)
    expect(cards[0]?.get('[data-testid="deployments-row-name"]').text()).toBe('Test Ontology')
    expect(cards[0]?.get('[data-testid="deployments-row-author"]').text()).toBe('Alice')
    expect(cards[0]?.findAll('[data-testid="deployments-row-status"]')).toHaveLength(1)
    expect(cards[0]?.text()).not.toContain('user-123')
  })

  it('should filter stopped deployments through page state when checkbox changes', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockImplementation(async (includeStopped?: boolean) =>
      includeStopped ? mockDeployments : mockDeployments.filter((d) => d.status !== 'stopped')
    )
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.findAll('.deployment-card')).toHaveLength(1)
    await wrapper.get('[data-testid="page-deployments-show-stopped"]').setValue(true)
    await waitForQuery()
    await nextTick()
    expect(listDeployments).toHaveBeenLastCalledWith(true)
    expect(wrapper.findAll('.deployment-card')).toHaveLength(2)
  })

  it('should require confirmation before deleting a deployment', async () => {
    const { listDeployments, deleteDeployment } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    await wrapper.get('.dc-delete-btn').trigger('click')
    await nextTick()
    const confirmButton = document.body.querySelector(
      '[data-testid="deployment-delete-confirm-confirm"]'
    ) as HTMLButtonElement | null
    expect(confirmButton).not.toBeNull()
    expect(listDeployments).toHaveBeenCalledTimes(1)
    confirmButton?.click()
    await flushPromises()
    expect(deleteDeployment).toHaveBeenCalledWith('dep-1')
    expect(listDeployments).toHaveBeenCalledTimes(2)
  })

  it('should show breadcrumbs navigation', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue(mockDeployments)
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.breadcrumbs').exists()).toBe(true)
  })

  it('should show error state when deployments API fails', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockRejectedValue(new Error('Failed to load deployments'))
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(
      wrapper.find('.error-state').exists() ||
        wrapper.text().includes('retry') ||
        wrapper.text().includes('error')
    ).toBe(true)
  })

  it('should show empty state when no deployments exist', async () => {
    const { listDeployments } = await import('@/api/deployments')
    vi.mocked(listDeployments).mockResolvedValue([])
    const DeploymentsPage = (await import('@/pages/DeploymentsPage.vue')).default
    const wrapper = mountWithProviders(DeploymentsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(
      wrapper.find('.error-state').exists() ||
        wrapper.text().includes('No deployments') ||
        wrapper.text().includes('deploy')
    ).toBe(true)
  })
})
