// Regression test for KI-013: Workspace "Publish" must not be a no-op — it
// navigates to the project Releases page with ?publish=1 so the publish dialog
// opens there.
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import OntologyWorkspace from '@/pages/OntologyWorkspace.vue'
import { flushPromises } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn()
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  return {
    ...actual,
    useRoute: () => ({ params: { id: 'ont-1' }, query: {} }),
    useRouter: () => navigation
  }
})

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

  it('should navigate to the releases publish dialog when Publish is clicked', async () => {
    // given: the workspace is loaded on the working branch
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
    await flushPromises()
    await waitForQuery()
    await nextTick()

    // when: the Publish action is activated
    const publishButton = wrapper.get('[data-testid="workspace-publish"]')
    expect(publishButton.attributes('disabled')).toBeUndefined()
    await publishButton.trigger('click')
    await nextTick()

    // then: the releases page is opened with the publish query flag
    expect(navigation.push).toHaveBeenCalledWith({
      name: 'project-releases',
      params: { id: 'ont-1' },
      query: { publish: '1' }
    })
  })
})
