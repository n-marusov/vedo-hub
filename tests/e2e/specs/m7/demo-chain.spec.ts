// Validates: REQ-FR-process.workflow.e2e-testing
// Validates: REQ-FR-process.workflow.preprod-release-gates
// Validates: REQ-FR-ui.experience.public-landing-user-flow
// Validates: US-projects.lifecycle.fork
// Validates: US-io.document.preview-sequence
// Validates: TC-platform.mvp.demo-chain

import { test, expect, type APIRequestContext } from '@playwright/test';
import { OWNER_JWT } from '../jwt-tokens';

const API = '/api/v1';
const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };
const PUBLISH_URL = process.env.PUBLISH_BROWSE_URL || 'http://localhost:13002';

const stamp = Date.now();

interface ApiResponse {
  status: number;
  body: unknown;
  raw: string;
}

async function call(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  options: { data?: unknown; headers?: Record<string, string>; multipart?: Record<string, unknown> } = {},
): Promise<ApiResponse> {
  const headers: Record<string, string> = { ...AUTH, ...(options.headers ?? {}) };
  if (method !== 'GET' && !options.multipart && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = `m7-${stamp}-${Math.random().toString(36).slice(2, 10)}`;
  }
  const response = await request.fetch(path, {
    method,
    headers,
    data: options.data,
    multipart: options.multipart as never,
  });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = raw;
  }
  return { status: response.status(), body, raw };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function expectOk(res: ApiResponse, label: string, expected: number[] = [200, 201]) {
  test.info().annotations.push({ type: 'step', description: `${label}: status=${res.status}` });
  expect(
    expected,
    `${label} -> unexpected status ${res.status}; body=${res.raw.slice(0, 500)}`,
  ).toContain(res.status);
}

