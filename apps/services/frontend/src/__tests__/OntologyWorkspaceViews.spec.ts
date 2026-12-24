// @m5 — OntologyWorkspace three-view navigation spec (Q3).
// Validates: REQ-USR.UI.gui-implementation
// Verifies the Class Hierarchy / TBox Graph / ABox Graph navigation split:
// the switcher renders three tabs, the ClassTree organism renders in
// hierarchy view, and switching views shows the corresponding panel.
import {
  describePage,
  mountWithProviders,
  resetMockResults,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

// OntologyWorkspace uses axios.get() directly for fetchOntologyMeta(), and
// src/api/ai.ts calls axios.create() + interceptors at module load — the mock
// must provide a full instance (same shape as OntologyWorkspaceSave.spec.ts).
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

describePage('OntologyWorkspaceViews', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  async function mountWorkspace() {
    const OntologyWorkspace = (await import('@/pages/OntologyWorkspace.vue')).default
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
    return wrapper
  }

  it('should render the three-view navigation switcher', async () => {
    const wrapper = await mountWorkspace()
    const buttons = wrapper.findAll('.nav-switcher__btn')
    expect(buttons.length).toBe(3)
    // Hierarchy is the default active view.
    expect(wrapper.find('.nav-switcher__btn--active').text()).toContain('Class Hierarchy')
  })

  it('should render the ClassTree organism in hierarchy view', async () => {
    const wrapper = await mountWorkspace()
    // Default view is hierarchy — ClassTree renders the class panel.
    expect(wrapper.find('.class-tree').exists()).toBe(true)
    // ClassTree renders the mocked class "owl:Thing".
    expect(wrapper.text()).toContain('owl:Thing')
  })

  it('should switch to TBox graph view when TBox tab is clicked', async () => {
    const wrapper = await mountWorkspace()
    const tboxBtn = wrapper
      .findAll('.nav-switcher__btn')
      .find((b) => b.text().includes('TBox Graph'))
    if (!tboxBtn) throw new Error('TBox Graph tab not found')
    await tboxBtn.trigger('click')
    await nextTick()
    // TBox view shows the GraphVisualization stub; ClassTree is hidden.
    expect(wrapper.find('.class-tree').exists()).toBe(false)
    expect(wrapper.findComponent({ name: 'GraphVisualization' }).exists()).toBe(true)
  })

  it('should switch to ABox graph view when ABox tab is clicked', async () => {
    const wrapper = await mountWorkspace()
    const aboxBtn = wrapper
      .findAll('.nav-switcher__btn')
      .find((b) => b.text().includes('ABox Graph'))
    if (!aboxBtn) throw new Error('ABox Graph tab not found')
    aboxBtn.trigger('click')
    await nextTick()
    // ABox view shows 2D graph visualization (empty state when no individuals).
    expect(wrapper.find('.class-tree').exists()).toBe(false)
    expect(wrapper.find('.graph-empty').exists()).toBe(true)
  })
})
