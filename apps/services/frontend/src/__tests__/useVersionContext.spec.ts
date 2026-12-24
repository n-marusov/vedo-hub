// Validates: REQ-FR-ui.experience.revision-context
// Validates: ADR-DES.UI.version-context-visibility-strategy
import type * as HttpModule from '@/api/http'
import type * as VersioningModule from '@/api/versioning'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpModule>()
  return { ...actual, apiRequest: vi.fn() }
})

vi.mock('@/api/versioning', async (importOriginal) => {
  const actual = await importOriginal<typeof VersioningModule>()
  return {
    ...actual,
    listRefs: vi.fn(),
    listCommits: vi.fn()
  }
})

import { apiRequest } from '@/api/http'
import { listCommits, listRefs } from '@/api/versioning'
import { useDraftState } from '@/composables/useDraftState'
import { setVersionRefChangeHandler, useVersionContext } from '@/composables/useVersionContext'

describe('useVersionContext', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
    useVersionContext().reset()
    useDraftState().reset()
    setVersionRefChangeHandler(null)
  })

  afterEach(() => {
    setVersionRefChangeHandler(null)
  })

  it('should load project-scoped metadata and expose working branch when loadFromRest succeeds', async () => {
    // given: project metadata endpoint returns default branch and head commit
    vi.mocked(apiRequest).mockResolvedValue({
      id: 'ont-1',
      default_branch: 'main',
      head_commit: 'abc1234'
    })

    // when: context is loaded
    const ctx = useVersionContext()
    await ctx.loadFromRest('ont-1')

    // then: project-scoped contract is used and read-only is false on HEAD
    expect(apiRequest).toHaveBeenCalledWith(
      'version-context',
      'getMetadata',
      expect.objectContaining({
        method: 'GET',
        url: '/projects/ont-1'
      }),
      expect.objectContaining({ ontologyId: 'ont-1' })
    )
    expect(ctx.workingBranch.value).toBe('main')
    expect(ctx.ref.value).toBe('main')
    expect(ctx.commit.value).toBe('abc1234')
    expect(ctx.isReadOnly.value).toBe(false)
  })

  it('should derive read-only state when restoring a non-HEAD ref from URL', async () => {
    // given: project metadata is available
    vi.mocked(apiRequest).mockResolvedValue({
      id: 'ont-1',
      default_branch: 'main',
      head_commit: 'abc1234'
    })

    // when: a tag ref is restored from the route query
    const ctx = useVersionContext()
    await ctx.loadFromRest('ont-1', { ref: 'v1.0.0', refType: 'tag' })

    // then: context points at the tag snapshot and marks workspace read-only
    expect(ctx.ref.value).toBe('v1.0.0')
    expect(ctx.refType.value).toBe('tag')
    expect(ctx.isReadOnly.value).toBe(true)
  })

  it('should block switching refs when draft is dirty unless forced', async () => {
    // given: a loaded context with unsaved draft changes
    vi.mocked(apiRequest).mockResolvedValue({
      id: 'ont-1',
      default_branch: 'main',
      head_commit: 'abc1234'
    })
    const ctx = useVersionContext()
    await ctx.loadFromRest('ont-1')
    useDraftState().setOntologyContext('ont-1')
    useDraftState().trackChange('label', 'old', 'new')
    const handler = vi.fn()
    setVersionRefChangeHandler(handler)

    // when: a non-forced switch is attempted
    const blocked = ctx.selectRef('feature/x', 'branch')

    // then: switch is blocked and the dirty draft remains intact
    expect(blocked).toBe(false)
    expect(ctx.ref.value).toBe('main')
    expect(ctx.dirty.value).toBe(true)
    expect(handler).not.toHaveBeenCalled()

    // when: the user explicitly confirms the switch
    const forced = ctx.selectRef('feature/x', 'branch', { force: true })

    // then: ref changes, handler receives it, and session stores it
    expect(forced).toBe(true)
    expect(ctx.ref.value).toBe('feature/x')
    expect(ctx.isReadOnly.value).toBe(true)
    expect(handler).toHaveBeenCalledWith('feature/x', 'branch')
    expect(sessionStorage.getItem('vedo-version-ref-ont-1')).toBe('feature/x')
  })

  it('should return to working branch and clear read-only state', async () => {
    // given: context is viewing a tag snapshot
    vi.mocked(apiRequest).mockResolvedValue({
      id: 'ont-1',
      default_branch: 'main',
      head_commit: 'abc1234'
    })
    const ctx = useVersionContext()
    await ctx.loadFromRest('ont-1')
    ctx.selectRef('v1.0.0', 'tag', { force: true })

    // when: returnToBranch is called
    const returned = ctx.returnToBranch()

    // then: working branch is active and session ref is cleared
    expect(returned).toBe(true)
    expect(ctx.ref.value).toBe('main')
    expect(ctx.isReadOnly.value).toBe(false)
    expect(sessionStorage.getItem('vedo-version-ref-ont-1')).toBeNull()
  })

  it('should load searchable refs and recent commits', async () => {
    // given: versioning API returns branches, tags, and commits
    vi.mocked(listRefs).mockResolvedValue([
      { name: 'main', type: 'branch', commitId: 'abc', isProtected: true },
      { name: 'v1.0.0', type: 'tag', commitId: 'abc', isProtected: true }
    ])
    vi.mocked(listCommits).mockResolvedValue({
      items: [
        {
          id: 'abc1234',
          branchId: 'b1',
          parentCommitId: null,
          message: 'Initial',
          authorId: 'u1',
          authorName: 'alice',
          totalChanges: 1,
          createdAt: '2026-01-01T00:00:00Z'
        }
      ],
      total: 1,
      page: 0,
      perPage: 20
    })

    // when: refs are loaded
    const ctx = useVersionContext()
    await ctx.loadRefs('ont-1')

    // then: both refs and commits are available for the switcher
    expect(ctx.refs.value).toHaveLength(2)
    expect(ctx.recentCommits.value[0]?.message).toBe('Initial')
  })
})
