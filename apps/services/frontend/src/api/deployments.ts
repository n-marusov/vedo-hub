// REST API client for deployment listings (publisher deploy-on-push records).
// Replaces the previous mock implementation with real GET /api/v1/deployments.

import { apiRequest } from '@/api/http'

export interface DeploymentInfo {
  id: string
  url: string
  status: string
  version: string
  commitId?: string
  ontologyId: string
  ontologyName: string
  deployedAt: string
  deployedBy: string
  failureReason?: string | null
  previousVersion?: string | null
  previousAvailable?: boolean
}

interface RawDeployment {
  id?: string
  url?: string
  status?: string
  version?: string
  commit_id?: string
  commitId?: string
  ontology_id?: string
  ontologyId?: string
  ontology_name?: string
  ontologyName?: string
  project_id?: string
  projectId?: string
  deployed_at?: string
  deployedAt?: string
  deployed_by?: string
  deployedBy?: string
  failure_reason?: string | null
  previous_version?: string | null
  previous_available?: boolean
}

function normalizeDeployment(raw: RawDeployment): DeploymentInfo {
  const ontologyId = raw.ontology_id ?? raw.ontologyId ?? raw.project_id ?? raw.projectId ?? ''
  return {
    id: raw.id ?? '',
    url: raw.url ?? '',
    status: raw.status ?? 'active',
    version: raw.version ?? '',
    commitId: raw.commit_id ?? raw.commitId,
    ontologyId,
    ontologyName: raw.ontology_name ?? raw.ontologyName ?? ontologyId,
    deployedAt: raw.deployed_at ?? raw.deployedAt ?? '',
    deployedBy: raw.deployed_by ?? raw.deployedBy ?? '',
    failureReason: raw.failure_reason ?? null,
    previousVersion: raw.previous_version ?? null,
    previousAvailable: Boolean(raw.previous_available)
  }
}

export async function getDeploymentCount(): Promise<number> {
  const data = await apiRequest<unknown>(
    'deployments',
    'count',
    { method: 'GET', url: '/deployments' },
    {}
  )
  const record = (data ?? {}) as { total?: unknown; deployments?: unknown }
  if (typeof record.total === 'number') return record.total
  if (Array.isArray(record.deployments)) return record.deployments.length
  return 0
}

export async function deleteDeployment(deploymentId: string): Promise<void> {
  await apiRequest<void>(
    'deployments',
    'delete',
    {
      method: 'DELETE',
      url: `/deployments/${encodeURIComponent(deploymentId)}`
    },
    { deploymentId }
  )
}

export async function listDeployments(includeStopped?: boolean): Promise<DeploymentInfo[]> {
  const data = await apiRequest<unknown>(
    'deployments',
    'list',
    {
      method: 'GET',
      url: '/deployments',
      params: { include_stopped: includeStopped ? 'true' : undefined }
    },
    { includeStopped }
  )
  const record = (data ?? {}) as {
    deployments?: RawDeployment[]
    data?: RawDeployment[]
  }
  const list = Array.isArray(data)
    ? (data as RawDeployment[])
    : Array.isArray(record.deployments)
      ? record.deployments
      : Array.isArray(record.data)
        ? record.data
        : []
  return list.map(normalizeDeployment)
}
