// Validates: specs/known-issues.md KI-077
// Validates: US-projects.lifecycle.fork
import type { DemoProject } from '@/api/fork'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'

const { forkProjectMock } = vi.hoisted(() => ({ forkProjectMock: vi.fn() }))
vi.mock('@/api/fork', () => ({ forkProject: forkProjectMock }))

import ForkQuickStart from '@/components/dashboard/ForkQuickStart.vue'
import { useI18n } from '@/composables/useI18n'

async function mountCard(projects: DemoProject[]) {
  await useI18n().setLocale('en')
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'dashboard-home', component: { template: '<div />' } },
      {
        path: '/project/:id/workspace',
        name: 'ontology-workspace',
        component: { template: '<div />' }
      }
    ]
  })
  await router.push('/')
  await router.isReady()
  const wrapper = mount(ForkQuickStart, {
    props: { title: 'Fork demos', description: 'Pick one', projects },
    global: { plugins: [router] }
  })
  return { wrapper, router }
}

describe('ForkQuickStart', () => {
  beforeEach(() => {
    forkProjectMock.mockReset()
  })

  it('should render actionable fork buttons and hide absent stats when counts are missing', async () => {
    const { wrapper } = await mountCard([
      { id: 'org-1', name: 'Organization', description: 'Org demo' },
      {
        id: 'prod-1',
        name: 'Product',
        description: 'Product demo',
        classCount: 4,
        propertyCount: 2,
        domain: 'commerce'
      }
    ])
    const buttons = wrapper.findAll('[data-testid="dashboard-fork-quick-start-fork"]')
    expect(buttons).toHaveLength(2)
    expect(buttons[0]?.attributes('aria-label')).toContain('Organization')
    const cards = wrapper.findAll('.fork-card')
    expect(cards[0]?.find('.fork-card-stats').exists()).toBe(false)
    expect(cards[0]?.find('.fork-card-domain').exists()).toBe(false)
    expect(cards[1]?.find('.fork-card-stats').exists()).toBe(true)
    expect(cards[1]?.find('.fork-card-domain').text()).toBe('commerce')
  })

  it('should fork project and navigate when fork button is clicked', async () => {
    forkProjectMock.mockResolvedValue({
      project_id: 'new-1',
      ontology_id: 'onto-1',
      upstream_project_id: 'org-1'
    })
    const { wrapper, router } = await mountCard([
      { id: 'org-1', name: 'Organization', description: 'Org demo' }
    ])
    const pushSpy = vi.spyOn(router, 'push')
    await wrapper.get('[data-testid="dashboard-fork-quick-start-fork"]').trigger('click')
    await flushPromises()
    expect(forkProjectMock).toHaveBeenCalledWith('org-1')
    expect(pushSpy).toHaveBeenCalledWith({
      name: 'ontology-workspace',
      params: { id: 'new-1' }
    })
  })

  it('should show an error message when fork fails', async () => {
    forkProjectMock.mockRejectedValue(new Error('forbidden'))
    const { wrapper } = await mountCard([
      { id: 'org-1', name: 'Organization', description: 'Org demo' }
    ])
    await wrapper.get('[data-testid="dashboard-fork-quick-start-fork"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[data-testid="dashboard-fork-quick-start-error"]').exists()).toBe(true)
  })
})
