// REST API client for agent sandboxes, proposals, deterministic gate, policy
// and audit (US-agent.sandbox.create-draft, US-agent.gate.run-deterministic-gate).

import { apiRequest } from '@/api/http'

export interface AgentGateDecision {
  decision: string
  reasons: string[]
  gate_actor: string
  policy_version: string
  base_commit_id: string
  at: string
}

export interface AgentProposal {
  id: string
  sandbox_id: string
  entity_type: string
  payload: Record<string, unknown>
  status: string
  branch_name: string
  commit_id?: string
  gate_decision?: AgentGateDecision
  gate_actor?: string
  policy_version: string
  base_commit_id?: string
  accepted_by?: string
  created_at: string
  updated_at: string
}

export interface AgentSandbox {
  id: string
  project_id: string
  client_id: string
  name: string
  branch_name: string
  base_commit_id?: string
  status: string
  policy_version: string
  created_at: string
  updated_at: string
  proposals?: AgentProposal[]
}

export interface AgentPolicy {
  project_id: string
  allowed_scopes: string[]
  denied_scopes: string[]
  version: string
}

export interface AgentAuditEntry {
  id: string
  project_id: string
  action: string
  decision: string
  actor: string
  policy_version?: string
  base_commit_id?: string
  details?: Record<string, unknown>
  at: string
}

export interface AgentGateResult {
  decision: string
  reasons: string[]
  gate_actor: string
  policy_version: string
  base_commit_id: string
  proposals: AgentProposal[]
}

function agentPath(projectId: string, suffix = ''): string {
  return `/projects/${encodeURIComponent(projectId)}/agent${suffix}`
}

export async function listSandboxes(projectId: string, clientId?: string): Promise<AgentSandbox[]> {
  const data = await apiRequest<{ sandboxes?: AgentSandbox[] }>(
    'agent',
    'listSandboxes',
    {
      method: 'GET',
      url: agentPath(projectId, '/sandboxes'),
      params: clientId ? { client_id: clientId } : undefined
    },
    { projectId }
  )
  return data.sandboxes ?? []
}

export async function createSandbox(
  projectId: string,
  payload: { name: string; client_id?: string; base_commit_id?: string }
): Promise<AgentSandbox> {
  return apiRequest<AgentSandbox>(
    'agent',
    'createSandbox',
    {
      method: 'POST',
      url: agentPath(projectId, '/sandboxes'),
      data: payload
    },
    { projectId, name: payload.name }
  )
}

export async function getSandbox(projectId: string, sandboxId: string): Promise<AgentSandbox> {
  return apiRequest<AgentSandbox>(
    'agent',
    'getSandbox',
    {
      method: 'GET',
      url: agentPath(projectId, `/sandboxes/${encodeURIComponent(sandboxId)}`)
    },
    { projectId, sandboxId }
  )
}

export async function createProposal(
  projectId: string,
  sandboxId: string,
  payload: { entity_type: string; payload: Record<string, unknown> }
): Promise<AgentProposal> {
  return apiRequest<AgentProposal>(
    'agent',
    'createProposal',
    {
      method: 'POST',
      url: agentPath(projectId, `/sandboxes/${encodeURIComponent(sandboxId)}/proposals`),
      data: payload
    },
    { projectId, sandboxId, entityType: payload.entity_type }
  )
}

export async function runDeterministicGate(
  projectId: string,
  sandboxId: string
): Promise<AgentGateResult> {
  return apiRequest<AgentGateResult>(
    'agent',
    'runGate',
    {
      method: 'POST',
      url: agentPath(projectId, `/sandboxes/${encodeURIComponent(sandboxId)}/gate`)
    },
    { projectId, sandboxId }
  )
}

export async function acceptProposal(
  projectId: string,
  sandboxId: string,
  proposalId: string
): Promise<AgentProposal> {
  return apiRequest<AgentProposal>(
    'agent',
    'acceptProposal',
    {
      method: 'POST',
      url: agentPath(
        projectId,
        `/sandboxes/${encodeURIComponent(sandboxId)}/proposals/${encodeURIComponent(proposalId)}/accept`
      )
    },
    { projectId, sandboxId, proposalId }
  )
}

export async function getAgentPolicy(projectId: string): Promise<AgentPolicy> {
  return apiRequest<AgentPolicy>(
    'agent',
    'getPolicy',
    { method: 'GET', url: agentPath(projectId, '/policy') },
    { projectId }
  )
}

export async function updateAgentPolicy(
  projectId: string,
  payload: { allowed_scopes: string[] }
): Promise<AgentPolicy> {
  return apiRequest<AgentPolicy>(
    'agent',
    'updatePolicy',
    {
      method: 'PUT',
      url: agentPath(projectId, '/policy'),
      data: payload
    },
    { projectId }
  )
}

export async function getAgentAudit(projectId: string): Promise<AgentAuditEntry[]> {
  const data = await apiRequest<{ entries?: AgentAuditEntry[] }>(
    'agent',
    'getAudit',
    { method: 'GET', url: agentPath(projectId, '/audit') },
    { projectId }
  )
  return data.entries ?? []
}
