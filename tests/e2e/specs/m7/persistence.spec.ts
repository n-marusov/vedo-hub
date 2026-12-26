// Validates: ADR-DES.DATA.storage-stack-strategy
// Validates: ADR-DES.DATA.mcp-audit-strategy
// Validates: ADR-DES.INFRA.ontology-publishing
// Validates: US-social.star-issues
// Validates: REQ-NFR-data.reliability.backup-retention

import { test, expect, type APIRequestContext } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { OWNER_JWT, AGENT_READONLY_JWT } from '../jwt-tokens';
import {
  McpClient,
  MCP_BASE_URL,
  asArray,
  asRecord,
  asString,
} from '../../fixtures/mcp-client';

const API = '/api/v1';
const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };
const REPO_ROOT = resolve(__dirname, '../../../..');
const COMPOSE_FILE = resolve(REPO_ROOT, 'deploy/docker-compose.test.yml');
const ENV_FILE = resolve(REPO_ROOT, 'config/.env.test');
const RESTART_SERVICES = ['social-service', 'publisher-service', 'api-gateway', 'mcp-server'];
const DEFAULT_ALLOWED_SCOPES = ['read', 'propose:abox', 'propose:tbox', 'mr:create'];

const stamp = Date.now();
const tagName = `persist-${stamp}`;
const commitId = `persist-commit-${stamp}`;
const queryName = `Persistence query ${stamp}`;
const issueTitle = `Persistence issue ${stamp}`;

interface ApiResult {
  status: number;
  body: unknown;
  raw: string;
}

async function call(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  path: string,
  data?: unknown,
): Promise<ApiResult> {
  const headers: Record<string, string> = { ...AUTH };
  if (method !== 'GET') {
    headers['Idempotency-Key'] = `persist-${stamp}-${Math.random().toString(36).slice(2, 10)}`;
  }
  const response = await request.fetch(path, { method, headers, data });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = raw;
  }
  return { status: response.status(), body, raw };
}

function logPhase(
  service: string,
  phase: 'create' | 'restart' | 'verify',
  entityId: string,
  details?: unknown,
): void {
  const suffix = details === undefined ? '' : ` details=${JSON.stringify(details)}`;
  console.log(`[persistence] service=${service} phase=${phase} entity=${entityId}${suffix}`);
}

function mismatchMessage(label: string, before: unknown, after: unknown): string {
  return `${label} mismatch\nbefore: ${JSON.stringify(before)}\nafter:  ${JSON.stringify(after)}`;
}

async function findMcpAudit(
  request: APIRequestContext,
  traceId: string,
): Promise<Record<string, unknown> | undefined> {
  const response = await request.get(`${MCP_BASE_URL}/audit/logs?limit=500&tool_name=list_classes`);
  if (response.status() !== 200) {
    return undefined;
  }
  const body = await response.json();
  const records = (asArray(asRecord(body)?.records) ?? []) as Array<Record<string, unknown>>;
  return records.find((record) => record.trace_id === traceId);
}

