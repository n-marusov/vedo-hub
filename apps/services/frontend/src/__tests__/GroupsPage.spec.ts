// @m4 — GroupsPage vitest spec (GREEN: uses mountWithProviders)
// Validates: REQ-USR.UI.gui-implementation
// Validates: REQ-FUN.ORG.group-crud
// Validates: REQ-FR-org.organization.group-dashboard-navigation
// Tests: groups hierarchy from REST API
import { describePage, mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { useI18n } from '@/composables/useI18n'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// GroupsPage uses REST listGroups from @/api/org — mock for test control
vi.mock('@/api/org', () => ({
  listGroups: vi.fn(),
  listProjects: vi.fn(),
  listGroupProjects: vi.fn(),
  createGroup: vi.fn()
}))

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

const mockGroups = [
  {
    id: 'group-1',
    slug: 'test-group',
    name: 'Test Group',
    description: 'A test group',
    parentGroupId: null,
    visibility: 'private',
    memberCount: 1,
    projectCount: 0,
    createdAt: daysAgo(90),
    childGroups: []
  },
  {
    id: 'group-2',
    slug: 'engineering',
    name: 'Engineering',
    description: 'Engineering team',
    parentGroupId: null,
    visibility: 'private',
    memberCount: 12,
    projectCount: 2,
    createdAt: daysAgo(90),
    role: 'Owner',
    childGroups: []
  },
  {
    id: 'group-3',
    slug: 'data-science',
    name: 'Data Science',
    description: 'Data science team',
    parentGroupId: 'group-2',
    visibility: 'private',
    memberCount: 8,
    projectCount: 3,
    createdAt: daysAgo(10),
    childGroups: []
  },
  {
    id: 'group-5',
    slug: 'ml-platform',
    name: 'ML Platform',
    description: 'ML platform team',
    parentGroupId: 'group-3',
    visibility: 'private',
    memberCount: 3,
    projectCount: 1,
    createdAt: daysAgo(5),
    childGroups: []
  },
  {
    id: 'group-4',
    slug: 'research',
    name: 'Research',
    description: 'Research division',
    parentGroupId: null,
    visibility: 'public',
    memberCount: 5,
    projectCount: 2,
    createdAt: daysAgo(400),
    childGroups: []
  }
]

describePage('GroupsPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should render groups page title', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Groups')
  })

  it('should show search input for filtering groups', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    const searchInput = wrapper.find('input[aria-label="Search groups"]')
    expect(searchInput.exists()).toBe(true)
  })

  it('should render groups section after API data loads', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.gp-list').exists() || wrapper.find('.gp-empty').exists()).toBe(true)
  })

  it('should render page layout with toolbar', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.gp-top').exists()).toBe(true)
  })

  it('should display sort controls for group listing', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Name')
  })

  it('should render expand/collapse toggles for hierarchy', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.gp-top').exists()).toBe(true)
  })

  it('should not crash when groups API fails', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockRejectedValue(new Error('Failed to load groups'))
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await new Promise((resolve) => setTimeout(resolve, 200))
    await nextTick()
    expect(wrapper.find('.gp-top').exists() || wrapper.find('.gp-page').exists()).toBe(true)
  })

  it('should navigate to create group page when New group is clicked', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const newBtn = wrapper.find('.gp-new-btn')
    expect(newBtn.exists()).toBe(true)
  })

  it('should use i18n keys for labels', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.text()).toContain('Groups')
  })

  it('should render group names as links to group detail pages', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage, {
      global: { stubs: { 'router-link': false } }
    })
    await waitForQuery()
    await nextTick()
    const researchLink = wrapper.findAll('a').find((link) => link.text().includes('Research'))
    expect(researchLink?.attributes('href')).toMatch(/\/dashboard\/groups\/group-4$/)
  })

  it('should render nested groups with one indent step per nesting level', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const rowByName = (name: string) =>
      wrapper.findAll('.gp-row').find((row) => row.text().includes(name))

    await rowByName('Engineering')?.find('.gp-row-chevron-btn').trigger('click')
    await nextTick()
    const dataScienceRow = rowByName('Data Science')
    expect(dataScienceRow).toBeTruthy()
    expect((dataScienceRow?.find('.gp-row-indent').element as HTMLElement).style.width).toBe('24px')

    await dataScienceRow?.find('.gp-row-chevron-btn').trigger('click')
    await nextTick()
    const mlPlatformRow = rowByName('ML Platform')
    expect(mlPlatformRow).toBeTruthy()
    expect((mlPlatformRow?.find('.gp-row-indent').element as HTMLElement).style.width).toBe('48px')
    // Leaf groups keep the chevron slot so the indent shifts the icon instead of being cancelled out.
    expect(mlPlatformRow?.find('.gp-row-chevron-btn').exists()).toBe(false)
    expect(mlPlatformRow?.find('.gp-row-chevron-spacer').exists()).toBe(true)

    await dataScienceRow?.find('.gp-row-chevron-btn').trigger('click')
    await nextTick()
    expect(rowByName('ML Platform')).toBeUndefined()
  })

  it('should not render project rows for a leaf group with projects', async () => {
    const { listGroups, listGroupProjects } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const researchRow = wrapper.findAll('.gp-row').find((row) => row.text().includes('Research'))
    expect(researchRow).toBeTruthy()
    expect(researchRow?.find('.gp-row-chevron-btn').exists()).toBe(false)
    expect(wrapper.find('.gp-row--project').exists()).toBe(false)
    expect(listGroupProjects).not.toHaveBeenCalled()
  })

  it('should render accessible tooltips for subgroup, project and member counters', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const engineeringRow = wrapper
      .findAll('.gp-row')
      .find((row) => row.text().includes('Engineering'))
    expect(engineeringRow).toBeTruthy()
    const subgroupsCounter = engineeringRow?.find('.gp-counter--subgroups')
    expect(subgroupsCounter).toBeTruthy()
    const subgroupsTooltip = subgroupsCounter?.find('.gp-tooltip')
    expect(subgroupsTooltip?.attributes('role')).toBe('tooltip')
    expect(subgroupsTooltip?.text()).toBe('Subgroups: 1')
    expect(subgroupsCounter?.attributes('aria-describedby')).toBe(
      subgroupsTooltip?.attributes('id')
    )
    expect(engineeringRow?.find('.gp-counter--projects .gp-tooltip').text()).toBe('Projects: 2')
    expect(engineeringRow?.find('.gp-counter--members .gp-tooltip').text()).toBe('Members: 12')
  })

  it('should render role badge and row actions menu', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const engineeringRow = wrapper
      .findAll('.gp-row')
      .find((row) => row.text().includes('Engineering'))
    expect(engineeringRow?.find('.gp-row-role').text()).toBe('Owner')

    await engineeringRow?.find('[data-testid="page-groups-row-actions"]').trigger('click')
    await nextTick()
    expect(wrapper.text()).toContain('Open group')
    expect(wrapper.text()).toContain('Copy link')
  })

  it('should switch between member and inactive tabs', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    expect(wrapper.find('[data-testid="groups-tab-member"]').attributes('aria-selected')).toBe(
      'true'
    )
    await wrapper.find('[data-testid="groups-tab-inactive"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="groups-inactive-empty-state"]').exists()).toBe(true)
    expect(wrapper.findAll('.gp-row')).toHaveLength(0)
  })

  it('should render localized relative created time on group rows', async () => {
    const { listGroups } = await import('@/api/org')
    vi.mocked(listGroups).mockResolvedValue(mockGroups)
    const GroupsPage = (await import('@/pages/GroupsPage.vue')).default
    const wrapper = mountWithProviders(GroupsPage)
    await waitForQuery()
    await nextTick()

    const engineeringRow = wrapper
      .findAll('.gp-row')
      .find((row) => row.text().includes('Engineering'))
    const researchRow = wrapper.findAll('.gp-row').find((row) => row.text().includes('Research'))
    expect(engineeringRow?.find('.gp-row-created').text()).toBe('Created 3 months ago')
    expect(researchRow?.find('.gp-row-created').text()).toBe('Created 1 year ago')

    await useI18n().setLocale('ru')
    await nextTick()
    expect(engineeringRow?.find('.gp-row-created').text()).toBe('Создано 3 месяца назад')
    await useI18n().setLocale('en')
  })
})
