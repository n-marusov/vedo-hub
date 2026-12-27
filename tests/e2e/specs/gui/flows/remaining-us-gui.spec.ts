// Validates: US-agent.sandbox.create-draft
// Validates: US-agent.gate.run-deterministic-gate
// Validates: US-agent.autonomy.define-boundaries
// Validates: US-social.issues.create-issue
// Validates: US-social.commissions.earn-commission
// Validates: US-social.profiles.view-author-profile

import { test, expect } from '../../fixtures';

const json = (body: unknown, status = 200) => ({
  status,
  contentType: 'application/json',
  body: JSON.stringify(body),
});

const sandbox = (overrides: Record<string, unknown> = {}) => ({
  id: 'sb1',
  project_id: 'p1',
  client_id: 'agent-1',
  name: 'sandbox-1',
  branch_name: 'branches/agent/sandbox-1',
  base_commit_id: 'base-1',
  status: 'active',
  policy_version: 'v1',
  created_at: '2026-12-23T00:00:00Z',
  updated_at: '2026-12-23T00:00:00Z',
  proposals: [],
  ...overrides,
});

const proposal = (status: string, acceptedBy = '') => ({
  id: 'p1',
  sandbox_id: 'sb1',
  entity_type: 'class',
  payload: { id: 'Class_1', label: 'Class 1' },
  status,
  branch_name: 'branches/agent/sandbox-1',
  commit_id: 'commit-1',
  base_commit_id: 'base-1',
  policy_version: 'v1',
  gate_decision:
    status === 'draft'
      ? undefined
      : {
          decision: 'passed',
          reasons: [],
          gate_actor: 'deterministic-gate',
          policy_version: 'v1',
          base_commit_id: 'base-1',
          at: '2026-12-23T00:00:01Z',
        },
  accepted_by: acceptedBy,
  created_at: '2026-12-23T00:00:00Z',
  updated_at: '2026-12-23T00:00:01Z',
});

test.describe('Agent sandbox and autonomy policy UI', () => {
  test('creates a sandbox, runs the deterministic gate, and accepts a merged draft', async ({ page }) => {
    let merged = false;
    let accepted = false;

    await page.route('**/api/v1/projects/p1/agent/sandboxes/sb1/proposals/p1/accept', async (route) => {
      accepted = true;
      await route.fulfill(json(proposal('accepted', 'user-123')));
    });
    await page.route('**/api/v1/projects/p1/agent/sandboxes/sb1/gate', async (route) => {
      merged = true;
      await route.fulfill(
        json({
          decision: 'passed',
          reasons: [],
          gate_actor: 'deterministic-gate',
          policy_version: 'v1',
          base_commit_id: 'base-1',
          proposals: [proposal('merged')],
        })
      );
    });
    await page.route('**/api/v1/projects/p1/agent/sandboxes/sb1', async (route) => {
      const status = accepted ? 'accepted' : merged ? 'merged' : 'draft';
      await route.fulfill(json(sandbox({ proposals: [proposal(status, accepted ? 'user-123' : '')] })));
    });
    await page.route('**/api/v1/projects/p1/agent/sandboxes', async (route) => {
      if (route.request().method() === 'POST') {
        await route.fulfill(json(sandbox(), 201));
      } else {
        await route.fulfill(json({ sandboxes: [], total: 0 }));
      }
    });

    await page.goto('/project/p1/agent');
    await expect(page.getByTestId('agent-page-boundary')).toBeVisible();
    await page.getByTestId('agent-sandbox-create').click();

    await expect(page.getByTestId('agent-sandbox-detail')).toBeVisible();
    await expect(page.getByTestId('agent-proposal-diff')).toContainText('+ class:');
    await expect(page.getByTestId('agent-accept-p1')).toHaveCount(0);

    await page.getByTestId('agent-run-gate').click();
    await expect(page.getByTestId('agent-gate-result')).toContainText('deterministic-gate');

    await page.getByTestId('agent-accept-p1').click();
    await expect(page.getByTestId('agent-accepted-by')).toContainText('user-123');
  });

  test('shows allowed and denied scopes with the audit trail', async ({ page }) => {
    await page.route('**/api/v1/projects/p1/agent/policy', async (route) => {
      await route.fulfill(
        json({
          project_id: 'p1',
          allowed_scopes: ['read', 'propose:abox', 'propose:tbox', 'mr:create'],
          denied_scopes: ['write:direct', 'merge:self', 'publish:public'],
          version: 'v1',
        })
      );
    });
    await page.route('**/api/v1/projects/p1/agent/audit', async (route) => {
      await route.fulfill(
        json({
          entries: [
            {
              id: 'a1',
              action: 'gate.executed',
              decision: 'passed',
              actor: 'deterministic-gate',
              at: '2026-12-23T00:00:01Z',
              details: {},
            },
          ],
          total: 1,
        })
      );
    });

    await page.goto('/organization/agent-policy?project=p1');
    await expect(page.getByTestId('agent-policy-view')).toBeVisible();
    await expect(page.getByTestId('agent-allowed-scopes')).toContainText('propose:tbox');
    await expect(page.getByTestId('agent-denied-scopes')).toContainText('write:direct');
    await expect(page.getByTestId('agent-audit-list')).toContainText('gate.executed');
  });
});

