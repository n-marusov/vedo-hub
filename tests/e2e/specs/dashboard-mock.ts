import type { Page } from '@playwright/test';

export const DASHBOARD_REST_MOCK = {
  widgets: [
    {
      title: 'Merge requests',
      count: 2,
      icon: 'git-merge',
      subtitle: 'Awaiting review',
      time: 'now',
    },
    {
      title: 'Merge requests',
      count: 1,
      icon: 'git-merge',
      subtitle: 'Review requested',
      time: '1h ago',
    },
    {
      title: 'Active Comments',
      count: 3,
      icon: 'message-square',
      subtitle: 'Unresolved threads',
      time: '2h ago',
    },
  ],
  demoProjects: [],
  attentionItems: [
    { id: 'att-001', text: 'Merge request MR-001 needs review', severity: 'warning', count: 1 },
    { id: 'att-002', text: 'Version conflict in ontology', severity: 'error', count: 2 },
  ],
  activityFeed: [
    {
      id: 'act-001',
      text: 'owner_seed created University Ontology',
      author: 'owner_seed',
      timestamp: '2026-03-15T14:30:00Z',
      type: 'commit',
    },
    {
      id: 'act-002',
      text: 'editor_seed opened merge request MR-001',
      author: 'editor_seed',
      timestamp: '2026-03-15T12:00:00Z',
      type: 'merge_request',
    },
  ],
  recentOntologies: [
    {
      id: 'ont-123',
      name: 'University Ontology',
      description: 'Academic ontology project',
      visibility: 'private',
      updatedAt: '2026-03-15T14:30:00Z',
    },
    {
      id: 'ont-456',
      name: 'Healthcare Terms',
      description: 'Medical terminology ontology',
      visibility: 'internal',
      updatedAt: '2026-03-14T12:00:00Z',
    },
  ],
};

export async function registerDashboardMock(page: Page): Promise<void> {
  await page.route('**/api/v1/dashboard', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: DASHBOARD_REST_MOCK }),
    });
  });
}
