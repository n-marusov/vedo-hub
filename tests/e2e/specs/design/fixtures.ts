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
    if (url.pathname.includes('/repository/commits')) return json(route, COMMITS);
    if (url.pathname.includes('/repository/branches')) return json(route, BRANCHES);
    if (url.pathname === '/api/v1/versioning/tags') return json(route, TAGS);
    if (url.pathname === '/api/v1/dashboard') {
      return json(route, { widgets: [], demoProjects: [], recentOntologies: [], activityFeed: [], attentionItems: [] });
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