test.describe('M7 MVP demo chain (real stack)', () => {
  test('should complete landing -> group -> project -> members -> fork -> document -> commit -> MR merge when seeded stack is used', async ({
    page,
    request,
  }) => {
    const createdGroupIds: string[] = [];
    const createdProjectIds: string[] = [];

    try {
      await test.step('public landing renders five demos without auth', async () => {
        await page.goto(`${PUBLISH_URL}/`);
        await expect(page.getByTestId('landing-login')).toBeVisible();
        await expect(page.locator('.demo-card')).toHaveCount(5);
      });

      let groupId = '';
      await test.step('create group through real API', async () => {
        const res = await call(request, 'POST', `${API}/groups`, {
          data: { name: `M7 Demo Group ${stamp}`, description: 'M7 demo chain group', visibility: 'Private' },
        });
        expectOk(res, 'POST /groups');
        const record = asRecord(res.body);
        groupId = String(asRecord(record?.data)?.id ?? record?.id ?? '');
        expect(groupId, `group id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
        createdGroupIds.push(groupId);
      });

      let projectId = '';
      let projectOntologyId = '';
      await test.step('create project in group', async () => {
        const res = await call(request, 'POST', `${API}/projects`, {
          data: {
            name: `M7 Demo Project ${stamp}`,
            group_id: groupId,
            visibility: 'Private',
            description: 'M7 demo chain project',
          },
        });
        expectOk(res, 'POST /projects');
        const record = asRecord(res.body);
        const project = asRecord(record?.data) ?? record;
        projectId = String(project?.id ?? '');
        projectOntologyId = String(project?.ontology_id ?? '');
        expect(projectId, `project id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
        expect(projectOntologyId, `ontology id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
        createdProjectIds.push(projectId);
      });

      await test.step('add project member and verify membership', async () => {
        const addRes = await call(request, 'POST', `${API}/projects/${projectId}/members`, {
          data: { user_id: 'bob', role: 'Editor' },
        });
        expectOk(addRes, 'POST /projects/:id/members', [200, 201, 409]);
        const membersRes = await call(request, 'GET', `${API}/projects/${projectId}/members`);
        expectOk(membersRes, 'GET /projects/:id/members', [200]);
        expect(membersRes.raw).toContain('bob');
      });

      let demoProjectId = '';
      let demoOntologyId = '';
      await test.step('navigate seeded demo TBox and ABox', async () => {
        const listRes = await call(request, 'GET', `${API}/projects`);
        expectOk(listRes, 'GET /projects', [200]);
        const projects =
          (asRecord(listRes.body)?.data as Array<Record<string, unknown>> | undefined) ??
          (asRecord(listRes.body)?.projects as Array<Record<string, unknown>> | undefined) ??
          (Array.isArray(listRes.body) ? (listRes.body as Array<Record<string, unknown>>) : []);
        const demo = projects.find((p) => p.name === 'Organization' && p.visibility === 'Public');
        expect(demo, 'seeded Organization demo project missing — run `make seed-test`').toBeTruthy();
        demoProjectId = String(demo?.id ?? '');
        demoOntologyId = String(demo?.ontology_id ?? '');

        const classesRes = await call(request, 'GET', `${API}/ontologies/${demoOntologyId}/classes?per_page=100`);
        expectOk(classesRes, 'GET /ontologies/:id/classes', [200]);
        const classes = asRecord(classesRes.body)?.items;
        expect(Array.isArray(classes) && classes.length > 0, 'demo TBox classes missing').toBe(true);

        const individualsRes = await call(
          request,
          'GET',
          `${API}/projects/${demoProjectId}/abox/individuals?per_page=100`,
        );
        expectOk(individualsRes, 'GET /projects/:id/abox/individuals', [200]);
        const individuals = asRecord(individualsRes.body)?.items;
        expect(Array.isArray(individuals) && individuals.length > 0, 'demo ABox individuals missing').toBe(true);
      });

      let forkProjectId = '';
      let forkOntologyId = '';
      await test.step('fork seeded demo project', async () => {
        const forkRes = await call(request, 'POST', `${API}/projects/${demoProjectId}/fork`, { data: {} });
        expectOk(forkRes, 'POST /projects/:id/fork', [200, 201]);
        const fork = asRecord(forkRes.body) ?? {};
        forkProjectId = String(asRecord(fork.data)?.project_id ?? fork.project_id ?? '');
        forkOntologyId = String(asRecord(fork.data)?.ontology_id ?? fork.ontology_id ?? '');
        expect(forkProjectId, `fork project_id missing: ${forkRes.raw.slice(0, 300)}`).not.toBe('');
        expect(forkOntologyId, `fork ontology_id missing: ${forkRes.raw.slice(0, 300)}`).not.toBe('');
        createdProjectIds.push(forkProjectId);
      });

      let mainBranchId = '';
      await test.step('initialize main branch and base commit on fork', async () => {
        const mainRes = await call(request, 'POST', `${API}/projects/${forkProjectId}/repository/branches`, {
          data: { name: 'main', ontology_id: forkProjectId },
        });
        expectOk(mainRes, 'POST repository/branches (main)', [200, 201]);
        const mainBranch = asRecord(mainRes.body) ?? {};
        mainBranchId = String(mainBranch.id ?? '');
        expect(mainBranchId).not.toBe('');

        const baseCommit = await call(request, 'POST', `${API}/projects/${forkProjectId}/repository/commits`, {
          data: {
            branch_id: mainBranchId,
            message: 'M7 demo chain: base commit',
            author_id: 'user-123',
            author_name: 'VEDO Owner',
            delta: {
              added_triples: [
                { s: 'M7ForkBase', p: 'rdf:type', o: 'owl:Class' },
                { s: 'M7ForkBase', p: 'rdfs:label', o: 'M7 Fork Base' },
              ],
            },
          },
        });
        expectOk(baseCommit, 'POST repository/commits (base)', [200, 201]);
      });

      let featureBranchId = '';
      const featureBranchName = `m7-feature-${stamp}`;
      await test.step('create feature branch from main', async () => {
        const branchRes = await call(request, 'POST', `${API}/projects/${forkProjectId}/repository/branches`, {
          data: { name: featureBranchName, ontology_id: forkProjectId, source_branch_id: mainBranchId },
        });
        expectOk(branchRes, 'POST repository/branches (feature)', [200, 201]);
        featureBranchId = String(asRecord(branchRes.body)?.id ?? '');
        expect(featureBranchId).not.toBe('');
      });

      let commitId = '';
      let extractedSteps = 0;
      let extractedSequence: Array<Record<string, unknown>> = [];
      await test.step('document generation via deterministic extractor stub', async () => {
        const extractRes = await call(request, 'POST', `${API}/documents/extract`, {
          multipart: {
            file: {
              name: `m7-demo-${stamp}.md`,
              mimeType: 'text/markdown',
              buffer: Buffer.from(
                `# M7 Demo Document\n\nOrganizations have departments and employees.\n\n## Concepts\n\n- Organization\n- Department\n- Employee\n`,
              ),
            },
            ontology_id: forkOntologyId,
          },
        });
        expectOk(extractRes, 'POST /documents/extract', [200]);
        const body = asRecord(extractRes.body) ?? {};
        const sequence = (body.sequence as Array<Record<string, unknown>> | undefined) ?? [];
        extractedSequence = sequence;
        extractedSteps = sequence.length;
        expect(extractedSteps, `extractor returned no steps: ${extractRes.raw.slice(0, 400)}`).toBeGreaterThan(0);
        expect(sequence.some((step) => step.operation === 'create_class')).toBe(true);
      });

      await test.step('TBox and ABox edit committed on feature branch', async () => {
        const addedTriples: Array<{ s: string; p: string; o: string }> = [];
        for (const step of extractedSequence) {
          const entityId = String(step.entity_id ?? '');
          const label = String(step.label ?? entityId);
          if (!entityId) continue;
          const operation = String(step.operation ?? '');
          const rdfType =
            operation === 'create_class'
              ? 'owl:Class'
              : operation === 'create_object_property'
                ? 'owl:ObjectProperty'
                : operation === 'create_datatype_property'
                  ? 'owl:DatatypeProperty'
                  : '';
          if (rdfType) {
            addedTriples.push({ s: entityId, p: 'rdf:type', o: rdfType });
            addedTriples.push({ s: entityId, p: 'rdfs:label', o: label });
          }
        }
        // ABox edit: one individual typed by the extracted class.
        addedTriples.push({ s: `m7Individual${stamp}`, p: 'rdf:type', o: 'ExtractedConcept' });
        addedTriples.push({ s: `m7Individual${stamp}`, p: 'rdfs:label', o: 'M7 Demo Individual' });

        const commitRes = await call(request, 'POST', `${API}/projects/${forkProjectId}/repository/commits`, {
          data: {
            branch_id: featureBranchId,
            message: 'M7 demo chain: extracted TBox and ABox edit',
            author_id: 'user-123',
            author_name: 'VEDO Owner',
            delta: { added_triples: addedTriples },
          },
        });
        expectOk(commitRes, 'POST repository/commits (edit)', [200, 201]);
        commitId = String(asRecord(commitRes.body)?.id ?? '');
        expect(commitId).not.toBe('');
      });

      await test.step('commit history and diff reflect the edit', async () => {
        const commitsRes = await call(
          request,
          'GET',
          `${API}/projects/${forkProjectId}/repository/commits?branch_id=${featureBranchId}&per_page=100`,
        );
        expectOk(commitsRes, 'GET repository/commits', [200]);
        const items = (asRecord(commitsRes.body)?.items as Array<Record<string, unknown>> | undefined) ?? [];
        expect(items.some((item) => item.id === commitId)).toBe(true);

        const diffRes = await call(
          request,
          'GET',
          `${API}/projects/${forkProjectId}/repository/commits/${commitId}/diff`,
        );
        expectOk(diffRes, 'GET repository/commits/:sha/diff', [200]);
        const diff = asRecord(diffRes.body) ?? {};
        expect(Number(diff.added_total ?? 0)).toBeGreaterThanOrEqual(extractedSteps);

        const branchRes = await call(
          request,
          'GET',
          `${API}/projects/${forkProjectId}/repository/branches/${encodeURIComponent(featureBranchName)}`,
        );
        expectOk(branchRes, 'GET repository/branches/:name', [200]);
        expect(asRecord(branchRes.body)?.head_commit_id).toBe(commitId);
      });

      await test.step('merge request create, approve, and merge', async () => {
        const createRes = await call(request, 'POST', `${API}/projects/${forkProjectId}/merge_requests`, {
          data: {
            source_branch: featureBranchName,
            target_branch: 'main',
            title: `M7 demo chain MR ${stamp}`,
            description: 'Extracted ontology edits from the M7 demo chain',
            author_id: 'user-123',
            author_name: 'VEDO Owner',
          },
        });
        expectOk(createRes, 'POST merge_requests', [200, 201]);
        const iid = Number(asRecord(createRes.body)?.iid ?? 0);
        expect(iid, `merge request iid missing: ${createRes.raw.slice(0, 300)}`).toBeGreaterThan(0);

        const approveRes = await call(
          request,
          'POST',
          `${API}/projects/${forkProjectId}/merge_requests/${iid}/approve`,
          {
            data: {},
            headers: { 'X-User-Id': 'm7-approver', 'X-User-Name': 'M7 Approver' },
          },
        );
        expectOk(approveRes, 'POST merge_requests/:iid/approve', [200, 201]);

        const mergeRes = await call(
          request,
          'PUT',
          `${API}/projects/${forkProjectId}/merge_requests/${iid}/merge`,
          {
            data: { author_id: 'user-123', author_name: 'VEDO Owner' },
            headers: { 'Idempotency-Key': `m7-merge-${stamp}-${iid}` },
          },
        );
        expectOk(mergeRes, 'PUT merge_requests/:iid/merge', [200]);

        const mrRes = await call(
          request,
          'GET',
          `${API}/projects/${forkProjectId}/merge_requests/${iid}`,
        );
        expectOk(mrRes, 'GET merge_requests/:iid', [200]);
        const mr = asRecord(mrRes.body) ?? {};
        expect(mr.state, `MR not merged: ${mrRes.raw.slice(0, 300)}`).toBe('merged');
        expect(mr.merge_commit_id, 'merge_commit_id must be set').toBeTruthy();
      });

      await test.step('REST verification: merged branch and commits visible', async () => {
        const branchesRes = await call(request, 'GET', `${API}/projects/${forkProjectId}/repository/branches`);
        expectOk(branchesRes, 'GET repository/branches (verify)', [200]);
        const branches = (asRecord(branchesRes.body)?.items as Array<Record<string, unknown>> | undefined) ?? [];
        expect(branches.some((branch) => branch.name === 'main')).toBe(true);

        const commitsRes = await call(
          request,
          'GET',
          `${API}/projects/${forkProjectId}/repository/commits?branch_id=${mainBranchId}&per_page=100`,
        );
        expectOk(commitsRes, 'GET repository/commits (main verify)', [200]);
        const items = (asRecord(commitsRes.body)?.items as Array<Record<string, unknown>> | undefined) ?? [];
        expect(items.length).toBeGreaterThanOrEqual(2);
      });
    } finally {
      for (const id of createdProjectIds.reverse()) {
        await call(request, 'DELETE', `${API}/projects/${id}`, { data: {} }).catch(() => undefined);
      }
      for (const id of createdGroupIds.reverse()) {
        await call(request, 'DELETE', `${API}/groups/${id}`, { data: {} }).catch(() => undefined);
      }
    }
  });
});
