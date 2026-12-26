// Validates: REQ-FR-org.organization.project-creation
// Validates: REQ-NFR-security.functional-suitability.organization-access-model
// Validates: ADR-DES.API.organization-rest-endpoints
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { clearProjectContextCache } from '@/composables/useProjectContext'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { routeState, listMembersMock, updateMemberRoleMock, removeMemberMock, getProjectMock } =
  vi.hoisted(() => ({
    routeState: {
      params: { id: 'p1' } as Record<string, string>,
      query: {} as Record<string, string>
    },
    listMembersMock: vi.fn(),
    updateMemberRoleMock: vi.fn(),
    removeMemberMock: vi.fn(),
    getProjectMock: vi.fn()
  }))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

vi.mock('@/api/org', () => ({
  listMembers: listMembersMock,
  updateMemberRole: updateMemberRoleMock,
  removeMember: removeMemberMock,
  getProject: getProjectMock
}))

const members = [
  { userId: 'user-alice', username: 'alice', avatarUrl: null, role: 'Owner', addedAt: null },
  { userId: 'user-bob', username: null, avatarUrl: null, role: 'Viewer', addedAt: null }
]

async function mountPage() {
  const MembersPage = (await import('@/pages/MembersPage.vue')).default
  const wrapper = mountWithProviders(MembersPage)
  await waitForQuery()
  await flushPromises()
  return wrapper
}

describe('MembersPage project context and actions', () => {
  beforeEach(() => {
    clearProjectContextCache()
    listMembersMock.mockReset()
    updateMemberRoleMock.mockReset()
    removeMemberMock.mockReset()
    getProjectMock.mockReset()
    routeState.params = { id: 'p1' }
    getProjectMock.mockResolvedValue({ id: 'p1', name: 'Atlas Onology' })
    listMembersMock.mockResolvedValue(members.map((member) => ({ ...member })))
  })

  afterEach(() => {
    clearProjectContextCache()
  })

  it('should render server-provided member identity without fabricated email', async () => {
    const wrapper = await mountPage()
    const text = wrapper.text()
    expect(text).toContain('alice')
    expect(text).toContain('user-bob')
    expect(text).not.toContain('@vedo.local')
    expect(wrapper.find('.mail-col').exists()).toBe(false)
    expect(text).not.toContain('ProductOntology')
    expect(text).toContain('Atlas Onology')
    wrapper.unmount()
  })

  it('should include Projects and project context in the breadcrumb hierarchy', async () => {
    const wrapper = await mountPage()
    const crumbs = wrapper.get('.breadcrumbs').text()
    expect(crumbs).toContain('Projects')
    expect(crumbs).toContain('Atlas Onology')
    expect(crumbs.indexOf('Projects')).toBeLessThan(crumbs.indexOf('Atlas Onology'))
    wrapper.unmount()
  })

  it('should call updateMemberRole and keep the new role when the API succeeds', async () => {
    updateMemberRoleMock.mockResolvedValue({
      userId: 'user-alice',
      username: 'alice',
      avatarUrl: null,
      role: 'Editor',
      addedAt: null
    })
    const wrapper = await mountPage()
    const editButtons = wrapper.findAll('.row-actions button')
    await editButtons[0].trigger('click')
    await flushPromises()

    const select = wrapper.find('.role-select')
    await select.setValue('Editor')
    await flushPromises()

    expect(updateMemberRoleMock).toHaveBeenCalledWith('p1', 'user-alice', 'Editor')
    expect(wrapper.find('.role-pill').text()).toContain('Editor')
    wrapper.unmount()
  })

  it('should restore the member row when role update fails', async () => {
    updateMemberRoleMock.mockRejectedValue(new Error('failed'))
    const wrapper = await mountPage()
    const editButtons = wrapper.findAll('.row-actions button')
    await editButtons[0].trigger('click')
    await flushPromises()

    await wrapper.find('.role-select').setValue('Editor')
    await flushPromises()

    expect(updateMemberRoleMock).toHaveBeenCalled()
    expect(wrapper.find('.role-pill').text()).toContain('Owner')
    expect(wrapper.text()).toContain('Failed to update the member role')
    wrapper.unmount()
  })

  it('should call removeMember and remove the row when the API succeeds', async () => {
    removeMemberMock.mockResolvedValue(undefined)
    const wrapper = await mountPage()
    const rowsBefore = wrapper.findAll('.table-row').length
    const actions = wrapper.findAll('.row-actions')
    const removeButton = actions[1].findAll('button')[1]
    await removeButton.trigger('click')
    await flushPromises()

    const confirmButton = document.querySelector('.dialog-confirm-btn') as HTMLElement | null
    expect(confirmButton).not.toBeNull()
    confirmButton?.click()
    await flushPromises()

    expect(removeMemberMock).toHaveBeenCalledWith('p1', 'user-bob')
    expect(wrapper.findAll('.table-row').length).toBe(rowsBefore - 1)
    expect(wrapper.text()).not.toContain('user-bob')
    wrapper.unmount()
  })
})
