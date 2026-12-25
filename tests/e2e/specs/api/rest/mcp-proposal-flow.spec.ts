// Validates: REQ-FR-agent.assist.propose-changes
// Validates: US-agent.authoring.propose-changes
// Validates: ADR-DES.INTEGRATION.mcp-server-query-adoption
// Validates: US-query.mcp.query-graph

import { test, expect } from '../../fixtures';
import { OWNER_JWT, AGENT_JWT, AGENT_READONLY_JWT } from '../../jwt-tokens';
import {
  McpClient,
  MCP_BASE_URL,
  asArray,
  asNumber,
  asRecord,
  asString,
} from '../../../fixtures/mcp-client';

const API = '/api/v1';
const AUTH = { Authorization: `Bearer ${OWNER_JWT}` };

const stamp = Date.now();
const classId = `E2EAgentClass_${stamp}`;
const propertyId = `E2EAgentProperty_${stamp}`;
const individualId = `E2EAgentIndividual_${stamp}`;

let groupId = '';
let projectId = '';
let sandboxId = '';
let branchName = '';
let classCommitId = '';
let propertyCommitId = '';
let individualCommitId = '';

const mcp = new McpClient(MCP_BASE_URL);

function commitIdsFromHistory(data: unknown): string[] {
  const items = asArray(asRecord(data)?.items) ?? [];
  return items
    .map((item) => asString(asRecord(item)?.id))
    .filter((id): id is string => id !== undefined);
}

function historyTotal(data: unknown): number {
  return asNumber(asRecord(data)?.total) ?? 0;
}

