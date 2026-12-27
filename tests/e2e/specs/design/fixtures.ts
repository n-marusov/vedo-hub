import type { Page, Route } from '@playwright/test';

const GROUPS = [
  {
    id: 'group-1',
    slug: 'product-team',
    name: 'Product Team',
    description: 'Ontology modeling group',
    parent_id: null,
    visibility: 'private',
    member_count: 4,
    project_count: 2
  },
  {
    id: 'group-2',
    slug: 'platform-team',
    name: 'Platform Team',
    description: 'Infrastructure and graph services',
    parent_id: null,
    visibility: 'public',
    member_count: 3,
    project_count: 1
  }
];

const PROJECTS = [
  {
    id: 'ont-123',
    slug: 'product-ontology',
    name: 'ProductOntology',
    description: 'Product catalog and taxonomy',
    visibility: 'internal',
    ontology_id: 'ont-123',
    member_count: 4,
    updated_at: '2026-12-22T10:00:00Z'
  },
  {
    id: 'ont-124',
    slug: 'organization-ontology',
    name: 'OrganizationOntology',
    description: 'Departments, roles and teams',
    visibility: 'private',
    ontology_id: 'ont-124',
    member_count: 6,
    updated_at: '2026-12-21T10:00:00Z'
  }
];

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
      branchId: 'main',
      parentCommitId: 'a1b2c3d4e5f6',
      message: 'Refine property restrictions',
      authorId: 'u-2',
      authorName: 'Bob Johnson',
      totalChanges: 1,
      createdAt: '2026-12-21T16:15:00Z'
    }
  ],
  total: 2,
  page: 0,
  perPage: 50
};

const BRANCHES = {
  items: [
    {
      id: 'branch-main',
      name: 'main',
      ontologyId: 'ont-123',
      headCommitId: 'a1b2c3d4e5f6',
      createdAt: '2026-12-01T09:00:00Z',
      isProtected: true,
      lastCommitMessage: 'Add Product class hierarchy',
      lastCommitAuthor: 'Alice Smith',
      aheadCount: 0,
      behindCount: 0
    }
  ],
  total: 1
};

const TAGS = [
  {
    id: 'tag-1',
    name: 'v1.0.0',
    commitId: 'a1b2c3d4e5f6',
    message: 'Initial product ontology',
    authorName: 'Alice Smith',
    createdAt: '2026-12-22T09:30:00Z'
  }
];

const CLASS_TREE = [
  {
    id: 'class-product',
    label: 'Product',
    children: [
      { id: 'class-vehicle', label: 'Vehicle', children: [] },
      { id: 'class-device', label: 'Device', children: [] }
    ]
  },
  {
    id: 'class-organization',
    label: 'Organization',
    children: []
  }
];

const INDIVIDUALS = {
  items: [
    {
      id: 'ind-1',
      label: 'Sedan',
      comment: null,
      classId: 'class-vehicle',
      classLabel: 'Vehicle',
      literalValues: [],
      referenceValues: []
    },
    {
      id: 'ind-2',
      label: 'Smartphone',
      comment: null,
      classId: 'class-device',
      classLabel: 'Device',
      literalValues: [],
      referenceValues: []
    }
  ],
  total: 2,
  page: 0,
  perPage: 50
};

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body)
  });
}

function graphqlResponse(operationName: string | undefined) {
  switch (operationName) {
    case 'ClassTree':
      return { data: { classTree: CLASS_TREE } };
    case 'ListIndividuals':
      return { data: { individuals: INDIVIDUALS } };
    case 'GraphNeighborhood':
      return {
        data: {
          graphNeighborhood: {
            nodes: [
              { id: 'a1b2c3d4', label: 'Add Product class hierarchy' },
              { id: 'b2c3d4e5', label: 'Refine property restrictions' }
            ],
            edges: []
          }
        }
      };
    default:
      return { data: {} };
  }
}

