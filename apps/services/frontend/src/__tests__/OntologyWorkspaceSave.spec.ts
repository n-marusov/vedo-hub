// Validates: REQ-FR-ui.experience.gui-implementation
// Tests: the editor top toolbar no longer exposes Save; Commit remains the action.
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import OntologyWorkspace from '@/pages/OntologyWorkspace.vue'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('axios', () => {
  const responseFor = (url: string) => {
    if (url.includes('/repository/branches')) return { data: { items: [], total: 0 } }
    if (url.includes('/versioning/tags')) return { data: [] }
    if (url.includes('/repository/commits')) {
      return { data: { items: [], total: 0, page: 0, perPage: 20 } }
    }
    if (url.includes('/projects/')) {
      return {
        data: {
          id: 'test',
          name: 'Test Ontology',
          default_branch: 'main',
          head_commit: 'abc1234'
        }
      }
    }
    return { data: {} }
  }
  const mockInstance = {
    get: vi.fn((url: string) => Promise.resolve(responseFor(url))),
    request: vi.fn((config: { url?: string }) => Promise.resolve(responseFor(config.url ?? ''))),
    post: vi.fn().mockResolvedValue({ data: {} }),
    put: vi.fn().mockResolvedValue({ data: {} }),
    delete: vi.fn().mockResolvedValue({ data: {} }),
    create: vi.fn().mockReturnThis(),
    isAxiosError: vi.fn().mockReturnValue(false),
    interceptors: {
      request: { use: vi.fn() },
      response: { use: vi.fn() }
    }
  }
  return {
    default: mockInstance,
    create: vi.fn().mockReturnValue(mockInstance),
    get: mockInstance.get,
    post: mockInstance.post
  }
})

describePage('OntologyWorkspaceSave', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  it('should render the workspace page and commit action without a Save button', async () => {
    const wrapper = mountWithProviders(OntologyWorkspace)
    await waitForQuery()
    await nextTick()
    // then: page renders, toolbar keeps Commit, and the obsolete Save button is absent
    expect(wrapper.find('.workspace-page').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-save"]').exists()).toBe(false)
    expect(wrapper.find('.toolbar-btn--primary').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-commit"]').exists()).toBe(true)
  })
})
