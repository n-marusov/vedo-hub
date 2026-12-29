// Validates: REQ-FR-ui.experience.gui-implementation
// Regression: Publish is no longer part of the editor top toolbar.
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
          id: 'ont-1',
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

describePage('OntologyWorkspacePublish', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  it('should not render Publish in the top toolbar and keep only branch, AI import and Commit', async () => {
    // given/when: the workspace is loaded on the working branch
    const wrapper = mountWithProviders(OntologyWorkspace, {
      global: {
        stubs: {
          CreateClassDialog: true,
          CreatePropertyDialog: true,
          CreateIndividualDialog: true,
          GraphVisualization: true,
          AiSuggestionPanel: true
        }
      }
    })
    await waitForQuery()
    await nextTick()

    // then: the top toolbar exposes only the three requested actions
    const toolbar = wrapper.get('.ontology-toolbar')
    expect(toolbar.find('[data-testid="workspace-publish"]').exists()).toBe(false)
    expect(toolbar.find('[data-testid="workspace-save"]').exists()).toBe(false)
    expect(toolbar.find('[data-testid="workspace-ai-import"]').exists()).toBe(true)
    expect(toolbar.find('[data-testid="workspace-commit"]').exists()).toBe(true)
    expect(toolbar.find('[data-testid="revision-context-trigger"]').exists()).toBe(true)
  })
})
