// Validates: REQ-NFR-ui.usability.accessibility
// Validates: REQ-NFR-ui.usability.design-system-consistency
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-FR-ui.experience.sparql-gui-search
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import StarButton from '@/components/organisms/StarButton.vue'
import ProjectRow from '@/components/projects/ProjectRow.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeState, listMembersMock } = vi.hoisted(() => ({
  routeState: { params: {} as Record<string, string>, query: {} as Record<string, string> },
  listMembersMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRoute: () => routeState }
})

vi.mock('@/api/org', () => ({
  listMembers: listMembersMock,
  updateMemberRole: vi.fn(),
  removeMember: vi.fn(),
  addMember: vi.fn()
}))

describe('Shared controls accessibility', () => {
  beforeEach(() => {
    routeState.params = {}
    routeState.query = {}
    listMembersMock.mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should render disabled primary button with disabled token class and aria-disabled', () => {
    const wrapper = mountWithProviders(PrimaryButton, {
      props: { disabled: true },
      slots: { default: 'Save' }
    })
    const button = wrapper.find('button')
    expect(button.attributes('disabled')).toBeDefined()
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.classes()).toContain('btn--disabled')
    wrapper.unmount()
  })

  it('should expose labeled project counters and star count', () => {
    const wrapper = mountWithProviders(ProjectRow, {
      props: {
        project: {
          id: 'p1',
          slug: 'p1',
          name: 'Product',
          visibility: 'private',
          description: '',
          tags: [],
          stars: 5,
          forks: 2,
          mergeRequests: 1,
          created: '',
          verified: false,
          logoLetter: 'P'
        }
      }
    })
    const text = wrapper.text()
    expect(text).toContain('Stars: 5')
    expect(text).toContain('Forks: 2')
    expect(text).toContain('Merge requests: 1')
    wrapper.unmount()

    const star = mountWithProviders(StarButton, { props: { starred: false, count: 7 } })
    const button = star.find('button')
    expect(button.attributes('aria-label')).toContain('7')
    expect(button.attributes('aria-label')).toBeTruthy()
    expect(button.findAll('[aria-hidden="true"]').length).toBeGreaterThanOrEqual(2)
    star.unmount()
  })

  it('should keep select placeholder visually distinct from a selected option', async () => {
    const wrapper = mountWithProviders(Select, {
      props: {
        label: 'Group',
        placeholder: 'Select group',
        modelValue: '',
        options: [{ value: 'g1', label: 'Group 1' }]
      }
    })
    const select = wrapper.find('select')
    expect(select.classes()).toContain('select--placeholder')
    const placeholderOption = wrapper.find('option[value=""]')
    expect(placeholderOption.attributes('disabled')).toBeDefined()

    await wrapper.setProps({ modelValue: 'g1' })
    expect(wrapper.find('select').classes()).not.toContain('select--placeholder')
    wrapper.unmount()
  })

  it('should give icon-only member actions accessible names', async () => {
    routeState.params = { id: 'p1' }
    listMembersMock.mockResolvedValue([
      { userId: 'u1', username: 'alice', role: 'Owner' },
      { userId: 'u2', username: 'bob', role: 'Editor' }
    ])
    const MembersPage = (await import('@/pages/MembersPage.vue')).default
    const wrapper = mountWithProviders(MembersPage)
    await waitForQuery()
    await nextTick()

    const actions = wrapper.findAll('.row-actions button')
    expect(actions.length).toBeGreaterThanOrEqual(2)
    for (const action of actions) {
      expect(action.attributes('aria-label')).toBeTruthy()
    }
    wrapper.unmount()
  })
})
