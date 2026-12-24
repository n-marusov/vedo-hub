import { mountWithProviders } from '@/__tests__/setup/mock-providers'
// Validates: REQ-FR-ui.experience.semantic-diff-review
// Validates: REQ-FR-ui.experience.ontology-mental-model
import type * as CommentsModule from '@/api/comments'
import SemanticDiffView from '@/components/organisms/SemanticDiffView.vue'
import type { SemanticChange } from '@/types/diff'
import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/api/comments', async (importOriginal) => {
  const actual = await importOriginal<typeof CommentsModule>()
  return {
    ...actual,
    listComments: vi.fn(),
    createComment: vi.fn(),
    createMergeRequestComment: vi.fn(),
    resolveCommentThread: vi.fn(),
    unresolveCommentThread: vi.fn(),
    listMergeRequestComments: vi.fn()
  }
})

const changes: SemanticChange[] = [
  {
    entityId: 'class-1',
    entityType: 'class',
    entityLabel: 'Person',
    changeType: 'added',
    field: 'rdfs:label',
    oldValue: null,
    newValue: 'Person'
  },
  {
    entityId: 'prop-1',
    entityType: 'property',
    entityLabel: 'hasName',
    changeType: 'modified',
    field: 'rdfs:domain',
    oldValue: 'Thing',
    newValue: 'Person'
  },
  {
    entityId: 'class-2',
    entityType: 'class',
    entityLabel: 'Legacy',
    changeType: 'removed',
    field: 'rdfs:label',
    oldValue: 'Legacy',
    newValue: null
  },
  {
    entityId: 'ax-1',
    entityType: 'axiom',
    entityLabel: 'Disjoint',
    changeType: 'modified',
    field: 'expression',
    oldValue: 'A',
    newValue: 'B',
    conflict: true
  },
  {
    entityId: 'ax-2',
    entityType: 'axiom',
    entityLabel: 'Invalid',
    changeType: 'modified',
    field: 'expression',
    oldValue: 'C',
    newValue: 'D',
    error: true
  }
]

function mountDiff(overrides: Record<string, unknown> = {}) {
  return mountWithProviders(SemanticDiffView, {
    props: {
      changes,
      baseRef: 'abc1234',
      targetRef: 'def5678',
      ...overrides
    }
  })
}

