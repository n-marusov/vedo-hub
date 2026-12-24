// Validates: REQ-FR-api.contract.rest-gitlab-alignment
// Validates: REQ-FR-ui.experience.gui-implementation
import type * as HttpModule from '@/api/http'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/http', async (importOriginal) => {
  const actual = await importOriginal<typeof HttpModule>()
  return {
    ...actual,
    apiRequest: vi.fn()
  }
})

import { getDashboard } from '@/api/dashboard'
import { ApiUnavailableError } from '@/api/errors'
import { apiRequest } from '@/api/http'
import { listInbox } from '@/api/inbox'
import { listMergeRequests, mergeMergeRequest } from '@/api/merge-requests'
import { listReleases, publishRelease } from '@/api/releases'
import { searchGlobal } from '@/api/search'
import { listValidationChecks } from '@/api/validation'

describe('typed API clients', () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset()
  })

  it('should call project-scoped merge requests endpoint when projectId is provided', async () => {
    // given: backend returns a snake_case MR row
    vi.mocked(apiRequest).mockResolvedValue({
      data: [
        {
          iid: 7,
          title: 'Add class',
          state: 'opened',
          source_branch: 'feature/x',
          target_branch: 'main',
          author_name: 'alice',
          created_at: '2026-01-01T00:00:00Z'
        }
      ]
    })

    // when: MRs are listed for a project
    const items = await listMergeRequests({ projectId: 'p1', state: 'active' })

    // then: canonical path/params are used and the row is normalized
    expect(apiRequest).toHaveBeenCalledWith(
      'merge-requests',
      'list',
      expect.objectContaining({
        method: 'GET',
        url: '/projects/p1/merge_requests?state=opened'
      }),
      expect.objectContaining({ projectId: 'p1' })
    )
    expect(items[0]).toMatchObject({
      iid: 7,
      title: 'Add class',
      sourceBranch: 'feature/x',
      targetBranch: 'main',
      authorName: 'alice'
    })
  })

  it('should preserve unavailable errors when the backend leaves an endpoint planned', async () => {
    // given: planned MR endpoint rejects with ApiUnavailableError
    vi.mocked(apiRequest).mockRejectedValue(new ApiUnavailableError({ message: 'MR API planned' }))

    // when/then: caller receives the typed unavailable error
    await expect(mergeMergeRequest('p1', 7)).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('should throw instead of returning mock data when dashboard is unavailable', async () => {
    // given: dashboard endpoint is planned/unavailable
    vi.mocked(apiRequest).mockRejectedValue(
      new ApiUnavailableError({ message: 'Dashboard planned' })
    )

    // when/then: no fake dashboard data is returned
    await expect(getDashboard()).rejects.toBeInstanceOf(ApiUnavailableError)
  })

  it('should publish releases through the project-scoped releases endpoint', async () => {
    // given: backend accepts a release
    vi.mocked(apiRequest).mockResolvedValue({
      id: 'rel-1',
      tag_name: 'v1.0.0',
      author_name: 'alice',
      created_at: '2026-01-01T00:00:00Z',
      public_url: '/public/onto-1/v1.0.0'
    })

    // when: release is published
    const release = await publishRelease('p1', {
      tagName: 'v1.0.0',
      visibility: 'public',
      description: 'first'
    })

    // then: POST path and normalized immutable URL are returned
    expect(apiRequest).toHaveBeenCalledWith(
      'releases',
      'publish',
      expect.objectContaining({
        method: 'POST',
        url: '/projects/p1/releases'
      }),
      expect.objectContaining({ projectId: 'p1', tagName: 'v1.0.0' })
    )
    expect(release).toMatchObject({
      tagName: 'v1.0.0',
      publicUrl: '/public/onto-1/v1.0.0'
    })
  })

  it('should list inbox items, releases, search results, and validation checks', async () => {
    // given: list-shaped backend responses
    vi.mocked(apiRequest)
      .mockResolvedValueOnce({
        data: [{ id: 'i1', kind: 'mention', title: 'Mentioned', read: false }]
      })
      .mockResolvedValueOnce({ data: [{ tag_name: 'v2.0.0' }] })
      .mockResolvedValueOnce({
        results: [{ id: 'r1', type: 'class', label: 'Person', iri: 'ex:Person' }],
        total: 1
      })
      .mockResolvedValueOnce({
        checks: [{ id: 'c1', name: 'SHACL', status: 'failed', blocking: true }]
      })

    // when: each client method is called
    const inbox = await listInbox({ filter: 'mentions' })
    const releases = await listReleases('p1')
    const search = await searchGlobal('Person', { scope: 'entities' })
    const checks = await listValidationChecks('p1')

    // then: normalized collections are returned
    expect(inbox[0]).toMatchObject({ id: 'i1', kind: 'mention' })
    expect(releases[0].tagName).toBe('v2.0.0')
    expect(search.items[0]).toMatchObject({
      label: 'Person',
      iri: 'ex:Person'
    })
    expect(checks[0]).toMatchObject({
      id: 'c1',
      status: 'failed',
      blocking: true
    })
  })
})
