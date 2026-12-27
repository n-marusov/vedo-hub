// Validates: US-api.introspection.expose
// Validates: US-api.saved-queries.crud
// Validates: US-api.query.export
// Validates: US-api.abox.search-export-navigate
// Validates: US-releases.lifecycle.publish-doi
// Validates: US-social.star-issues
// Validates: US-social.profiles-view-author-profile
// Validates: US-social.commissions.earn-commission
// Validates: US-agent.sandbox.create-draft
// Validates: US-agent.gate.run-deterministic-gate
// Validates: US-mcp.audit.query
// Validates: US-deployments.lifecycle.track

import { test, expect } from '../../fixtures';
import { OWNER_JWT, VIEWER_JWT } from '../../jwt-tokens';

const API = '/api/v1';
const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };
const VIEWER_AUTH = { Authorization: `Bearer ${VIEWER_JWT}` };

let groupId = '';
let projectId = '';
let releaseId = '';
let sandboxId = '';
let proposalId = '';

test.describe('Remaining user stories — REST API', () => {
  test.beforeAll(async ({ request }) => {
    const stamp = Date.now();
    const groupRes = await request.post(`${API}/groups`, {
      data: { name: `RemainingUS-${stamp}`, description: 'API spec project', visibility: 'internal' },
      headers: { ...AUTH, 'Idempotency-Key': `remaining-us-group-${stamp}` },
    });
    const groupBody = await groupRes.json();
    groupId = groupBody?.data?.id ?? '';

    const projectRes = await request.post(`${API}/projects`, {
      data: { name: `Remaining US Project ${stamp}`, group_id: groupId, visibility: 'internal' },
      headers: { ...AUTH, 'Idempotency-Key': `remaining-us-project-${stamp}` },
    });
    const projectBody = await projectRes.json();
    projectId = projectBody?.data?.id ?? projectBody?.id ?? `proj-${Date.now()}`;
  });

  test.afterAll(async ({ request }) => {
    if (projectId) {
      await request.delete(`${API}/projects/${projectId}`, {
        headers: { ...AUTH, 'Idempotency-Key': `cleanup-project-${projectId}-${Date.now()}` },
      });
    }
    if (groupId) {
      await request.delete(`${API}/groups/${groupId}`, {
        headers: { ...AUTH, 'Idempotency-Key': `cleanup-group-${groupId}-${Date.now()}` },
      });
    }
  });

  test('introspection exposes model summary', async ({ page }) => {
    const res = await page.request.get(`${API}/projects/${projectId}/introspection`, { headers: AUTH });
    expect([200, 404]).toContain(res.status());
    if (res.status() === 200) {
      const body = await res.json();
      expect(body.project_id).toBe(projectId);
      expect(Array.isArray(body.classes)).toBe(true);
      expect(Array.isArray(body.properties)).toBe(true);
    }
  });

  test('saved queries support create, list, update, delete', async ({ page }) => {
    const createRes = await page.request.post(`${API}/projects/${projectId}/saved_queries`, {
      data: {
        name: 'All classes',
        dialect: 'sparql',
        query_text: 'SELECT ?s WHERE { ?s a owl:Class }',
        visibility: 'private',
      },
      headers: AUTH,
    });
    expect(createRes.status()).toBe(201);
    const created = await createRes.json();
    expect(created.id).toBeDefined();

    const listRes = await page.request.get(`${API}/projects/${projectId}/saved_queries`, { headers: AUTH });
    expect(listRes.status()).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.queries.some((q: { id: string }) => q.id === created.id)).toBe(true);

    const updateRes = await page.request.put(`${API}/projects/${projectId}/saved_queries/${created.id}`, {
      data: {
        name: 'Renamed query',
        dialect: 'sparql',
        query_text: created.query_text,
        visibility: 'private',
      },
      headers: AUTH,
    });
    expect(updateRes.status()).toBe(200);
    expect((await updateRes.json()).name).toBe('Renamed query');

    const deleteRes = await page.request.delete(`${API}/projects/${projectId}/saved_queries/${created.id}`, {
      headers: { ...AUTH, 'Idempotency-Key': `us-queue-delete-${created.id}` },
    });
    expect(deleteRes.status()).toBe(204);

    const badRes = await page.request.post(`${API}/projects/${projectId}/saved_queries`, {
      data: { name: 'Missing query', dialect: 'sparql' },
      headers: AUTH,
    });
    expect(badRes.status()).toBe(400);
  });

  test('user query export creates a downloadable zip job', async ({ page }) => {
    const createRes = await page.request.post(`${API}/user/queries/export`, { headers: AUTH });
    expect(createRes.status()).toBe(202);
    const job = await createRes.json();
    expect(job.job_id).toBeDefined();
    expect(job.status).toBe('ready');

    const statusRes = await page.request.get(`${API}/user/queries/export/${job.job_id}`, { headers: AUTH });
    expect(statusRes.status()).toBe(200);

    const downloadRes = await page.request.get(`${API}/user/queries/export/${job.job_id}/download`, {
      headers: AUTH,
    });
    expect(downloadRes.status()).toBe(200);
    expect(downloadRes.headers()['content-type']).toContain('zip');

    const missingRes = await page.request.get(`${API}/user/queries/export/missing/download`, { headers: AUTH });
    expect(missingRes.status()).toBe(404);
  });

  test('abox search validates q and bulk edit validates ids', async ({ page }) => {
    const missingQ = await page.request.get(`${API}/projects/${projectId}/abox/search`, { headers: AUTH });
    expect(missingQ.status()).toBe(400);

    const searchRes = await page.request.get(`${API}/projects/${projectId}/abox/search?q=Alice`, {
      headers: AUTH,
    });
    expect([200, 404]).toContain(searchRes.status());

    const badBulk = await page.request.post(`${API}/projects/${projectId}/abox/bulk_edit`, {
      data: { changes: { label: 'X' } },
      headers: AUTH,
    });
    expect(badBulk.status()).toBe(400);

    const badDelete = await page.request.post(`${API}/projects/${projectId}/abox/bulk_delete`, {
      data: {},
      headers: AUTH,
    });
    expect(badDelete.status()).toBe(400);
  });

  test('releases publish, list, detail and DOI registration', async ({ page }) => {
    const createRes = await page.request.post(`${API}/projects/${projectId}/releases`, {
      data: { tag_name: 'v1.0.0', commit_id: 'commit-abc', name: 'First release' },
      headers: AUTH,
    });
    expect(createRes.status()).toBe(201);
    const release = await createRes.json();
    releaseId = release.id;
    expect(release.tag_name).toBe('v1.0.0');

    const listRes = await page.request.get(`${API}/projects/${projectId}/releases`, { headers: AUTH });
    expect(listRes.status()).toBe(200);
    expect((await listRes.json()).releases.some((r: { id: string }) => r.id === releaseId)).toBe(true);

    const detailRes = await page.request.get(`${API}/projects/${projectId}/releases/${releaseId}`, { headers: AUTH });
    expect(detailRes.status()).toBe(200);

    const doiRes = await page.request.post(`${API}/projects/${projectId}/releases/${releaseId}/doi`, { headers: AUTH });
    expect(doiRes.status()).toBe(200);
    const doiBody = await doiRes.json();
    expect(doiBody.doi).toContain('10.5555/vedo.');

    const citationRes = await page.request.get(`${API}/projects/${projectId}/releases/${releaseId}/citation`, {
      headers: AUTH,
    });
    expect(citationRes.status()).toBe(200);
    expect((await citationRes.json()).citation).toContain('DOI');

    const missingRes = await page.request.post(`${API}/projects/${projectId}/releases/missing/doi`, { headers: AUTH });
    expect(missingRes.status()).toBe(404);
  });

  test('social star, issues and public profiles', async ({ page }) => {
    const stateRes = await page.request.get(`${API}/projects/${projectId}/star`, { headers: AUTH });
    expect(stateRes.status()).toBe(200);

    const starRes = await page.request.post(`${API}/projects/${projectId}/star`, { headers: AUTH });
    expect(starRes.status()).toBe(200);
    expect((await starRes.json()).starred).toBe(true);

    const unstarRes = await page.request.delete(`${API}/projects/${projectId}/star`, { headers: AUTH });
    expect(unstarRes.status()).toBe(200);

    const issueRes = await page.request.post(`${API}/projects/${projectId}/issues`, {
      data: { title: 'API issue', body: 'Created in API spec' },
      headers: AUTH,
    });
    expect(issueRes.status()).toBe(201);
    const issue = await issueRes.json();
    expect(issue.title).toBe('API issue');

    const listRes = await page.request.get(`${API}/projects/${projectId}/issues`, { headers: AUTH });
    expect(listRes.status()).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.issues.some((i: { id: string }) => i.id === issue.id)).toBe(true);

    const detailRes = await page.request.get(`${API}/projects/${projectId}/issues/${issue.id}`, { headers: AUTH });
    expect(detailRes.status()).toBe(200);

    const profileRes = await page.request.get(`${API}/public/profiles/alice`, { headers: AUTH });
    expect(profileRes.status()).toBe(200);
    expect((await profileRes.json()).handle).toBe('alice');
  });

  test('commissions payout denies non-owner', async ({ page }) => {
    const listRes = await page.request.get(`${API}/commissions`, { headers: AUTH });
    expect(listRes.status()).toBe(200);
    expect(Array.isArray(await listRes.json())).toBe(true);

    const payoutRes = await page.request.post(`${API}/commissions/com-alice-1/payout`, { headers: AUTH });
    expect(payoutRes.status()).toBe(403);
    expect((await payoutRes.json()).error.code).toBe('FORBIDDEN_NOT_OWNER');
  });

  test('agent sandbox, proposal, deterministic gate and human acceptance', async ({ page }) => {
    const sandboxRes = await page.request.post(`${API}/projects/${projectId}/agent/sandboxes`, {
      data: { name: 'api-sandbox', client_id: 'agent-api' },
      headers: AUTH,
    });
    expect(sandboxRes.status()).toBe(201);
    const sandbox = await sandboxRes.json();
    sandboxId = sandbox.id;
    expect(sandbox.branch_name).toContain('branches/agent-api/');

    const proposalRes = await page.request.post(`${API}/projects/${projectId}/agent/sandboxes/${sandboxId}/proposals`, {
      data: { entity_type: 'class', payload: { id: 'Class_API', label: 'API Class' } },
      headers: AUTH,
    });
    expect(proposalRes.status()).toBe(201);
    proposalId = (await proposalRes.json()).id;

    const forbiddenRes = await page.request.post(`${API}/projects/${projectId}/agent/sandboxes/${sandboxId}/proposals`, {
      data: { entity_type: 'class', payload: { id: 'Class_API', delete: true } },
      headers: AUTH,
    });
    expect(forbiddenRes.status()).toBe(422);

    const gateRes = await page.request.post(`${API}/projects/${projectId}/agent/sandboxes/${sandboxId}/gate`, {
      headers: AUTH,
    });
    expect(gateRes.status()).toBe(200);
    const gateBody = await gateRes.json();
    expect(gateBody.decision).toBe('passed');
    expect(gateBody.gate_actor).toBe('deterministic-gate');
    expect(gateBody.policy_version).toBeDefined();
    expect(gateBody.base_commit_id).toBeDefined();

    const acceptRes = await page.request.post(
      `${API}/projects/${projectId}/agent/sandboxes/${sandboxId}/proposals/${proposalId}/accept`,
      { headers: AUTH }
    );
    expect(acceptRes.status()).toBe(200);
    expect((await acceptRes.json()).status).toBe('accepted');

    const auditRes = await page.request.get(`${API}/projects/${projectId}/agent/audit`, { headers: AUTH });
    expect(auditRes.status()).toBe(200);
    const audit = await auditRes.json();
    expect(audit.entries.some((e: { action: string }) => e.action === 'gate.executed')).toBe(true);
    expect(audit.entries.some((e: { action: string }) => e.action === 'proposal.accepted')).toBe(true);
  });

  test('agent policy refuses granting denied scopes', async ({ page }) => {
    const policyRes = await page.request.get(`${API}/projects/${projectId}/agent/policy`, { headers: AUTH });
    expect(policyRes.status()).toBe(200);
    const policy = await policyRes.json();
    expect(policy.denied_scopes).toEqual(['write:direct', 'merge:self', 'publish:public']);

    const badRes = await page.request.put(`${API}/projects/${projectId}/agent/policy`, {
      data: { allowed_scopes: ['read', 'write:direct'], denied_scopes: policy.denied_scopes },
      headers: AUTH,
    });
    expect(badRes.status()).toBe(400);
  });

  test('mcp audit API is admin-only', async ({ page }) => {
    const ownerRes = await page.request.get(`${API}/audit/mcp`, { headers: AUTH });
    expect(ownerRes.status()).toBe(200);

    const viewerRes = await page.request.get(`${API}/audit/mcp`, { headers: VIEWER_AUTH });
    expect(viewerRes.status()).toBe(403);
    expect((await viewerRes.json()).error.code).toBe('FORBIDDEN_ADMIN_ONLY');
  });

  test('deployments list and record lifecycle', async ({ page }) => {
    const listRes = await page.request.get(`${API}/projects/${projectId}/deployments`, { headers: AUTH });
    expect(listRes.status()).toBe(200);
    expect(Array.isArray((await listRes.json()).deployments)).toBe(true);

    const createRes = await page.request.post(`${API}/projects/${projectId}/deployments`, {
      data: { branch: 'main', commit_id: 'commit-abc' },
      headers: AUTH,
    });
    expect(createRes.status()).toBe(201);
    const deployment = await createRes.json();
    expect(deployment.id).toBeDefined();
    expect(deployment.project_id).toBe(projectId);

    const detailRes = await page.request.get(`${API}/deployments/${deployment.id}`, { headers: AUTH });
    expect(detailRes.status()).toBe(200);
    expect((await detailRes.json()).id).toBe(deployment.id);
  });
});
