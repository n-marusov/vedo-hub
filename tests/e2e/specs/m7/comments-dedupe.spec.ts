// Validates: US-team.comments.feed
// Validates: US-team.comments.visibility
// Validates: UC-team.comments.view-project-comment-feed
//
// KI-048 regression: comments live once under the canonical ontology id and
// project-id / ontology-id queries return the same logical set.

import { test, expect, type APIRequestContext } from '../../fixtures/auth.fixture';
import { OWNER_JWT } from '../jwt-tokens';

const API = '/api/v1';

interface ApiResponse {
  status: number;
  body: unknown;
  raw: string;
}

const stamp = Date.now();

function authHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${OWNER_JWT}` };
}

function idempotencyHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    ...authHeaders(),
    'Idempotency-Key': `m7-comments-${stamp}-${Math.random().toString(36).slice(2, 10)}`,
    ...extra,
  };
}

async function call(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<ApiResponse> {
  const headers = method === 'GET' ? authHeaders() : idempotencyHeaders();
  const response = await request.fetch(path, {
    method,
    headers,
    ...(data === undefined ? {} : { data }),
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

function unwrapData(body: unknown): unknown {
  const record = asRecord(body);
  return record && 'data' in record ? record.data : body;
}

function expectOk(res: ApiResponse, label: string, expected: number[] = [200, 201]) {
  expect(
    expected,
    `${label} -> unexpected status ${res.status}; body=${res.raw.slice(0, 500)}`,
  ).toContain(res.status);
}

function commentList(res: ApiResponse): {
  ids: string[];
  bodies: string[];
  ontologyIds: string[];
} {
  const data = asRecord(unwrapData(res.body)) ?? asRecord(res.body) ?? {};
  const comments = Array.isArray(data.comments)
    ? (data.comments as Array<Record<string, unknown>>)
    : [];
  return {
    ids: comments.map((comment) => String(comment.id ?? '')).sort(),
    bodies: comments.map((comment) => String(comment.body ?? '')).sort(),
    ontologyIds: comments.map((comment) => String(comment.ontology_id ?? '')),
  };
}

test.describe('M7 comments canonical scope (KI-048)', () => {
  test('should return one comment set for project and ontology ids and store new comments canonically', async ({
    page,
    request,
  }) => {
    let createdGroupId = '';
    let createdProjectId = '';

    try {
      let seededProject: Record<string, unknown> | undefined;
      await test.step('seeded demo project has comments under canonical ontology id', async () => {
        const res = await call(request, 'GET', `${API}/projects`);
        expectOk(res, 'GET /projects', [200]);
        const data = unwrapData(res.body);
        const projects = Array.isArray(data)
          ? (data as Array<Record<string, unknown>>)
          : ((asRecord(data)?.items as Array<Record<string, unknown>> | undefined) ?? []);
        seededProject = projects.find((project) => project.name === 'Organization');
        expect(
          seededProject,
          'seeded Organization demo project missing — run `make seed-test`',
        ).toBeTruthy();
        expect(String(seededProject?.id ?? '')).not.toBe('');
        expect(String(seededProject?.ontology_id ?? '')).not.toBe('');
        expect(seededProject?.id).not.toBe(seededProject?.ontology_id);
      });

      const seededProjectId = String(seededProject?.id ?? '');
      const seededOntologyId = String(seededProject?.ontology_id ?? '');

      await test.step('seeded Organization comments counted once under canonical ontology id', async () => {
        const res = await call(
          request,
          'GET',
          `${API}/comments/count?ontology_id=${seededOntologyId}&entity_id=Organization`,
        );
        expectOk(res, 'GET /comments/count', [200]);
        const data = asRecord(unwrapData(res.body)) ?? asRecord(res.body) ?? {};
        // Clean seed stores exactly one Organization comment; legacy seeding
        // stored it twice (project.id + ontology_id).
        expect(Number(data.total ?? data.count ?? 0)).toBe(1);
      });
      await test.step('project-id and ontology-id queries return the same seeded set', async () => {
        const byProject = await call(
          request,
          'GET',
          `${API}/ontologies/${seededProjectId}/comments?entity_id=Organization&page_size=100`,
        );
        const byOntology = await call(
          request,
          'GET',
          `${API}/ontologies/${seededOntologyId}/comments?entity_id=Organization&page_size=100`,
        );
        const projectRoute = await call(
          request,
          'GET',
          `${API}/projects/${seededProjectId}/comments?entity_id=Organization&page_size=100`,
        );
        expectOk(byProject, 'comments by project id', [200]);
        expectOk(byOntology, 'comments by ontology id', [200]);
        expectOk(projectRoute, 'comments by project route', [200]);

        const a = commentList(byProject);
        const b = commentList(byOntology);
        const c = commentList(projectRoute);
        expect(a.ids.length).toBeGreaterThan(0);
        expect(a.ids).toEqual(b.ids);
        expect(a.ids).toEqual(c.ids);
        expect(a.bodies).toEqual(b.bodies);
        expect(new Set(a.ids).size).toBe(a.ids.length);
        for (const ontologyId of [...a.ontologyIds, ...b.ontologyIds, ...c.ontologyIds]) {
          expect(ontologyId).toBe(seededOntologyId);
        }
      });

      let projectId = '';
      let projectOntologyId = '';
      await test.step('create an isolated project for new comment verification', async () => {
        const groupRes = await call(request, 'POST', `${API}/groups`, {
          name: `M7 Comments Group ${stamp}`,
          description: 'KI-048 comment canonicalization group',
          visibility: 'Private',
        });
        expectOk(groupRes, 'POST /groups');
        const group = asRecord(unwrapData(groupRes.body)) ?? asRecord(groupRes.body) ?? {};
        createdGroupId = String(group.id ?? '');
        expect(createdGroupId).not.toBe('');

        const projectRes = await call(request, 'POST', `${API}/projects`, {
          name: `M7 Comments Project ${stamp}`,
          group_id: createdGroupId,
          description: 'KI-048 comment canonicalization project',
          visibility: 'Private',
        });
        expectOk(projectRes, 'POST /projects');
        const project = asRecord(unwrapData(projectRes.body)) ?? asRecord(projectRes.body) ?? {};
        projectId = String(project.id ?? '');
        projectOntologyId = String(project.ontology_id ?? '');
        expect(projectId).not.toBe('');
        expect(projectOntologyId).not.toBe('');
        expect(projectId).not.toBe(projectOntologyId);
        createdProjectId = projectId;
      });

      const commentBody = `Canonical comment ${stamp}`;
      await test.step('new comment created via project id uses canonical ontology and entity id', async () => {
        const createRes = await call(request, 'POST', `${API}/projects/${projectId}/comments`, {
          entity_id: projectId,
          entity_type: 'class',
          body: commentBody,
        });
        expectOk(createRes, 'POST /projects/:id/comments');
        const created =
          asRecord(unwrapData(createRes.body)) ?? asRecord(createRes.body) ?? {};
        expect(created.ontology_id).toBe(projectOntologyId);
        expect(created.entity_id).toBe(projectOntologyId);
      });

      await test.step('new comment is visible once through project and ontology queries', async () => {
        const byProjectId = await call(
          request,
          'GET',
          `${API}/ontologies/${projectId}/comments?entity_id=${projectId}&page_size=100`,
        );
        const byOntologyId = await call(
          request,
          'GET',
          `${API}/ontologies/${projectOntologyId}/comments?entity_id=${projectOntologyId}&page_size=100`,
        );
        const byProjectRoute = await call(
          request,
          'GET',
          `${API}/projects/${projectId}/comments?entity_id=${projectId}&page_size=100`,
        );
        for (const [label, res] of [
          ['project id', byProjectId],
          ['ontology id', byOntologyId],
          ['project route', byProjectRoute],
        ] as const) {
          expectOk(res, `GET comments by ${label}`, [200]);
          const list = commentList(res);
          expect(list.bodies).toEqual([commentBody]);
          expect(new Set(list.ids).size).toBe(1);
          expect(list.ontologyIds).toEqual([projectOntologyId]);
        }
      });

      await test.step('CommentsPage renders the same thread for project and ontology context', async () => {
        await page.goto(
          `/comments?projectId=${encodeURIComponent(projectId)}&entityId=${encodeURIComponent(projectId)}&entityType=class`,
        );
        await expect(page.getByText(commentBody)).toHaveCount(1, { timeout: 15_000 });

        await page.goto(
          `/comments?ontologyId=${encodeURIComponent(projectOntologyId)}&entityId=${encodeURIComponent(projectOntologyId)}&entityType=class`,
        );
        await expect(page.getByText(commentBody)).toHaveCount(1, { timeout: 15_000 });
      });
    } finally {
      if (createdProjectId) {
        await call(request, 'DELETE', `${API}/projects/${createdProjectId}`).catch(() => undefined);
      }
      if (createdGroupId) {
        await call(request, 'DELETE', `${API}/groups/${createdGroupId}`).catch(() => undefined);
      }
    }
  });
});
