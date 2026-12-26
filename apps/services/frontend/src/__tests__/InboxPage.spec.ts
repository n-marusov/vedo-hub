// Validates: REQ-FR-ui.experience.notification-inbox
// Validates: US-team.comments.mention
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { type VueWrapper, flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const push = vi.fn()
const replace = vi.fn()

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRouter: () => ({ push, replace }),
    useRoute: () => ({ query: {}, params: {} })
  }
})

vi.mock('@/api/inbox', () => ({
  listInbox: vi.fn(),
  getInboxCounters: vi.fn(),
  markInboxRead: vi.fn(),
  markInboxDone: vi.fn()
}))

const items = [
  {
    id: 'in-1',
    kind: 'review_requested' as const,
    title: 'Review requested: Add compliance',
    subtitle: 'ProductOntology !1',
    projectId: 'ont-1',
    mergeRequestIid: 1,
    createdAt: '2026-12-22T09:30:00Z',
    read: false,
    done: false
  },
  {
    id: 'in-2',
    kind: 'mention' as const,
    title: 'Alice mentioned you',
    subtitle: 'Check the rule',
    projectId: 'ont-1',
    mergeRequestIid: 1,
    commentId: 'c-1',
    createdAt: '2026-12-22T09:20:00Z',
    read: false,
    done: false
  }
]

describe('InboxPage', () => {
  let activeWrapper: VueWrapper | null = null

  beforeEach(async () => {
    vi.clearAllMocks()
    const inbox = await import('@/api/inbox')
    vi.mocked(inbox.listInbox).mockResolvedValue(items)
    vi.mocked(inbox.getInboxCounters).mockResolvedValue({
      unread: 2,
      reviewRequested: 1,
      mentions: 1,
      returned: 0,
      failedValidation: 0,
      waitingForMe: 0
    })
    vi.mocked(inbox.markInboxRead).mockResolvedValue({
      ...items[0],
      read: true
    })
    vi.mocked(inbox.markInboxDone).mockResolvedValue({
      ...items[0],
      done: true
    })
  })

  afterEach(() => {
    activeWrapper?.unmount()
    activeWrapper = null
    document.body.innerHTML = ''
  })

  async function renderPage() {
    const InboxPage = (await import('@/pages/InboxPage.vue')).default
    const wrapper = mountWithProviders(InboxPage)
    activeWrapper = wrapper
    await flushPromises()
    await nextTick()
    return wrapper
  }

  it('should render items, filters, result count, and unread counter', async () => {
    // given/when: inbox page loads
    const wrapper = await renderPage()

    // then: items and live counters are present
    expect(wrapper.find('[data-testid="inbox-page"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="inbox-result-count"]').text()).toContain('2')
    expect(wrapper.get('[data-testid="inbox-unread-count"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="inbox-item-in-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="inbox-filter-mentions"]').exists()).toBe(true)
  })

  it('should filter items when a filter is selected', async () => {
    // given: inbox page loaded
    const { listInbox } = await import('@/api/inbox')
    const wrapper = await renderPage()
    vi.mocked(listInbox).mockResolvedValueOnce([items[1]])

    // when: mentions filter is selected
    await wrapper.get('[data-testid="inbox-filter-mentions"]').trigger('click')
    await flushPromises()

    // then: API receives the filter and only matching item renders
    expect(listInbox).toHaveBeenLastCalledWith({ filter: 'mentions' })
    expect(wrapper.find('[data-testid="inbox-item-in-1"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="inbox-item-in-2"]').exists()).toBe(true)
    expect(replace).toHaveBeenCalledWith({
      query: { filter: 'mentions' }
    })
  })

  it('should mark an item read and done', async () => {
    // given: inbox page loaded
    const { markInboxRead, markInboxDone } = await import('@/api/inbox')
    const wrapper = await renderPage()

    // when: mark read and mark done are clicked
    await wrapper
      .get('[data-testid="inbox-item-in-1"] [data-testid="inbox-mark-read"]')
      .trigger('click')
    await wrapper
      .get('[data-testid="inbox-item-in-1"] [data-testid="inbox-mark-done"]')
      .trigger('click')
    await flushPromises()

    // then: both API mutations are called and state updates
    expect(markInboxRead).toHaveBeenCalledWith('in-1')
    expect(markInboxDone).toHaveBeenCalledWith('in-1')
    expect(wrapper.get('[data-testid="inbox-item-in-1"]').text()).toContain('done')
  })

  it('should navigate to a merge request deep link when an item is opened', async () => {
    // given: inbox page loaded
    const wrapper = await renderPage()

    // when: item is opened
    await wrapper.find('[data-testid="inbox-item-in-2"] .inbox-item__main').trigger('click')
    await flushPromises()

    // then: router navigates to the MR with comment anchor
    expect(push).toHaveBeenCalledWith('/project/ont-1/merge_requests/1#comment-c-1')
  })

  it('should navigate with j/k/Enter keyboard shortcuts', async () => {
    // given: inbox page loaded
    await renderPage()
    push.mockClear()

    // when: j moves selection and Enter opens the second item
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j' }))
    await nextTick()
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await flushPromises()

    // then: second item is opened
    expect(push).toHaveBeenCalledWith('/project/ont-1/merge_requests/1#comment-c-1')
  })

  it('should render error state when inbox API fails', async () => {
    // given: inbox API is unavailable
    const { listInbox } = await import('@/api/inbox')
    vi.mocked(listInbox).mockRejectedValue(new Error('Inbox unavailable'))

    // when: page loads
    const wrapper = await renderPage()

    // then: mapped error is shown honestly without leaking raw server text
    expect(wrapper.find('[data-testid="inbox-error-state"] [role="alert"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('The operation could not be completed')
    expect(wrapper.text()).not.toContain('Inbox unavailable')
  })

  it('should re-fetch inbox items when Retry is activated after a failure', async () => {
    // given: the first list request fails, the retry succeeds
    const { listInbox } = await import('@/api/inbox')
    vi.mocked(listInbox)
      .mockRejectedValueOnce(new Error('Inbox unavailable'))
      .mockResolvedValueOnce(items)
    const wrapper = await renderPage()

    // when: the error-state Retry button is activated
    expect(wrapper.find('[data-testid="inbox-retry"]').exists()).toBe(true)
    await wrapper.get('[data-testid="inbox-retry"]').trigger('click')
    await flushPromises()

    // then: the list is re-requested and items render
    expect(listInbox).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="inbox-item-in-1"]').exists()).toBe(true)
  })
})
