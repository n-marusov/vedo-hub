// Validates: REQ-FR-org.organization.group-crud
// Validates: REQ-FR-ui.experience.validation-feedback
// Validates: REQ-NFR-ui.usability.error-feedback
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, getGroupMock, runValidationMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'group-detail',
    path: '/dashboard/groups/g1',
    params: { id: 'g1' } as Record<string, string>,
    query: {} as Record<string, string>
  },
  getGroupMock: vi.fn(),
  runValidationMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({ push: vi.fn(), replace: vi.fn() })
  }
})

vi.mock('@/api/org', () => ({
  getGroup: getGroupMock,
  getProject: vi.fn().mockResolvedValue({ id: 'p1', name: 'Atlas' }),
  listMembers: vi.fn().mockResolvedValue([]),
  listGroupProjects: vi.fn().mockResolvedValue([]),
  listGroupMembers: vi.fn().mockResolvedValue([]),
  updateMemberRole: vi.fn(),
  removeMember: vi.fn(),
  addMember: vi.fn()
}))

vi.mock('@/api/validation', () => ({
  runValidation: runValidationMock
}))

describe('Empty states', () => {
  beforeEach(() => {
    getGroupMock.mockReset()
    runValidationMock.mockReset()
    routeStateRaw.params = { id: 'g1' }
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should render group detail empty state with create-project CTA when group has no projects', async () => {
    getGroupMock.mockResolvedValue({
      id: 'g1',
      name: 'Empty Group',
      slug: 'empty-group',
      description: null,
      visibility: 'private',
      childCount: 0,
      projectCount: 0,
      memberCount: 0
    })
    const GroupDetailPage = (await import('@/pages/GroupDetailPage.vue')).default
    const wrapper = mountWithProviders(GroupDetailPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    expect(wrapper.find('[data-testid="gdp-projects-empty"]').exists()).toBe(true)
    const cta = wrapper.get('[data-testid="gdp-create-project-cta"]')
    expect(cta.text()).toContain('New project')
    expect(wrapper.find('[data-testid="gdp-members-empty"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should render validation empty state with run action before first validation', async () => {
    routeStateRaw.params = { id: 'p1' }
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const empty = wrapper.get('[data-testid="validation-empty"]')
    expect(empty.text()).toContain('Run validation')
    expect(wrapper.text()).toContain('Never')
    wrapper.unmount()
  })

  it('should not present static counters as interactive tabs', async () => {
    getGroupMock.mockResolvedValue({
      id: 'g1',
      name: 'Empty Group',
      slug: 'empty-group',
      description: null,
      visibility: 'private',
      childCount: 0,
      projectCount: 0,
      memberCount: 0
    })
    const GroupDetailPage = (await import('@/pages/GroupDetailPage.vue')).default
    const wrapper = mountWithProviders(GroupDetailPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const counters = wrapper.findAll('.gdp-stat')
    expect(counters.length).toBe(3)
    for (const counter of counters) {
      expect(counter.attributes('role')).not.toBe('tab')
      expect(counter.attributes('role')).not.toBe('button')
      expect(counter.attributes('tabindex')).toBeUndefined()
      expect(counter.attributes('aria-label')).toBeTruthy()
    }
    wrapper.unmount()
  })
})