test.describe('Social Hub UI', () => {
  test('creates an issue from the issues page', async ({ page }) => {
    let created = false;
    await page.route('**/api/v1/projects/p1/issues', async (route) => {
      if (route.request().method() === 'POST') {
        created = true;
        await route.fulfill(
          json(
            {
              id: 'issue-1',
              project_id: 'p1',
              author_id: 'user-123',
              title: 'Bug report',
              body: 'Details',
              status: 'open',
              created_at: '2026-12-23T00:00:00Z',
              updated_at: '2026-12-23T00:00:00Z',
            },
            201
          )
        );
      } else {
        await route.fulfill(
          json({
            issues: created
              ? [
                  {
                    id: 'issue-1',
                    project_id: 'p1',
                    author_id: 'user-123',
                    title: 'Bug report',
                    body: 'Details',
                    status: 'open',
                    created_at: '2026-12-23T00:00:00Z',
                    updated_at: '2026-12-23T00:00:00Z',
                  },
                ]
              : [],
            total: created ? 1 : 0,
          })
        );
      }
    });
    await page.route('**/api/v1/projects/p1/issue_templates', async (route) => {
      await route.fulfill(json([]));
    });

    await page.goto('/project/p1/issues');
    await page.getByTestId('issues-new-button').click();
    await page.getByTestId('issue-title-input').fill('Bug report');
    await page.getByTestId('issue-body-input').fill('Details');
    await page.getByTestId('issue-submit').click();
    await expect(page.getByText('Bug report').first()).toBeVisible();
  });

  test('requests payout for an owned commission', async ({ page }) => {
    let paid = false;
    await page.route('**/api/v1/commissions', async (route) => {
      await route.fulfill(
        json([
          {
            id: 'com-1',
            owner_id: 'user-123',
            project_id: 'p1',
            title: 'Commission 1',
            amount: '100.00',
            status: paid ? 'paid' : 'available',
            date: '2026-12-23',
          },
        ])
      );
    });
    await page.route('**/api/v1/commissions/com-1/payout', async (route) => {
      paid = true;
      await route.fulfill(json({ id: 'com-1', status: 'paid' }));
    });

    await page.goto('/commissions');
    await expect(page.getByTestId('commission-item-com-1')).toBeVisible();
    await page.getByTestId('commission-request-payout').first().click();
    await expect(page.getByTestId('commissions-message')).toBeVisible();
  });

  test('renders a public author profile', async ({ page }) => {
    await page.route('**/api/v1/public/profiles/alice', async (route) => {
      await route.fulfill(
        json({
          handle: 'alice',
          display_name: 'Alice Author',
          bio: 'Ontology author',
          avatar_url: '',
          rating: '4.8',
          fork_count: 3,
          contribution_count: 12,
        })
      );
    });
    await page.route('**/api/v1/public/profiles/alice/ontologies', async (route) => {
      await route.fulfill(
        json([
          {
            id: 'proj-demo-1',
            project_id: 'proj-demo-1',
            ontology_id: 'ont-demo-1',
            name: 'Demo Ontology',
            description: 'Demo',
            visibility: 'public',
            release_count: 1,
          },
        ])
      );
    });
    await page.route('**/api/v1/authors/alice/sponsorship_tiers', async (route) => {
      await route.fulfill(json([]));
    });

    await page.goto('/authors/alice');
    await expect(page.getByTestId('author-profile')).toContainText('Alice Author');
    const ontologyLink = page.getByRole('link', { name: 'Demo Ontology' });
    await expect(ontologyLink).toBeVisible();
    await expect(ontologyLink).toHaveAttribute('href', '/project/proj-demo-1/overview');
  });
});
