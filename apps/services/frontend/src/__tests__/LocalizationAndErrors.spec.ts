import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
// Validates: REQ-NFR-doc.usability.localization-language-policy
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: ADR-DES.UI.error-feedback-strategy
// Validates: REQ-FR-ui.experience.gui-implementation
import {
  mountWithProviders,
  resetMockResults,
  setMockOperationResult,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { ApiError } from '@/api/errors'
import { useI18n } from '@/composables/useI18n'
import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { routeStateRaw } = vi.hoisted(() => ({
  routeStateRaw: {
    name: 'ontology-versioning',
    path: '/project/p1/versioning/commits',
    params: { id: 'p1', view: 'commits' } as Record<string, string>,
    query: {} as Record<string, string>
  }
}))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  const { reactive: makeReactive } = await import('vue')
  return {
    ...actual,
    useRoute: () => makeReactive(routeStateRaw),
    useRouter: () => ({
      push: vi.fn(),
      replace: vi.fn(),
      isReady: vi.fn().mockResolvedValue(undefined)
    })
  }
})

vi.mock('@/api/versioning', () => ({
  listCommits: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  listBranches: vi.fn().mockResolvedValue({ items: [], total: 0 }),
  listTags: vi.fn().mockResolvedValue([]),
  compareRevisions: vi.fn().mockResolvedValue({ changes: [], additions: 0, deletions: 0 })
}))

vi.mock('@/api/merge-requests', () => ({
  listMergeRequests: vi.fn().mockResolvedValue([])
}))

vi.mock('@/api/org', () => ({
  getProject: vi.fn().mockResolvedValue({ id: 'p1', name: 'Atlas', slug: 'atlas' })
}))

vi.mock('@/api/social', () => ({
  getPublicProfile: vi.fn(),
  listPublicOntologies: vi.fn().mockResolvedValue([]),
  listSponsorshipTiers: vi.fn().mockResolvedValue([]),
  createSponsorship: vi.fn()
}))

vi.mock('@/composables/usePublicOntology', async () => {
  const { ref } = await import('vue')
  const state = {
    loading: ref(true),
    error: ref<string | null>(null),
    metadata: ref<Record<string, unknown> | null>(null),
    classTree: ref([]),
    properties: ref([]),
    selectedClassId: ref<string | null>(null),
    selectClass: vi.fn(),
    reload: vi.fn()
  }
  return {
    usePublicOntology: () => state,
    __publicState: state
  }
})

describe('Localization and user-facing errors', () => {
  beforeEach(() => {
    routeStateRaw.params = { id: 'p1', view: 'commits' }
    routeStateRaw.path = '/project/p1/versioning/commits'
    routeStateRaw.name = 'ontology-versioning'
    resetMockResults()
  })

  afterEach(async () => {
    resetMockResults()
    await useI18n().setLocale('en')
    vi.clearAllMocks()
  })

  it('should render localized versioning title when locale is ru', async () => {
    await useI18n().setLocale('ru')
    const VersioningPage = (await import('@/pages/VersioningPage.vue')).default
    const wrapper = mountWithProviders(VersioningPage)
    await waitForQuery()
    await nextTick()

    const text = wrapper.text()
    expect(text).toContain('История коммитов')
    expect(text).not.toContain('versioning.title')
    wrapper.unmount()
  })

  it('should not expose raw ApolloError text when versioning graph fails', async () => {
    routeStateRaw.params = { id: 'p1', view: 'graph' }
    routeStateRaw.path = '/project/p1/versioning/graph'
    setMockOperationResult(
      'GraphNeighborhood',
      null,
      new Error('Request failed with status code 500')
    )
    const VersioningPage = (await import('@/pages/VersioningPage.vue')).default
    const wrapper = mountWithProviders(VersioningPage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const text = wrapper.text()
    expect(text).not.toContain('Request failed with status code')
    expect(text).not.toContain('ApolloError')
    wrapper.unmount()
  })

  it('should show published banner only when public ontology data is loaded', async () => {
    const publicModule = (await import('@/composables/usePublicOntology')) as unknown as {
      __publicState: {
        loading: { value: boolean }
        error: { value: string | null }
        metadata: { value: Record<string, unknown> | null }
      }
    }
    const PublicOntologyPage = (await import('@/pages/PublicOntologyPage.vue')).default
    const wrapper = mountWithProviders(PublicOntologyPage)
    await nextTick()
    expect(wrapper.find('.public-banner').exists()).toBe(false)

    publicModule.__publicState.loading.value = false
    publicModule.__publicState.error.value = 'failed'
    await nextTick()
    expect(wrapper.find('.public-banner').exists()).toBe(false)

    publicModule.__publicState.error.value = null
    publicModule.__publicState.metadata.value = {
      id: 'p1',
      name: 'Published Atlas',
      publishedAt: '2026-01-01',
      classCount: 1,
      propertyCount: 1,
      individualCount: 1
    }
    await nextTick()
    expect(wrapper.find('.public-banner').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should map 404 author profile to not-found message with retry', async () => {
    routeStateRaw.params = { handle: 'alice' }
    routeStateRaw.path = '/authors/alice'
    routeStateRaw.name = 'author-profile'
    const social = await import('@/api/social')
    vi.mocked(social.getPublicProfile).mockRejectedValue(
      new ApiError('not_found', { status: 404, message: 'Request failed with status code 404' })
    )
    const AuthorProfilePage = (await import('@/pages/AuthorProfilePage.vue')).default
    const wrapper = mountWithProviders(AuthorProfilePage)
    await waitForQuery()
    await flushPromises()
    await nextTick()

    const text = wrapper.text()
    expect(text).toContain('Author not found')
    expect(text).not.toContain('Request failed with status code 404')
    expect(wrapper.find('[data-testid="author-profile-retry"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should keep ru and en locale key sets in parity', () => {
    const root = process.cwd()
    const ru = JSON.parse(readFileSync(resolve(root, 'src/locales/ru.json'), 'utf8')) as Record<
      string,
      string
    >
    const en = JSON.parse(readFileSync(resolve(root, 'src/locales/en.json'), 'utf8')) as Record<
      string,
      string
    >
    expect(Object.keys(en).filter((key) => !(key in ru))).toEqual([])
    expect(Object.keys(ru).filter((key) => !(key in en))).toEqual([])
    expect(ru['versioning.title']).toBeTruthy()
  })
})