test.describe('MCP proposal flow — create-only agent write path', () => {
  test.beforeAll(async ({ request }) => {
    const groupRes = await request.post(`${API}/groups`, {
      data: { name: `MCPProposal-${stamp}`, description: 'MCP proposal flow spec', visibility: 'public' },
      headers: AUTH,
    });
    const groupBody: unknown = await groupRes.json();
    groupId =
      asString(asRecord(asRecord(groupBody)?.data)?.id) ??
      asString(asRecord(groupBody)?.id) ??
      '';

    const projectRes = await request.post(`${API}/projects`, {
      data: { name: `MCP Proposal Project ${stamp}`, group_id: groupId, visibility: 'internal' },
      headers: AUTH,
    });
    const projectBody: unknown = await projectRes.json();
    projectId =
      asString(asRecord(asRecord(projectBody)?.data)?.id) ??
      asString(asRecord(projectBody)?.id) ??
      '';
    expect(projectId, `project creation failed: ${JSON.stringify(projectBody)}`).not.toBe('');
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

  test('should advertise create-only proposal tools and hide mutating tools when listing tools', async () => {
    const tools = await mcp.listTools(AGENT_JWT);
    const names = tools.map((tool) => tool.name);

    for (const expected of ['create_sandbox', 'create_proposal', 'create_merge_request']) {
      expect(names, `missing tool ${expected}`).toContain(expected);
    }
    for (const forbidden of ['write_class', 'delete_individual', 'merge_self', 'publish_public']) {
      expect(names, `forbidden tool ${forbidden} must not be exposed`).not.toContain(forbidden);
    }

    const sandbox = tools.find((tool) => tool.name === 'create_sandbox');
    expect(sandbox?.inputSchema?.required).toEqual(expect.arrayContaining(['project_id', 'name']));

    const proposal = tools.find((tool) => tool.name === 'create_proposal');
    expect(proposal?.inputSchema?.required).toEqual(
      expect.arrayContaining(['project_id', 'sandbox_id', 'entity_type', 'payload']),
    );

    const mergeRequest = tools.find((tool) => tool.name === 'create_merge_request');
    expect(mergeRequest?.inputSchema?.required).toEqual(
      expect.arrayContaining(['project_id', 'source_branch', 'title']),
    );
  });

  test('should create a sandbox in the agent branch namespace when the agent has propose scopes', async () => {
    const outcome = await mcp.callTool(
      'create_sandbox',
      { project_id: projectId, name: `e2e-draft-${stamp}` },
      AGENT_JWT,
    );

    expect(outcome.ok, `create_sandbox failed: ${JSON.stringify(outcome.error)}`).toBe(true);
    const sandbox = asRecord(outcome.data);
    sandboxId = asString(sandbox?.id) ?? '';
    branchName = asString(sandbox?.branch_name) ?? '';
    expect(sandboxId).not.toBe('');
    expect(branchName).toContain('branches/e2e-agent/');
    expect(asString(sandbox?.client_id)).toBe('e2e-agent');
  });

  test('should create class, property and individual proposals with real branch and commit ids when the agent proposes', async () => {
    expect(sandboxId, 'sandbox must be created first').not.toBe('');

    const classOutcome = await mcp.callTool(
      'create_proposal',
      {
        project_id: projectId,
        sandbox_id: sandboxId,
        entity_type: 'class',
        payload: { id: classId, label: 'E2E Agent Class' },
      },
      AGENT_JWT,
    );
    expect(classOutcome.ok, `class proposal failed: ${JSON.stringify(classOutcome.error)}`).toBe(true);
    const classProposal = asRecord(classOutcome.data);
    expect(asString(classProposal?.branch_name)).toBe(branchName);
    classCommitId = asString(classProposal?.commit_id) ?? '';
    expect(classCommitId).not.toBe('');
    expect(asString(classProposal?.status)).toBe('draft');

    const propertyOutcome = await mcp.callTool(
      'create_proposal',
      {
        project_id: projectId,
        sandbox_id: sandboxId,
        entity_type: 'property',
        payload: {
          id: propertyId,
          label: 'E2E Agent Property',
          property_type: 'object',
          domains: [classId],
          ranges: [classId],
        },
      },
      AGENT_JWT,
    );
    expect(propertyOutcome.ok, `property proposal failed: ${JSON.stringify(propertyOutcome.error)}`).toBe(true);
    const propertyProposal = asRecord(propertyOutcome.data);
    expect(asString(propertyProposal?.branch_name)).toBe(branchName);
    propertyCommitId = asString(propertyProposal?.commit_id) ?? '';
    expect(propertyCommitId).not.toBe('');

    const individualOutcome = await mcp.callTool(
      'create_proposal',
      {
        project_id: projectId,
        sandbox_id: sandboxId,
        entity_type: 'individual',
        payload: { id: individualId, label: 'E2E Agent Individual', class_id: classId },
      },
      AGENT_JWT,
    );
    expect(individualOutcome.ok, `individual proposal failed: ${JSON.stringify(individualOutcome.error)}`).toBe(true);
    const individualProposal = asRecord(individualOutcome.data);
    expect(asString(individualProposal?.branch_name)).toBe(branchName);
    individualCommitId = asString(individualProposal?.commit_id) ?? '';
    expect(individualCommitId).not.toBe('');

    const commitIds = new Set([classCommitId, propertyCommitId, individualCommitId]);
    expect(commitIds.size).toBe(3);
  });

  test('should expose committed proposals on the requested branch when commit history is queried', async () => {
    const outcome = await mcp.callTool(
      'get_commit_history',
      { project_id: projectId, branch: branchName },
      AGENT_JWT,
    );

    expect(outcome.ok, `get_commit_history failed: ${JSON.stringify(outcome.error)}`).toBe(true);
    const ids = commitIdsFromHistory(outcome.data);
    for (const commitId of [classCommitId, propertyCommitId, individualCommitId]) {
      expect(ids, `branch history missing commit ${commitId}`).toContain(commitId);
    }
  });

  test('should open a merge request from the agent branch to main when the agent has mr:create', async () => {
    const outcome = await mcp.callTool(
      'create_merge_request',
      {
        project_id: projectId,
        source_branch: branchName,
        title: `Agent proposal ${stamp}`,
        target_branch: 'main',
      },
      AGENT_JWT,
    );

    expect(outcome.ok, `create_merge_request failed: ${JSON.stringify(outcome.error)}`).toBe(true);
    const mr = asRecord(outcome.data);
    expect(asNumber(mr?.iid)).toBeDefined();
    expect(asString(mr?.source_branch)).toBe(branchName);
    expect(asString(mr?.target_branch)).toBe('main');
    expect(asString(mr?.state)).toBe('opened');
  });

  test('should reject delete, move, rename and constraint payloads before creating a commit when the agent proposes', async () => {
    const before = await mcp.callTool(
      'get_commit_history',
      { project_id: projectId, branch: branchName },
      AGENT_JWT,
    );
    expect(before.ok).toBe(true);
    const beforeTotal = historyTotal(before.data);

    for (const op of ['delete', 'move', 'rename', 'constraint']) {
      const outcome = await mcp.callTool(
        'create_proposal',
        {
          project_id: projectId,
          sandbox_id: sandboxId,
          entity_type: 'class',
          payload: { id: classId, label: 'E2E Agent Class', [op]: true },
        },
        AGENT_JWT,
      );
      expect(outcome.ok, `${op} payload must be rejected`).toBe(false);
      expect(outcome.error?.code).toBe('AGENT-PROPOSAL-SCOPE-VIOLATION');
      expect(outcome.error?.message ?? '').toContain('422');
    }

    const after = await mcp.callTool(
      'get_commit_history',
      { project_id: projectId, branch: branchName },
      AGENT_JWT,
    );
    expect(after.ok).toBe(true);
    expect(historyTotal(after.data)).toBe(beforeTotal);
  });

  test('should deny proposal tool calls when the token only carries read capability', async () => {
    const sandboxOutcome = await mcp.callTool(
      'create_sandbox',
      { project_id: projectId, name: `readonly-${stamp}` },
      AGENT_READONLY_JWT,
    );
    expect(sandboxOutcome.ok).toBe(false);
    expect(sandboxOutcome.error?.code).toBe('FORBIDDEN_CAPABILITY_SCOPE');

    const proposalOutcome = await mcp.callTool(
      'create_proposal',
      {
        project_id: projectId,
        sandbox_id: sandboxId,
        entity_type: 'class',
        payload: { id: `${classId}_readonly`, label: 'Readonly' },
      },
      AGENT_READONLY_JWT,
    );
    expect(proposalOutcome.ok).toBe(false);
    expect(proposalOutcome.error?.code).toBe('FORBIDDEN_CAPABILITY_SCOPE');
  });

  test('should not expose proposed entities on the main branch when proposals only live on the agent branch', async ({ page }) => {
    const res = await page.request.get(`${API}/ontologies/${projectId}/classes/${classId}`, {
      headers: AUTH,
    });
    expect([404, 200]).toContain(res.status());
    if (res.status() === 200) {
      const body: unknown = await res.json();
      expect(asString(asRecord(body)?.id), 'main branch must not materialize the agent-proposed class').not.toBe(
        classId,
      );
    } else {
      expect(res.status()).toBe(404);
    }
  });
});
