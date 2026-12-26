import type { Page, Route } from '@playwright/test'

const PROJECT_ID = 'ont-123'

const COMMITS = {
  items: [
    {
      id: 'a1b2c3d4e5f6',
      branchId: 'main',
      parentCommitId: null,
      message: 'Add Product class hierarchy',
      authorId: 'u-1',
      authorName: 'Alice Smith',
      totalChanges: 3,
      createdAt: '2026-12-22T09:30:00Z'
    },
    {
      id: 'b2c3d4e5f6a1',
      branchId: 'feature/compliance',
      parentCommitId: 'a1b2c3d4e5f6',
      message: 'Add compliance module classes',
      authorId: 'u-2',
      authorName: 'Bob Johnson',
      totalChanges: 2,
      createdAt: '2026-12-21T16:15:00Z'
    }
  ],
  total: 2,
  page: 0,
  perPage: 20
}

const BRANCHES = {
  items: [
    {
      id: 'branch-main',
      name: 'main',
      ontologyId: PROJECT_ID,
      headCommitId: 'a1b2c3d4e5f6',
      createdAt: '2026-12-01T09:00:00Z',
      isProtected: true,
      lastCommitMessage: 'Add Product class hierarchy',
      lastCommitAuthor: 'Alice Smith',
      aheadCount: 0,
      behindCount: 0
    },
    {
      id: 'branch-compliance',
      name: 'feature/compliance',
      ontologyId: PROJECT_ID,
      headCommitId: 'b2c3d4e5f6a1',
      createdAt: '2026-12-20T09:00:00Z',
      isProtected: false,
      lastCommitMessage: 'Add compliance module classes',
      lastCommitAuthor: 'Bob Johnson',
      aheadCount: 1,
      behindCount: 0
    }
  ],
  total: 2
}

const TAGS = [
  {
    id: 'tag-v1',
    name: 'v1.0.0',
    commitId: 'a1b2c3d4e5f6',
    message: 'Initial release',
    authorName: 'Alice Smith',
    createdAt: '2026-12-22T09:30:00Z'
  }
]

const CHANGES = [
  {
    entityId: 'class-compliance',
    entityType: 'class',
    entityLabel: 'Compliance',
    changeType: 'added',
    field: 'rdfs:label',
    oldValue: null,
    newValue: 'Compliance'
  },
  {
    entityId: 'prop-policy',
    entityType: 'property',
    entityLabel: 'hasPolicy',
    changeType: 'modified',
    field: 'rdfs:domain',
    oldValue: 'Organization',
    newValue: 'Compliance'
  },
  {
    entityId: 'class-legacy',
    entityType: 'class',
    entityLabel: 'LegacyRecord',
    changeType: 'removed',
    field: 'rdfs:label',
    oldValue: 'LegacyRecord',
    newValue: null
  }
]

const CLASS_TREE = [
  {
    id: 'class-product',
    label: 'Product',
    children: [
      { id: 'class-vehicle', label: 'Vehicle', children: [] },
      { id: 'class-compliance', label: 'Compliance', children: [] }
    ]
  }
]

const MEMBERS = [
  { user_id: 'u-1', username: 'alice', role: 'Maintainer', added_at: '2026-01-01T00:00:00Z' },
  { user_id: 'u-2', username: 'bob', role: 'Editor', added_at: '2026-01-01T00:00:00Z' }
]

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  })
}

function graphqlResponse(operationName: string | undefined) {
  switch (operationName) {
    case 'ClassTree':
      return { data: { classTree: CLASS_TREE } }
    case 'ListIndividuals':
      return { data: { individuals: { items: [], total: 0, page: 0, perPage: 50 } } }
    case 'GraphNeighborhood':
      return { data: { graphNeighborhood: { nodes: [], edges: [] } } }
    default:
      return { data: {} }
  }
}

