// Validates: ADR-DES.INTEGRATION.mcp-server-query-adoption
// Validates: ADR-DES.DATA.mcp-audit-strategy
// Validates: US-query.mcp.query-graph
// Validates: REQ-FR-agent.model.retrieve

import { test, expect, type APIRequestContext } from '@playwright/test';
import { OWNER_JWT, AGENT_READONLY_JWT, VIEWER_JWT } from '../jwt-tokens';
import { McpClient, MCP_BASE_URL, asArray, asRecord, asString } from '../../fixtures/mcp-client';

const API = '/api/v1';
const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };
const VIEWER_AUTH = { Authorization: `Bearer ${VIEWER_JWT}` };

function delay(ms: number): Promise<void> {
  const { promise, resolve } = Promise.withResolvers<void>();
  setTimeout(resolve, ms);
  return promise;
}

async function getJson(request: APIRequestContext, path: string, headers: Record<string, string>) {
  const response = await request.get(path, { headers });
  const raw = await response.text();
  let body: unknown = null;
  try {
    body = raw ? JSON.parse(raw) : null;
  } catch {
    body = raw;
  }
  return { status: response.status(), body, raw };
}

test.describe('M7 MCP JSON-RPC smoke (real stack)', () => {
  test('should initialize, list tools, call list_classes and expose audit row when read-capability token is used', async ({
    request,
  }) => {
    const mcp = new McpClient(MCP_BASE_URL);
    const token = AGENT_READONLY_JWT;

    let toolTraceId = '';

    await test.step('initialize returns server info', async () => {
      const init = await mcp.rpc(
        'initialize',
        {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'm7-mcp-smoke', version: '1.0.0' },
        },
        token,
      );
      expect(init.httpStatus, `initialize HTTP status: ${JSON.stringify(init.body)}`).toBe(200);
      expect(init.body.error, `initialize error: ${JSON.stringify(init.body.error)}`).toBeUndefined();
      const result = asRecord(init.body.result);
      expect(result, `initialize result missing: ${JSON.stringify(init.body)}`).toBeTruthy();
      expect(asRecord(result?.serverInfo)?.name ?? asString(result?.protocolVersion)).toBeTruthy();
    });

    await test.step('tools/list advertises read-only tools', async () => {
      const listed = await mcp.rpc('tools/list', undefined, token);
      expect(listed.httpStatus).toBe(200);
      const tools = asArray(asRecord(listed.body.result)?.tools) ?? [];
      const names = tools.map((tool) => asString(asRecord(tool)?.name)).filter(Boolean);
      expect(names, `tools/list names: ${JSON.stringify(names)}`).toContain('list_classes');
      expect(names).toContain('introspect_ontology');
      expect(names).not.toContain('write_class');
    });

    await test.step('tools/call list_classes returns ontology classes', async () => {
      const projects = await getJson(request, `${API}/projects`, AUTH);
      expect(projects.status, `GET /projects failed: ${projects.raw.slice(0, 300)}`).toBe(200);
      const list = (asArray(asRecord(projects.body)?.data) ??
        asArray(asRecord(projects.body)?.projects) ??
        []) as Array<Record<string, unknown>>;
      const demo = list.find((p) => p.name === 'Organization' && p.visibility === 'Public');
      expect(demo, 'seeded Organization demo project missing — run `make seed-test`').toBeTruthy();
      const ontologyId = String(demo?.ontology_id ?? '');
      expect(ontologyId).not.toBe('');

      const outcome = await mcp.callTool('list_classes', { project_id: ontologyId }, token);
      toolTraceId = outcome.traceId;
      expect(outcome.ok, `list_classes failed: ${JSON.stringify(outcome.error)}`).toBe(true);
      const data = asRecord(outcome.data);
      const items = asArray(data?.items) ?? [];
      expect(items.length, 'list_classes returned no classes').toBeGreaterThan(0);
    });

    await test.step('owner audit API exposes the MCP audit row', async () => {
      expect(toolTraceId).not.toBe('');

      let matched: Record<string, unknown> | undefined;
      for (let attempt = 0; attempt < 5 && !matched; attempt += 1) {
        const audit = await getJson(request, `${API}/audit/mcp?limit=100`, {
          ...AUTH,
          'X-Trace-Id': toolTraceId,
        });
        expect(audit.status, `GET /audit/mcp failed: ${audit.raw.slice(0, 300)}`).toBe(200);
        const records = (asArray(asRecord(audit.body)?.records) ?? []) as Array<Record<string, unknown>>;
        matched = records.find(
          (record) => record.trace_id === toolTraceId && record.tool_name === 'list_classes',
        );
        if (!matched) await delay(250);
      }
      expect(matched, `audit row for trace ${toolTraceId} not found`).toBeTruthy();
      expect(matched?.status).toBe('ok');

      const viewer = await getJson(request, `${API}/audit/mcp`, VIEWER_AUTH);
      expect(viewer.status, 'audit route must be tenant-admin only').toBe(403);
    });
  });
});