test.describe('M7 restart persistence (real stack)', () => {
  test('should keep social issue, publisher release, gateway stores and MCP audit intact when services restart', async ({
    request,
  }) => {
    test.setTimeout(240_000);

    // given: a seeded project with an ontology to exercise the real write path
    const projectsRes = await call(request, 'GET', `${API}/projects`);
    expect(
      projectsRes.status,
      `GET /projects failed: ${projectsRes.raw.slice(0, 300)}`,
    ).toBe(200);
    const projectsBody = asRecord(projectsRes.body);
    const projects = (asArray(projectsBody?.data) ??
      asArray(projectsBody?.projects) ??
      (Array.isArray(projectsRes.body) ? projectsRes.body : [])) as Array<Record<string, unknown>>;
    const demo =
      projects.find((project) => project.name === 'Organization' && project.visibility === 'Public') ??
      projects[0];
    expect(demo, 'seeded demo project missing — run `make seed-test`').toBeTruthy();
    const projectId = String(demo?.id ?? '');
    const ontologyId = String(demo?.ontology_id ?? '');
    expect(projectId, `project id missing: ${projectsRes.raw.slice(0, 300)}`).not.toBe('');
    expect(ontologyId, `ontology id missing: ${projectsRes.raw.slice(0, 300)}`).not.toBe('');

    // ── Create phase ──────────────────────────────────────────────────────
    let issueId = '';
    let issueBefore: Record<string, unknown> = {};
    let starCountBeforeRestart = 0;
    await test.step('create social issue and star through API', async () => {
      const res = await call(request, 'POST', `${API}/projects/${projectId}/issues`, {
        title: issueTitle,
        body: 'Created by M7 restart persistence spec',
        template_id: 'bug',
      });
      expect([200, 201], `POST issue failed: ${res.raw.slice(0, 300)}`).toContain(res.status);
      issueBefore = asRecord(res.body) ?? {};
      issueId = String(issueBefore.id ?? '');
      expect(issueId, `issue id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
      logPhase('social-service', 'create', issueId, { project_id: projectId, title: issueTitle });

      const starRes = await call(request, 'POST', `${API}/projects/${projectId}/star`);
      expect([200, 201], `POST star failed: ${starRes.raw.slice(0, 300)}`).toContain(starRes.status);
      const star = asRecord(starRes.body) ?? {};
      expect(star.starred, `star state missing: ${starRes.raw.slice(0, 300)}`).toBe(true);
      starCountBeforeRestart = Number(star.count ?? 0);
      logPhase('social-service', 'create', `star:${projectId}`, { count: starCountBeforeRestart });
    });

    let queryId = '';
    let queryBefore: Record<string, unknown> = {};
    await test.step('create api-gateway saved query through API', async () => {
      const res = await call(request, 'POST', `${API}/projects/${projectId}/saved_queries`, {
        name: queryName,
        dialect: 'sparql',
        query_text: 'SELECT ?s WHERE { ?s ?p ?o }',
        visibility: 'private',
      });
      expect([200, 201], `POST saved_queries failed: ${res.raw.slice(0, 300)}`).toContain(res.status);
      queryBefore = asRecord(res.body) ?? {};
      queryId = String(queryBefore.id ?? '');
      expect(queryId, `saved query id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
      logPhase('api-gateway', 'create', queryId, { project_id: projectId, name: queryName });
    });

    let originalAllowedScopes: string[] = DEFAULT_ALLOWED_SCOPES;
    let policyBefore: Record<string, unknown> = {};
    await test.step('update api-gateway agent policy through API', async () => {
      const originalRes = await call(request, 'GET', `${API}/projects/${projectId}/agent/policy`);
      expect(originalRes.status, `GET agent policy failed: ${originalRes.raw.slice(0, 300)}`).toBe(200);
      const original = asRecord(originalRes.body) ?? {};
      const existing = (asArray(original.allowed_scopes) ?? []).filter(
        (scope): scope is string => typeof scope === 'string',
      );
      originalAllowedScopes = existing.length > 0 ? existing : DEFAULT_ALLOWED_SCOPES;
      const targetScopes =
        originalAllowedScopes.length === 1 && originalAllowedScopes[0] === 'read'
          ? ['read', 'propose:abox']
          : ['read'];

      const res = await call(request, 'PUT', `${API}/projects/${projectId}/agent/policy`, {
        allowed_scopes: targetScopes,
        denied_scopes: [],
      });
      expect(res.status, `PUT agent policy failed: ${res.raw.slice(0, 300)}`).toBe(200);
      policyBefore = asRecord(res.body) ?? {};
      expect(policyBefore.allowed_scopes).toEqual(targetScopes);
      logPhase('api-gateway', 'create', `policy:${projectId}`, { allowed_scopes: targetScopes });
    });

    let releaseId = '';
    let releaseBefore: Record<string, unknown> = {};
    let deploymentBefore: Record<string, unknown> = {};
    await test.step('publish publisher release and deployment through API', async () => {
      const res = await call(request, 'POST', `${API}/projects/${projectId}/releases`, {
        tag_name: tagName,
        name: `Persistence release ${stamp}`,
        description: 'Created by M7 restart persistence spec',
        commit_id: commitId,
        visibility: 'public',
        changelog: ['restart-check'],
      });
      expect([200, 201], `POST release failed: ${res.raw.slice(0, 300)}`).toContain(res.status);
      releaseBefore = asRecord(res.body) ?? {};
      releaseId = String(releaseBefore.id ?? '');
      expect(releaseId, `release id missing: ${res.raw.slice(0, 300)}`).not.toBe('');
      logPhase('publisher-service', 'create', releaseId, { tag: tagName, commit: commitId });

      const deploymentsRes = await call(
        request,
        'GET',
        `${API}/projects/${projectId}/deployments?include_stopped=true`,
      );
      expect(deploymentsRes.status, `GET deployments failed: ${deploymentsRes.raw.slice(0, 300)}`).toBe(200);
      const deployments = (asArray(asRecord(deploymentsRes.body)?.deployments) ?? []) as Array<
        Record<string, unknown>
      >;
      deploymentBefore =
        deployments.find((deployment) => deployment.commit_id === commitId) ?? {};
      expect(
        deploymentBefore.id,
        `deployment for commit ${commitId} missing before restart: ${deploymentsRes.raw.slice(0, 300)}`,
      ).toBeTruthy();
      logPhase('publisher-service', 'create', String(deploymentBefore.id), {
        commit: commitId,
        version: deploymentBefore.version,
      });
    });

    const mcp = new McpClient(MCP_BASE_URL);
    const mcpTraceId = `persist-${stamp}-${Math.random().toString(36).slice(2, 8)}`;
    let auditBefore: Record<string, unknown> = {};
    await test.step('call MCP tool and capture audit record', async () => {
      const outcome = await mcp.callTool(
        'list_classes',
        { project_id: ontologyId },
        AGENT_READONLY_JWT,
        mcpTraceId,
      );
      expect(outcome.ok, `list_classes failed: ${JSON.stringify(outcome.error)}`).toBe(true);
      logPhase('mcp-server', 'create', mcpTraceId, { tool: 'list_classes' });

      const found = await findMcpAudit(request, mcpTraceId);
      expect(found, `MCP audit record for trace ${mcpTraceId} missing before restart`).toBeTruthy();
      auditBefore = found ?? {};
      logPhase('mcp-server', 'create', String(auditBefore.id ?? ''), { trace_id: mcpTraceId });
    });

    // ── Restart phase ─────────────────────────────────────────────────────
    await test.step('restart social, publisher, gateway and MCP containers', async () => {
      logPhase('all', 'restart', RESTART_SERVICES.join(','));
      const composePrefix = ['compose', '--env-file', ENV_FILE, '-f', COMPOSE_FILE];
      const restartOutput = execFileSync(
        'docker',
        [...composePrefix, 'restart', ...RESTART_SERVICES],
        { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 },
      );
      console.log(`[persistence] docker compose restart: ${restartOutput.trim()}`);
      const waitOutput = execFileSync(
        'docker',
        [...composePrefix, 'up', '-d', '--wait', '--wait-timeout', '180', ...RESTART_SERVICES],
        { cwd: REPO_ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 200_000 },
      );
      console.log(`[persistence] docker compose wait: ${waitOutput.trim()}`);
    });

    // ── Verify phase ──────────────────────────────────────────────────────
    await test.step('verify social issue and star counter survive restart', async () => {
      const res = await call(request, 'GET', `${API}/projects/${projectId}/issues/${issueId}`);
      logPhase('social-service', 'verify', issueId, { status: res.status });
      const after = asRecord(res.body) ?? {};
      expect(res.status, mismatchMessage('social issue HTTP status', issueBefore, { status: res.status, body: res.body })).toBe(200);
      expect(after.id, mismatchMessage('social issue id', issueBefore, after)).toBe(issueBefore.id);
      expect(after.title, mismatchMessage('social issue title', issueBefore, after)).toBe(issueBefore.title);

      const starRes = await call(request, 'GET', `${API}/projects/${projectId}/star`);
      logPhase('social-service', 'verify', `star:${projectId}`, { status: starRes.status });
      const starAfter = asRecord(starRes.body) ?? {};
      expect(
        starRes.status,
        mismatchMessage('social star HTTP status', { count: starCountBeforeRestart }, { status: starRes.status, body: starRes.body }),
      ).toBe(200);
      expect(starAfter.starred, mismatchMessage('social star state', { starred: true }, starAfter)).toBe(true);
      expect(
        Number(starAfter.count ?? -1),
        mismatchMessage('social star count', { count: starCountBeforeRestart }, starAfter),
      ).toBe(starCountBeforeRestart);
    });

    await test.step('verify api-gateway saved query survives restart', async () => {
      const res = await call(
        request,
        'GET',
        `${API}/projects/${projectId}/saved_queries/${queryId}`,
      );
      logPhase('api-gateway', 'verify', queryId, { status: res.status });
      const after = asRecord(res.body) ?? {};
      expect(
        res.status,
        mismatchMessage('saved query HTTP status', queryBefore, { status: res.status, body: res.body }),
      ).toBe(200);
      expect(after.id, mismatchMessage('saved query id', queryBefore, after)).toBe(queryBefore.id);
      expect(after.name, mismatchMessage('saved query name', queryBefore, after)).toBe(queryBefore.name);
      expect(after.query_text, mismatchMessage('saved query text', queryBefore, after)).toBe(
        queryBefore.query_text,
      );
    });

    await test.step('verify api-gateway agent policy survives restart', async () => {
      try {
        const res = await call(request, 'GET', `${API}/projects/${projectId}/agent/policy`);
        logPhase('api-gateway', 'verify', `policy:${projectId}`, { status: res.status });
        const after = asRecord(res.body) ?? {};
        expect(
          res.status,
          mismatchMessage('agent policy HTTP status', policyBefore, { status: res.status, body: res.body }),
        ).toBe(200);
        expect(
          after.allowed_scopes,
          mismatchMessage('agent policy allowed_scopes', policyBefore, after),
        ).toEqual(policyBefore.allowed_scopes);
        expect(after.project_id, mismatchMessage('agent policy project_id', policyBefore, after)).toBe(
          policyBefore.project_id,
        );
      } finally {
        await call(request, 'PUT', `${API}/projects/${projectId}/agent/policy`, {
          allowed_scopes: originalAllowedScopes,
          denied_scopes: [],
        });
      }
    });

    await test.step('verify publisher release and deployment survive restart', async () => {
      const releaseRes = await call(
        request,
        'GET',
        `${API}/projects/${projectId}/releases/${encodeURIComponent(tagName)}`,
      );
      logPhase('publisher-service', 'verify', releaseId, { status: releaseRes.status, tag: tagName });
      const releaseAfter = asRecord(releaseRes.body) ?? {};
      expect(
        releaseRes.status,
        mismatchMessage('release HTTP status', releaseBefore, { status: releaseRes.status, body: releaseRes.body }),
      ).toBe(200);
      expect(releaseAfter.id, mismatchMessage('release id', releaseBefore, releaseAfter)).toBe(
        releaseBefore.id,
      );
      expect(releaseAfter.tag_name, mismatchMessage('release tag_name', releaseBefore, releaseAfter)).toBe(
        tagName,
      );
      expect(releaseAfter.commit_id, mismatchMessage('release commit_id', releaseBefore, releaseAfter)).toBe(
        commitId,
      );

      const deploymentsRes = await call(
        request,
        'GET',
        `${API}/projects/${projectId}/deployments?include_stopped=true`,
      );
      logPhase('publisher-service', 'verify', String(deploymentBefore.id), {
        status: deploymentsRes.status,
      });
      const deployments = (asArray(asRecord(deploymentsRes.body)?.deployments) ?? []) as Array<
        Record<string, unknown>
      >;
      const deploymentAfter =
        deployments.find((deployment) => deployment.commit_id === commitId) ?? {};
      expect(
        deploymentAfter.id,
        mismatchMessage('deployment record', deploymentBefore, deployments),
      ).toBe(deploymentBefore.id);
      expect(
        deploymentAfter.version,
        mismatchMessage('deployment version', deploymentBefore, deploymentAfter),
      ).toBe(deploymentBefore.version);
    });

    await test.step('verify MCP audit record survives restart', async () => {
      const after = await findMcpAudit(request, mcpTraceId);
      logPhase('mcp-server', 'verify', String(auditBefore.id ?? ''), {
        trace_id: mcpTraceId,
        found: Boolean(after),
      });
      expect(after, mismatchMessage('MCP audit record', auditBefore, after)).toBeTruthy();
      expect(after?.id, mismatchMessage('MCP audit id', auditBefore, after)).toBe(auditBefore.id);
      expect(after?.trace_id, mismatchMessage('MCP audit trace_id', auditBefore, after)).toBe(mcpTraceId);
      expect(after?.tool_name, mismatchMessage('MCP audit tool_name', auditBefore, after)).toBe(
        'list_classes',
      );
      expect(after?.status, mismatchMessage('MCP audit status', auditBefore, after)).toBe('ok');
      expect(asString(after?.user_id)).toBeTruthy();
    });
  });
});
