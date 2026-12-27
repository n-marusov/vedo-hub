// @m4 — GroupDetailPage vitest spec
// Validates: REQ-FUN.ORG.group-crud
// Tests: group detail rendering, loading, error, visibility badge
import { describePage, waitForQuery } from '@/__tests__/setup/mock-providers'
import { mount } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'

vi.mock('@/api/org', () => ({
  getGroup: vi.fn(),
  listGroups: vi.fn(),
  listGroupProjects: vi.fn(),
  listGroupMembers: vi.fn()
}))

vi.mock('@/composables/useI18n', () => ({
  useI18n: () => ({
    locale: { value: 'en' },
    isLoaded: { value: true },
    t: (key: string) => {
      const msgs: Record<string, string> = {
        'groups.breadcrumb_workspace': 'Workspace',
        'groups.breadcrumb_groups': 'Groups',
        'groups.subgroups': 'Subgroups',
        'groups.projects': 'Projects',
        'groups.members': 'Members',
        'groups.retry': 'Retry',
        'groups.load_error': 'Failed to load groups',
        'common.loading': 'Loading...',
        'toast.close': 'Close'
      }
      return msgs[key] || key
    },
    setLocale: vi.fn(),
    toggleLocale: vi.fn()
  })
}))

vi.mock('@/composables/useToast', () => ({
  useToast: () => ({
    toastVisible: { value: false },
    showToast: vi.fn(),
    dismissToast: vi.fn()
  })
}))

const mockGroup = {
  id: 'group-1',
  slug: 'engineering',
  name: 'Engineering',
  description: 'Engineering department',
  parentGroupId: null,
  visibility: 'private',
  memberCount: 5,
  projectCount: 3,
  childGroups: []
}

describePage('GroupDetailPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  async function mockGroupLists(org: typeof import('@/api/org')) {
    vi.mocked(org.listGroupProjects).mockResolvedValue([
      {
        id: 'proj-1',
        slug: 'proj-1',
        name: 'Engineering Project',
        description: 'Project description',
        visibility: 'private',
        ontologyId: 'ont-1',
        memberCount: 2,
        updatedAt: null
      }
    ])
    vi.mocked(org.listGroupMembers).mockResolvedValue([
      {
        userId: 'user-1',
        username: 'alice',
        avatarUrl: null,
        role: 'Owner',
        addedAt: null
      }
    ])
  }

  async function mountGroupDetail(id = 'group-1') {
    const router = createRouter({
      history: createMemoryHistory(`/dashboard/groups/${id}`),
      routes: [
        {
          path: '/dashboard/groups/:id',
          name: 'group-detail',
          component: { template: '<div />' }
        }
      ]
    })
    await router.push(`/dashboard/groups/${id}`)
    await router.isReady()

    const GroupDetailPage = (await import('@/pages/GroupDetailPage.vue')).default
    return mount(GroupDetailPage, {
      global: {
        plugins: [router],
        stubs: { 'router-link': true, 'router-view': true }
      }
    })
  }

  it('should render group name from API', async () => {
    const org = await import('@/api/org')
    const { getGroup } = org
    await mockGroupLists(org)
    vi.mocked(getGroup).mockResolvedValue(mockGroup)
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Engineering')
  })

  it('should show visibility badge', async () => {
    const org = await import('@/api/org')
    const { getGroup } = org
    await mockGroupLists(org)
    vi.mocked(getGroup).mockResolvedValue(mockGroup)
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.gdp-vis-badge').exists()).toBe(true)
  })

  it('should show member/project/subgroup counts', async () => {
    const org = await import('@/api/org')
    const { getGroup } = org
    await mockGroupLists(org)
    vi.mocked(getGroup).mockResolvedValue(mockGroup)
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('5')
    expect(wrapper.text()).toContain('3')
  })

  it('should show loading state', async () => {
    const org = await import('@/api/org')
    const { getGroup } = org
    await mockGroupLists(org)
    vi.mocked(getGroup).mockImplementation(() => new Promise(() => {}))
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Loading')
  })

  it('should show error state on API failure', async () => {
    const org = await import('@/api/org')
    const { getGroup } = org
    await mockGroupLists(org)
    vi.mocked(getGroup).mockRejectedValue(new Error('Not found'))
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.gdp-state--error').exists()).toBe(true)
  })

  it('should render project and member links when group lists load', async () => {
    const org = await import('@/api/org')
    await mockGroupLists(org)
    vi.mocked(org.getGroup).mockResolvedValue(mockGroup)
    const wrapper = await mountGroupDetail('group-1')
    await waitForQuery()
    await nextTick()
    const projectList = wrapper.get('[data-testid="page-group-detail-projects"]')
    expect(projectList.text()).toContain('Project description')
    expect(projectList.find('router-link-stub').exists()).toBe(true)
    expect(projectList.find('router-link-stub').attributes('to')).toBe('/project/proj-1/overview')
    const memberList = wrapper.get('[data-testid="page-group-detail-members"]')
    expect(memberList.text()).toContain('alice')
  })
})
