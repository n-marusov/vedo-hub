// Validates: REQ-FR-ui.experience.release-publishing
// Validates: REQ-FR-api.contract.rest-gitlab-alignment
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import PublishSnapshotDialog from '@/components/ontology/PublishSnapshotDialog.vue'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/api/releases', () => ({
  publishRelease: vi.fn()
}))

const TeleportStub = { template: '<div><slot /></div>' }

describe('PublishSnapshotDialog', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const releases = await import('@/api/releases')
    vi.mocked(releases.publishRelease).mockResolvedValue({
      id: 'rel-2',
      tagName: 'v1.0.0',
      name: 'v1.0.0',
      description: null,
      authorName: 'Alice Smith',
      createdAt: '2026-12-22T00:00:00Z',
      commitId: 'abc1234',
      publicUrl: '/public/onto-1',
      changelog: []
    })
  })

  function mountDialog(props: Record<string, unknown> = {}) {
    return mountWithProviders(PublishSnapshotDialog, {
      props: { open: true, ontologyId: 'onto-1', ...props },
      global: { stubs: { Teleport: TeleportStub } }
    })
  }

  it('should render when open is true', async () => {
    // given/when: dialog is open
    const wrapper = mountDialog()
    await nextTick()

    // then: form is rendered
    expect(wrapper.find('[data-testid="publish-dialog"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('Publish snapshot')
  })

  it('should show visibility select and version input', async () => {
    // given/when: dialog renders
    const wrapper = mountDialog()
    await nextTick()

    // then: required fields exist
    expect(wrapper.find('.form-select').exists()).toBe(true)
    expect(wrapper.find('[data-testid="publish-tag-input"]').exists()).toBe(true)
  })

  it('should disable Publish button when version is empty', async () => {
    // given/when: dialog renders without version
    const wrapper = mountDialog()
    await nextTick()

    // then: publish is disabled
    expect(wrapper.get('[data-testid="publish-submit"]').attributes('disabled')).toBeDefined()
  })

  it('should enable publish when version is entered', async () => {
    // given: dialog open
    const wrapper = mountDialog()
    await nextTick()

    // when: version is entered
    await wrapper.get('[data-testid="publish-tag-input"]').setValue('v1.0.0')
    await nextTick()

    // then: publish is enabled and URL is pending until backend responds
    expect(wrapper.get('[data-testid="publish-submit"]').attributes('disabled')).toBeUndefined()
    expect((wrapper.get('#publish-url').element as HTMLInputElement).value).toBe(
      'Returned by backend after publishing'
    )
  })

  it('should publish through typed releases API and emit release', async () => {
    // given: dialog open with version and description
    const { publishRelease } = await import('@/api/releases')
    const wrapper = mountDialog()
    await wrapper.get('[data-testid="publish-tag-input"]').setValue('v1.0.0')

    // when: publish is clicked
    await wrapper.get('[data-testid="publish-submit"]').trigger('click')
    await flushPromises()

    // then: typed API is called with tag/visibility and event includes release
    expect(publishRelease).toHaveBeenCalledWith('onto-1', {
      tagName: 'v1.0.0',
      visibility: 'public',
      description: undefined
    })
    expect(wrapper.emitted('published')?.[0]?.[0]).toBe('v1.0.0')
    expect(wrapper.emitted('published')?.[0]?.[1]).toMatchObject({
      id: 'rel-2',
      publicUrl: '/public/onto-1'
    })
  })

  it('should show unavailable error without closing dialog', async () => {
    // given: releases endpoint is planned/unavailable
    const { publishRelease } = await import('@/api/releases')
    const { ApiUnavailableError } = await import('@/api/errors')
    vi.mocked(publishRelease).mockRejectedValue(
      new ApiUnavailableError({ message: 'Releases planned' })
    )
    const wrapper = mountDialog()
    await wrapper.get('[data-testid="publish-tag-input"]').setValue('v1.0.0')

    // when: publish is clicked
    await wrapper.get('[data-testid="publish-submit"]').trigger('click')
    await flushPromises()

    // then: error is shown and dialog stays open
    expect(wrapper.find('[data-testid="publish-error"]').exists()).toBe(true)
    expect(wrapper.emitted('published')).toBeUndefined()
  })
})