export async function installDesignFixtures(page: Page): Promise<void> {
  await page.route('**/config.js', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      body: 'window.__VEDO_CONFIG__ = { SKIP_AUTH: "true", GRAPHQL_ENDPOINT: "/api/v1/graphql" };'
    })
  );

  await page.route('**/api/v1/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname === '/api/v1/graphql') {
      let operationName: string | undefined;
      try {
        const payload = JSON.parse(request.postData() ?? '{}') as { operationName?: string };
        operationName = payload.operationName;
      } catch {
        operationName = undefined;
      }
      return json(route, graphqlResponse(operationName));
    }

    if (url.pathname === '/api/v1/groups') return json(route, { data: GROUPS });
    if (url.pathname === '/api/v1/projects') {
      return json(route, { data: PROJECTS, total: PROJECTS.length });
    }
    if (url.pathname === '/api/v1/ontologies/ont-123') {
      return json(route, {
        id: 'ont-123',
        name: 'ProductOntology',
        branch: 'main',
        commit: 'a1b2c3d4e5f6',
        dirty: false
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123') {
      return json(route, {
        id: 'ont-123',
        name: 'ProductOntology',
        description: 'Product catalog and taxonomy',
        visibility: 'internal',
        ontology_id: 'ont-123',
        branch: 'main',
        default_branch: 'main',
        head_commit: 'a1b2c3d4e5f6',
        commit: 'a1b2c3d4e5f6',
        updated_at: '2026-12-22T10:00:00Z'
      });
    }
    if (url.pathname === '/api/v1/metrics/ontologies/ont-123') {
      return json(route, {
        counters: {
          class_count: 12,
          property_count: 8,
          individual_count: 34,
          axiom_count: 120,
          comment_count: 2,
          merge_request_count: 1
        }
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/members') {
      return json(route, {
        data: [
          { user_id: 'u-1', username: 'alice', role: 'Maintainer' },
          { user_id: 'u-2', username: 'bob', role: 'Editor' }
        ]
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests') {
      return json(route, {
        data: [
          {
            id: '1',
            iid: 1,
            project_id: 'ont-123',
            title: 'Add compliance module classes',
            description: 'Introduces Compliance class',
            source_branch: 'feature/compliance',
            target_branch: 'main',
            author_name: 'Bob Johnson',
            state: 'opened',
            merge_status: 'can_be_merged',
            created_at: '2026-12-22T09:30:00Z',
            user_notes_count: 1
          }
        ]
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests/1') {
      return json(route, {
        id: '1',
        iid: 1,
        project_id: 'ont-123',
        title: 'Add compliance module classes',
        description: 'Introduces Compliance class',
        source_branch: 'feature/compliance',
        target_branch: 'main',
        author_name: 'Bob Johnson',
        state: 'opened',
        merge_status: 'can_be_merged',
        required_approvals: 1,
        created_at: '2026-12-22T09:30:00Z',
        user_notes_count: 1
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests/1/diffs') {
      return json(route, {
        data: [
          {
            entity_id: 'class-compliance',
            entity_type: 'class',
            entity_label: 'Compliance',
            change_type: 'added',
            field: 'rdfs:label',
            old_value: null,
            new_value: 'Compliance'
          }
        ]
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests/1/checks') {
      return json(route, {
        checks: [
          { id: 'check-shacl', name: 'SHACL validation', status: 'passed', blocking: true },
          { id: 'check-warn', name: 'Label style', status: 'warning', blocking: false }
        ]
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests/1/approvals') {
      return json(route, { approvals: [{ user_id: 'u-1', user_name: 'Alice Smith', state: 'approved' }] });
    }
    if (url.pathname === '/api/v1/projects/ont-123/merge_requests/1/notes') {
      return json(route, {
        data: [
          {
            id: 'note-1',
            author: 'alice',
            author_name: 'Alice Smith',
            body: 'Please check the definition @bob',
            entity_id: 'class-compliance',
            entity_type: 'class',
            created_at: '2026-12-22T09:40:00Z'
          }
        ]
      });
    }
    if (url.pathname === '/api/v1/projects/ont-123/repository/validation/history') {
      return json(route, { data: [] });
    }
    if (url.pathname === '/api/v1/projects/ont-123/releases') {
      return json(route, {
        data: [
          {
            id: 'rel-1',
            tag_name: 'v1.0.0',
            name: 'v1.0.0',
            description: 'Initial release',
            author_name: 'Alice Smith',
            created_at: '2026-12-22T09:30:00Z',
            public_url: '/public/ont-123'
          }
        ]
      });
    }
    if (url.pathname === '/api/v1/inbox') {
      return json(route, {
        data: [
          {
            id: 'in-1',
            kind: 'review_requested',
            title: 'Review requested: Add compliance module classes',
            subtitle: 'ProductOntology !1',
            project_id: 'ont-123',
            merge_request_iid: 1,
            created_at: '2026-12-22T09:30:00Z',
            read: false,
            done: false
          }
        ]
      });
    }
    if (url.pathname === '/api/v1/inbox/counters') {
      return json(route, {
        unread: 1,
        review_requested: 1,
        mentions: 0,
        returned: 0,
        failed_validation: 0,
        waiting_for_me: 0
      });
    }
    if (url.pathname === '/api/v1/ontologies/ont-123/validate') {
      return json(route, { status: 'passed', violations: [], validated_at: '2026-12-22T10:00:00Z' });
    }
    if (
      url.pathname === '/api/v1/ontologies/ont-123/comments' ||
      url.pathname === '/api/v1/projects/ont-123/comments'
    ) {
      return json(route, { comments: [], total: 0, page: 1, page_size: 50 });
    }
    if (url.pathname.includes('/repository/commits')) return json(route, COMMITS);
    if (url.pathname.includes('/repository/branches')) return json(route, BRANCHES);
    if (url.pathname === '/api/v1/versioning/tags') return json(route, { items: TAGS, total: TAGS.length });
    if (url.pathname === '/api/v1/projects/ont-123/repository/validation/checks') {
      return json(route, { success: true, data: { items: [] }, metadata: { total: 0 } });
    }
    if (url.pathname === '/api/v1/projects/ont-123/repository/validate') {
      return json(route, { conforms: true, results: [], entities_checked: 2 });
    }
    if (url.pathname === '/api/v1/public/ontologies/pub-1') {
      return json(route, {
        id: 'pub-1',
        name: 'Published Ontology',
        description: 'Published snapshot',
        class_count: 1,
        property_count: 0,
        individual_count: 0,
        published_at: '2026-12-22T09:30:00Z',
        format: 'turtle',
        class_tree: [{ id: 'root-pub-1', label: 'owl:Thing', children: [] }]
      });
    }
    if (url.pathname === '/api/v1/dashboard') {
      return json(route, {
        success: true,
        data: { widgets: [], demoProjects: [], recentOntologies: [], activityFeed: [], attentionItems: [] },
        metadata: { partial: false, errors: {} }
      });
    }

    return json(route, { error: { message: `Unmocked endpoint: ${url.pathname}` } }, 404);
  });
}

export async function applyTheme(page: Page, projectName: string): Promise<void> {
  await page.evaluate((theme) => {
    if (theme === 'light') {
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
  }, projectName);
  await page.evaluate(() => document.fonts.ready);
}
