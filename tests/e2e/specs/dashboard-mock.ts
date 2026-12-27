import type { Page } from '@playwright/test';

export const DASHBOARD_REST_MOCK = {
  widgets: [
    {
      id: 'review_requested',
      title: 'Review requested',
      count: 2,
      icon: 'git-merge',
      subtitle: 'Merge requests awaiting your review',
      time: '',
    },
    {
      id: 'mentions',
      title: 'Mentions',
      count: 1,
      icon: 'message-square',
      subtitle: 'Mentions in discussions',
      time: '',
    },
    {
      id: 'waiting_for_me',
      title: 'Waiting for me',
      count: 3,
      icon: 'user-check',
      subtitle: 'Items waiting on your action',
      time: '',
    },
    {
      id: 'projects',
      title: 'Projects',
      count: 2,
      icon: 'folder',
      subtitle: 'Visible projects',
      time: '',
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
      body: JSON.stringify({
        success: true,
        data: DASHBOARD_REST_MOCK,
        metadata: { partial: false, errors: {} },
      }),
    });
  });
}