export async function installReviewFixtures(page: Page): Promise<void> {
  let checksFailed = true
  let approved = false
  let mrState = 'opened'
  let mrTitle = 'Add compliance module classes'
  const comments: Array<Record<string, unknown>> = []

  await page.route('**/config.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: 'window.__VEDO_CONFIG__ = { SKIP_AUTH: "true", GRAPHQL_ENDPOINT: "/api/v1/graphql" };'
    })
  )

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()

    if (path === '/api/v1/graphql') {
      let operationName: string | undefined
      try {
        const payload = JSON.parse(request.postData() ?? '{}') as { operationName?: string }
        operationName = payload.operationName
      } catch {
        operationName = undefined
      }
      return json(route, graphqlResponse(operationName))
    }

    if (path === `/api/v1/projects/${PROJECT_ID}` && method === 'GET') {
      return json(route, {
        data: {
          id: PROJECT_ID,
          name: 'ProductOntology',
          description: 'Product catalog and taxonomy',
          visibility: 'internal',
          ontology_id: PROJECT_ID,
          branch: 'main',
          default_branch: 'main',
          head_commit: 'a1b2c3d4e5f6',
          commit: 'a1b2c3d4e5f6',
          dirty: false,
          updated_at: '2026-12-22T10:00:00Z'
        }
      })
    }
    if (path === '/api/v1/projects') {
      return json(route, { data: [{ id: PROJECT_ID, name: 'ProductOntology' }], total: 1 })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/members`) {
      return json(route, { data: MEMBERS })
    }
    if (path === `/api/v1/ontologies/${PROJECT_ID}/classes` && method === 'GET') {
      return json(route, {
        items: CLASS_TREE,
        total: CLASS_TREE.length,
        page: 0,
        per_page: 100
      })
    }
    if (path === `/api/v1/metrics/ontologies/${PROJECT_ID}`) {
      return json(route, {
        counters: {
          class_count: 12,
          property_count: 8,
          individual_count: 34,
          axiom_count: 120,
          comment_count: 2,
          merge_request_count: 1
        }
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/protected_branches`) {
      return json(route, { data: [{ name: 'main', push_access_level: 'Maintainer', merge_access_level: 'Maintainer', allow_force_push: false }] })
    }
    if (path.includes('/repository/branches') && method === 'GET') return json(route, BRANCHES)
    if (path.includes('/repository/branches') && method === 'POST') {
      return json(route, { id: 'branch-new', name: 'feature/proposal', is_protected: false })
    }
    if (path.includes('/repository/commits') && method === 'GET' && path.endsWith('/diff')) {
      return json(route, { additions: 1, deletions: 1, changes: CHANGES })
    }
    if (path.includes('/repository/commits') && method === 'GET') return json(route, COMMITS)
    if (path.includes('/repository/commits') && method === 'POST') {
      return json(route, { ...COMMITS.items[1], id: 'c0ffee123456', message: 'Proposal commit' })
    }
    if (path === '/api/v1/versioning/tags') return json(route, TAGS)
    if (path.includes('/repository/entities/') && path.endsWith('/history')) {
      return json(route, {
        data: [
          {
            commit_id: 'a1b2c3d4e5f6',
            author_name: 'Alice Smith',
            message: 'Add Product class hierarchy',
            created_at: '2026-12-22T09:30:00Z',
            change_type: 'modified',
            changes: CHANGES
          }
        ]
      })
    }
    if (path.includes('/repository/entities/') && path.endsWith('/blame')) {
      return json(route, {
        data: [
          {
            entity_id: 'class-product',
            axiom_id: 'ax-1',
            commit_id: 'a1b2c3d4e5f6',
            author_name: 'Alice Smith',
            message: 'Add Product class hierarchy',
            created_at: '2026-12-22T09:30:00Z'
          }
        ]
      })
    }

    if (
      (path === `/api/v1/projects/${PROJECT_ID}/merge_requests` ||
        path === '/api/v1/merge_requests') &&
      method === 'GET'
    ) {
      return json(route, {
        data: [
          {
            id: '1',
            iid: 1,
            project_id: PROJECT_ID,
            title: mrTitle,
            description: 'Introduces Compliance class',
            source_branch: 'feature/compliance',
            target_branch: 'main',
            author_name: 'Bob Johnson',
            state: mrState,
            merge_status: checksFailed ? 'cannot_be_merged' : 'can_be_merged',
            has_conflicts: false,
            created_at: '2026-12-22T09:30:00Z',
            user_notes_count: 1
          }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests` && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { title?: string }
      mrTitle = body.title ?? mrTitle
      return json(route, {
        id: '1',
        iid: 1,
        title: mrTitle,
        source_branch: 'feature/proposal',
        target_branch: 'main',
        author_name: 'Alice Smith',
        state: 'opened',
        merge_status: 'can_be_merged',
        created_at: '2026-12-22T09:30:00Z'
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1` && method === 'GET') {
      return json(route, {
        id: '1',
        iid: 1,
        project_id: PROJECT_ID,
        title: mrTitle,
        description: 'Introduces Compliance class',
        source_branch: 'feature/compliance',
        target_branch: 'main',
        author_name: 'Bob Johnson',
        state: mrState,
        merge_status: checksFailed ? 'cannot_be_merged' : 'can_be_merged',
        has_conflicts: false,
        created_at: '2026-12-22T09:30:00Z',
        updated_at: '2026-12-22T10:00:00Z',
        user_notes_count: 1,
        required_approvals: 1,
        checks_status: checksFailed ? 'failed' : 'passed'
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/diffs`) {
      return json(route, { data: CHANGES })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/checks` && method === 'GET') {
      return json(route, {
        checks: [
          {
            id: 'check-shacl',
            name: 'SHACL validation',
            status: checksFailed ? 'failed' : 'passed',
            blocking: true,
            message: checksFailed ? '1 blocking violation' : 'All rules passed',
            details_url: `/project/${PROJECT_ID}/validation`
          },
          {
            id: 'check-warn',
            name: 'Label style',
            status: 'warning',
            blocking: false,
            message: '2 labels use snake_case'
          }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/checks/rerun` && method === 'POST') {
      checksFailed = false
      return json(route, {
        checks: [
          { id: 'check-shacl', name: 'SHACL validation', status: 'passed', blocking: true, message: 'All rules passed' }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/approvals`) {
      return json(route, {
        approvals: approved
          ? [{ user_id: 'u-1', user_name: 'Alice Smith', state: 'approved' }]
          : []
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/approve` && method === 'POST') {
      approved = true
      return json(route, { user_id: 'u-1', user_name: 'Alice Smith', state: 'approved' })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/reviews` && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { decision?: string }
      if (body.decision === 'approve') approved = true
      return json(route, { user_id: 'u-1', user_name: 'Alice Smith', state: body.decision ?? 'commented' })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/notes` && method === 'GET') {
      return json(route, {
        data: [
          {
            id: 'note-1',
            author: 'alice',
            author_name: 'Alice Smith',
            body: 'Please check the definition @bob',
            entity_id: 'class-compliance',
            entity_type: 'class',
            created_at: '2026-12-22T09:40:00Z',
            updated_at: '2026-12-22T09:40:00Z',
            resolved: false
          }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/notes` && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { body?: string }
      return json(route, {
        id: `note-${comments.length + 2}`,
        author: 'alice',
        author_name: 'Alice Smith',
        body: body.body ?? '',
        entity_id: 'class-compliance',
        entity_type: 'class',
        created_at: '2026-12-22T10:10:00Z',
        updated_at: '2026-12-22T10:10:00Z',
        resolved: false
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/repository/validation/history` && method === 'GET') {
      return json(route, {
        data: [
          {
            id: 'hist-1',
            status: 'failed',
            blocking_count: 1,
            warning_count: 1,
            commit_id: 'b2c3d4e5f6a1',
            created_at: '2026-12-22T09:00:00Z'
          }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/merge_requests/1/merge` && method === 'PUT') {
      if (checksFailed || !approved) {
        return json(route, { error: { code: 'MR-BLOCKED', message: 'Checks or approvals missing' } }, 409)
      }
      mrState = 'merged'
      return json(route, { id: '1', iid: 1, state: 'merged', merge_status: 'merged', title: mrTitle })
    }

    if (path === `/api/v1/projects/${PROJECT_ID}/releases` && method === 'GET') {
      return json(route, {
        data: [
          {
            id: 'rel-1',
            tag_name: 'v1.0.0',
            name: 'v1.0.0',
            description: 'Initial release',
            author_name: 'Alice Smith',
            created_at: '2026-12-22T09:30:00Z',
            commit_id: 'a1b2c3d4e5f6',
            public_url: `/public/${PROJECT_ID}`,
            changelog: ['Add Product class hierarchy', 'Refine property restrictions']
          }
        ]
      })
    }
    if (path === `/api/v1/projects/${PROJECT_ID}/releases` && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { tag_name?: string }
      return json(route, {
        id: 'rel-2',
        tag_name: body.tag_name ?? 'v1.1.0',
        name: body.tag_name ?? 'v1.1.0',
        author_name: 'Alice Smith',
        created_at: '2026-12-22T11:00:00Z',
        public_url: `/public/${PROJECT_ID}`,
        changelog: []
      })
    }

    if (path === '/api/v1/inbox') {
      return json(route, {
        data: [
          {
            id: 'in-1',
            kind: 'review_requested',
            title: 'Review requested: Add compliance module classes',
            subtitle: 'ProductOntology !1',
            project_id: PROJECT_ID,
            merge_request_iid: 1,
            created_at: '2026-12-22T09:30:00Z',
            read: false,
            done: false
          },
          {
            id: 'in-2',
            kind: 'mention',
            title: 'Alice mentioned you',
            subtitle: 'Check the SHACL rule',
            project_id: PROJECT_ID,
            merge_request_iid: 1,
            comment_id: 'c-1',
            created_at: '2026-12-22T09:20:00Z',
            read: false,
            done: false
          },
          {
            id: 'in-3',
            kind: 'failed_validation',
            title: 'Validation failed on main',
            subtitle: '1 blocking violation',
            project_id: PROJECT_ID,
            check_id: 'check-shacl',
            created_at: '2026-12-22T09:10:00Z',
            read: true,
            done: false
          }
        ]
      })
    }
    if (path === '/api/v1/inbox/counters') {
      return json(route, {
        unread: 2,
        review_requested: 1,
        mentions: 1,
        returned: 0,
        failed_validation: 1,
        waiting_for_me: 0
      })
    }
    if (path.startsWith('/api/v1/inbox/') && method === 'PUT') {
      const id = path.split('/')[4]
      return json(route, { id, kind: 'review_requested', title: 'Updated', read: true, done: path.endsWith('/done') })
    }

    if (path === '/api/v1/search') {
      return json(route, {
        items: [
          { id: 'class-product', type: 'class', label: 'Product', subtitle: 'Class', iri: 'http://vedo.app/Product', project_id: PROJECT_ID, route: `/project/${PROJECT_ID}/workspace?entity=class-product` },
          { id: 'mr-1', type: 'merge_request', label: 'Add compliance module classes', subtitle: '!1', project_id: PROJECT_ID, merge_request_iid: 1, route: `/project/${PROJECT_ID}/merge_requests/1` }
        ],
        total: 2
      })
    }

    const commentsPath =
      path === '/api/v1/ontologies/ont-123/comments' ||
      path === '/api/v1/projects/ont-123/comments'
    if (commentsPath && method === 'GET') {
      return json(route, { comments, total: comments.length, page: 1, page_size: 50 })
    }
    if (commentsPath && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as {
        entity_id?: string
        entity_type?: string
        body?: string
        parent_id?: string
        parent_comment_id?: string
      }
      const created = {
        id: `comment-${comments.length + 1}`,
        author: 'alice',
        author_name: 'Alice Smith',
        body: body.body ?? '',
        entity_id: body.entity_id ?? 'class-compliance',
        entity_type: body.entity_type ?? 'class',
        parent_comment_id: body.parent_id ?? body.parent_comment_id ?? null,
        created_at: '2026-12-22T10:00:00Z',
        updated_at: '2026-12-22T10:00:00Z',
        resolved: false
      }
      comments.push(created)
      return json(route, created)
    }
    if (path.startsWith('/api/v1/ontologies/ont-123/comments/') && path.endsWith('/resolve') && method === 'POST') {
      const id = path.split('/')[6]
      const target = comments.find((comment) => comment.id === id)
      if (target) target.resolved = true
      return json(route, target ?? { id, resolved: true })
    }
    if (path.startsWith('/api/v1/ontologies/ont-123/comments/') && path.endsWith('/unresolve') && method === 'POST') {
      const id = path.split('/')[6]
      const target = comments.find((comment) => comment.id === id)
      if (target) target.resolved = false
      return json(route, target ?? { id, resolved: false })
    }
    if (path === '/api/v1/ontologies/ont-123/classes' && method === 'POST') {
      const body = JSON.parse(request.postData() ?? '{}') as { label?: string }
      return json(route, {
        id: 'class-new',
        label: body.label ?? 'Compliance',
        comment: null,
        parents: [],
        children: []
      })
    }
    if (path === '/api/v1/ontologies/ont-123/validate' && method === 'POST') {
      return json(route, {
        status: 'passed',
        violations: [],
        validated_at: '2026-12-22T10:00:00Z'
      })
    }

    if (path === '/api/v1/dashboard') {
      return json(route, { widgets: [], demoProjects: [], recentOntologies: [], activityFeed: [], attentionItems: [] })
    }

    return json(route, { error: { message: `Unmocked endpoint: ${method} ${path}` } }, 404)
  })
}