describe('SemanticDiffView', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('should group changes by entity type with counts', () => {
    // given: mixed class/property/axiom changes
    const wrapper = mountDiff()

    // then: groups show their counts
    expect(wrapper.get('[data-testid="diff-group-classes"]').text()).toContain('2')
    expect(wrapper.get('[data-testid="diff-group-properties"]').text()).toContain('1')
    expect(wrapper.get('[data-testid="diff-group-axioms"]').text()).toContain('2')
    expect(wrapper.find('[data-testid="diff-group-individuals"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('Showing 5 change(s)')
  })

  it('should show status as text and icon, not color alone', () => {
    // given: diff with added/removed/modified changes
    const wrapper = mountDiff()

    // then: each status has a readable label
    expect(wrapper.get('[data-testid="diff-entity-class-1"]').text()).toContain('added')
    expect(wrapper.get('[data-testid="diff-entity-class-2"]').text()).toContain('removed')
    expect(wrapper.get('[data-testid="diff-entity-prop-1"]').text()).toContain('modified')
    expect(wrapper.get('[data-testid="diff-detail"]').text()).toContain('added')
  })

  it('should filter entities by search query', async () => {
    // given: semantic diff is rendered
    const wrapper = mountDiff()

    // when: user searches for an entity label
    await wrapper.get('[data-testid="diff-search"]').setValue('Legacy')
    await nextTick()

    // then: only matching entity remains
    expect(wrapper.get('[data-testid="diff-group-classes"]').text()).toContain('1')
    expect(wrapper.find('[data-testid="diff-group-properties"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="diff-entity-class-2"]').exists()).toBe(true)
  })

  it('should filter conflicts and errors', async () => {
    // given: diff contains one conflict and one error
    const wrapper = mountDiff()

    // when: conflict filter is selected
    await wrapper.get('[data-testid="diff-filter"]').setValue('conflicts')
    await nextTick()

    // then: only conflict change remains
    expect(wrapper.find('[data-testid="diff-entity-ax-1"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="diff-entity-ax-2"]').exists()).toBe(false)

    // when: error filter is selected
    await wrapper.get('[data-testid="diff-filter"]').setValue('errors')
    await nextTick()

    // then: only error change remains
    expect(wrapper.find('[data-testid="diff-entity-ax-2"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="diff-entity-ax-1"]').exists()).toBe(false)
  })

  it('should swap base and target revisions', async () => {
    // given: diff with base and target refs
    const wrapper = mountDiff()

    // when: swap is clicked
    await wrapper.get('[data-testid="diff-swap"]').trigger('click')

    // then: labels swap and swap event is emitted
    expect(wrapper.get('[data-testid="diff-base-ref"]').text()).toContain('def5678')
    expect(wrapper.get('[data-testid="diff-target-ref"]').text()).toContain('abc1234')
    expect(wrapper.emitted('swap')?.[0]?.[0]).toEqual({
      base: 'def5678',
      target: 'abc1234'
    })
  })

  it('should toggle semantic and raw diff modes', async () => {
    // given: semantic mode by default
    const wrapper = mountDiff()
    expect(wrapper.get('[data-testid="semantic-diff"]').attributes('data-mode')).toBe('semantic')

    // when: raw mode is selected
    await wrapper.get('[data-testid="diff-mode-raw"]').trigger('click')

    // then: root mode and raw content update
    expect(wrapper.get('[data-testid="semantic-diff"]').attributes('data-mode')).toBe('raw')
    expect(wrapper.find('[data-testid="diff-raw"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="diff-raw"]').text()).toContain('Person')
  })

  it('should render loading, empty, and error states', () => {
    // given/then: loading state
    const loadingWrapper = mountDiff({ loading: true })
    expect(loadingWrapper.find('[data-testid="diff-loading"]').exists()).toBe(true)

    // given/then: empty state
    const emptyWrapper = mountDiff({ changes: [] })
    expect(emptyWrapper.find('[data-testid="diff-empty"]').exists()).toBe(true)

    // given/then: error state
    const errorWrapper = mountDiff({ error: 'Diff unavailable' })
    expect(errorWrapper.find('[data-testid="diff-error"]').text()).toContain('Diff unavailable')
  })

  it('should add, reply to, and resolve inline comments when ontologyId is provided', async () => {
    // given: comments API returns an empty list initially
    const { listComments, createComment, resolveCommentThread } = await import('@/api/comments')
    vi.mocked(listComments).mockResolvedValue({
      comments: [],
      total: 0,
      page: 1,
      pageSize: 50
    })
    vi.mocked(createComment).mockResolvedValue({
      id: 'comment-1',
      author: 'alice',
      authorName: 'Alice Smith',
      text: 'Please clarify',
      entityId: 'class-1',
      entityType: 'class',
      parentCommentId: null,
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z'
    })
    vi.mocked(resolveCommentThread).mockResolvedValue({
      id: 'comment-1',
      author: 'alice',
      authorName: 'Alice Smith',
      text: 'Please clarify',
      entityId: 'class-1',
      entityType: 'class',
      parentCommentId: null,
      createdAt: '2026-12-22T00:00:00Z',
      updatedAt: '2026-12-22T00:00:00Z',
      resolved: true
    })

    // given: diff opened for an ontology entity
    const wrapper = mountDiff({ ontologyId: 'ont-1' })
    await flushPromises()

    // when: a comment is added
    await wrapper.get('[data-testid="diff-comment-input"]').setValue('Please clarify')
    await wrapper.get('[data-testid="diff-comment-add"]').trigger('click')
    await flushPromises()

    // then: comment API is called and the thread renders it
    expect(createComment).toHaveBeenCalledWith('ont-1', 'class-1', 'Please clarify')
    expect(wrapper.find('[data-testid="diff-comment-item-comment-1"]').exists()).toBe(true)

    // when: the comment is resolved
    await wrapper.get('[data-testid="diff-comment-resolve"]').trigger('click')
    await flushPromises()

    // then: resolve API is called and the resolved label is shown
    expect(resolveCommentThread).toHaveBeenCalledWith('ont-1', 'comment-1')
    expect(wrapper.text()).toContain('resolved')
  })

  it('should persist Viewed state per compare session', async () => {
    // given: diff is rendered
    const wrapper = mountDiff()
    const checkbox = wrapper.get('[data-testid="diff-viewed-class-1"]')
    expect((checkbox.element as HTMLInputElement).checked).toBe(false)

    // when: Viewed is checked
    await checkbox.setValue(true)

    // then: state is stored and restored after remount
    expect((checkbox.element as HTMLInputElement).checked).toBe(true)
    expect(localStorage.getItem('vedo-diff-viewed-abc1234..def5678')).toContain('class-1')
    const remounted = mountDiff()
    expect(
      (remounted.get('[data-testid="diff-viewed-class-1"]').element as HTMLInputElement).checked
    ).toBe(true)
  })
})
