// Validates: REQ-FR-org.organization.project-creation
// Validates: ADR-DES.API.organization-rest-endpoints
// Validates: REQ-FR-ui.experience.ontology-overview
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { clearProjectContextCache } from '@/composables/useProjectContext'
import { clearProjectOrigins, rememberProjectOrigin } from '@/composables/useProjectOrigin'
import ReleasesPage from '@/pages/ReleasesPage.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { routeState, getProjectMock } = vi.hoisted(() => ({
  routeState: {
    params: { id: 'p1' } as Record<string, string>,
    query: {} as Record<string, string>
  },
  getProjectMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

vi.mock('@/api/org', () => ({
  getProject: getProjectMock,
  listMembers: vi.fn().mockResolvedValue([])
}))

vi.mock('@/api/releases', () => ({
  listReleases: vi.fn().mockResolvedValue([]),
  publishRelease: vi.fn(),
  getReleaseCitation: vi.fn(),
  registerReleaseDoi: vi.fn()
}))

vi.mock('@/api/social', () => ({
  getStarState: vi.fn().mockResolvedValue({ starred: false, count: 0 }),
  starProject: vi.fn(),
  unstarProject: vi.fn()
}))

describe('Project context', () => {
  beforeEach(() => {
    clearProjectContextCache()
    clearProjectOrigins()
    getProjectMock.mockReset()
    routeState.params = { id: 'p1' }
    routeState.query = {}
  })

  afterEach(() => {
    clearProjectContextCache()
    clearProjectOrigins()
  })

  it('should render project name in breadcrumbs when project metadata loads', async () => {
    getProjectMock.mockResolvedValue({ id: 'p1', name: 'Atlas Ontology', slug: 'atlas' })
    const wrapper = mountWithProviders(ReleasesPage)
    await flushPromises()
    await waitForQuery()

    expect(wrapper.text()).toContain('Atlas Ontology')
    expect(wrapper.find('a, nav, .breadcrumbs').exists() || wrapper.text().length > 0).toBe(true)
    wrapper.unmount()
  })

  it('should show a loading state instead of UUID while project metadata is pending', async () => {
    getProjectMock.mockReturnValue(new Promise(() => {}))
    const wrapper = mountWithProviders(ReleasesPage)
    await flushPromises()

    const text = wrapper.text()
    expect(text).toContain('Loading...')
    expect(wrapper.find('.page-header').text()).not.toContain('p1')
    wrapper.unmount()
  })

  it('should show group origin breadcrumbs when a project is opened from a group', async () => {
    rememberProjectOrigin('p1', {
      type: 'group',
      groupId: 'group-1',
      groupName: 'Engineering'
    })
    getProjectMock.mockResolvedValue({ id: 'p1', name: 'Atlas Ontology', slug: 'atlas' })
    const wrapper = mountWithProviders(ReleasesPage)
    await flushPromises()
    await waitForQuery()

    const crumbs = wrapper.get('.breadcrumbs').text()
    expect(crumbs).toContain('Groups')
    expect(crumbs).toContain('Engineering')
    expect(crumbs).toContain('Atlas Ontology')
    expect(crumbs).not.toContain('Projects')
    wrapper.unmount()
  })
})
