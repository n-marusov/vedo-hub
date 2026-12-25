// Validates: REQ-FR-org.organization.project-creation
// Validates: US-org.projects.create
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: REQ-NFR-ui.usability.accessibility
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw, pushMock } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'project-create',
    path: '/dashboard/projects/new',
    params: {} as Record<string, string>,
    query: {} as Record<string, string>
  },
  pushMock: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({ push: pushMock, replace: vi.fn() })
  }
})

vi.mock('@/api/org', () => ({
  listGroups: vi.fn().mockResolvedValue([{ id: 'g1', name: 'Group 1', slug: 'group-1' }]),
  createProject: vi.fn().mockResolvedValue({ id: 'new-p1', ontologyId: 'o1' }),
  getProject: vi.fn().mockResolvedValue({ id: 'p1', name: 'Atlas' })
}))

vi.mock('@/api/social', () => ({
  listIssues: vi.fn().mockResolvedValue([]),
  listIssueTemplates: vi.fn().mockResolvedValue([]),
  createIssue: vi.fn().mockResolvedValue({})
}))

vi.mock('@/api/agent', () => ({
  listSandboxes: vi.fn().mockResolvedValue([]),
  getSandbox: vi.fn(),
  getAgentPolicy: vi.fn().mockResolvedValue({ allowed_scopes: [], denied_scopes: [] }),
  getAgentAudit: vi.fn().mockResolvedValue([])
}))

describe('Form validation and headings', () => {
  beforeEach(() => {
    pushMock.mockReset()
    routeStateRaw.params = {}
    Element.prototype.scrollIntoView = vi.fn()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('should focus and scroll to first invalid field when create project form is submitted empty', async () => {
    const CreateProjectPage = (await import('@/pages/CreateProjectPage.vue')).default
    const wrapper = mountWithProviders(CreateProjectPage, { attachTo: document.body })
    await waitForQuery()
    await nextTick()

    await wrapper.get('.cpp-btn-create').trigger('click')
    await flushPromises()
    await nextTick()

    expect(document.activeElement?.id).toBe('cpp-group-select')
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('should expose an error summary linked to invalid inputs', async () => {
    const CreateProjectPage = (await import('@/pages/CreateProjectPage.vue')).default
    const wrapper = mountWithProviders(CreateProjectPage, { attachTo: document.body })
    await waitForQuery()
    await nextTick()

    await wrapper.get('.cpp-btn-create').trigger('click')
    await flushPromises()
    await nextTick()

    const summary = wrapper.get('[data-testid="create-project-error-summary"]')
    const links = summary.findAll('a')
    expect(links.length).toBeGreaterThanOrEqual(2)
    expect(links[0].attributes('href')).toBe('#cpp-group-select')
    expect(links[1].attributes('href')).toBe('#cpp-project-name')
    expect(wrapper.get('#cpp-group-select').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#cpp-project-name').attributes('aria-describedby')).toBe('cpp-name-error')
    wrapper.unmount()
  })

  it('should render one new-issue action and one cancel action when issue form is open', async () => {
    routeStateRaw.params = { id: 'p1' }
    routeStateRaw.name = 'project-issues'
    const IssuesPage = (await import('@/pages/IssuesPage.vue')).default
    const wrapper = mountWithProviders(IssuesPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const newButtonsClosed = wrapper.findAll('[data-testid="issues-new-button"]')
    expect(newButtonsClosed.length).toBe(1)
    expect(wrapper.find('[data-testid="issue-create-button"]').exists()).toBe(false)

    await newButtonsClosed[0].trigger('click')
    await nextTick()

    expect(wrapper.find('[data-testid="issues-new-button"]').exists()).toBe(false)
    expect(wrapper.findAll('[data-testid="issue-form-card"]').length).toBe(1)
    expect(wrapper.findAll('[data-testid="issue-cancel"]').length).toBe(1)
    const headerActions = wrapper.find('.page-header__actions')
    if (headerActions.exists()) {
      expect(headerActions.text().trim()).toBe('')
    }
    wrapper.unmount()
  })

  it('should render a single H1 on issues and agent pages', async () => {
    routeStateRaw.params = { id: 'p1' }
    const IssuesPage = (await import('@/pages/IssuesPage.vue')).default
    const issuesWrapper = mountWithProviders(IssuesPage)
    await waitForQuery()
    await flushPromises()
    expect(issuesWrapper.findAll('h1').length).toBe(1)
    const issueH2 = issuesWrapper.findAll('h2').map((heading) => heading.text())
    expect(issueH2).not.toContain(issuesWrapper.get('h1').text())
    issuesWrapper.unmount()

    const AgentSandboxPage = (await import('@/pages/AgentSandboxPage.vue')).default
    const agentWrapper = mountWithProviders(AgentSandboxPage)
    await waitForQuery()
    await flushPromises()
    expect(agentWrapper.findAll('h1').length).toBe(1)
    const agentH2 = agentWrapper.findAll('h2').map((heading) => heading.text())
    expect(agentH2).not.toContain(agentWrapper.get('h1').text())
    agentWrapper.unmount()
  })
})
