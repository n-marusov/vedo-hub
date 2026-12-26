// @m8 — Fork API: REST client for project fork operations
// Validates: REQ-NFR.SECURITY.organization-access-model
// Uses REST (not GraphQL) per ADR-DES.API.rest-graphql-mutation-boundary
import { createAuthenticatedClient } from '@/api/auth-client'

const api = createAuthenticatedClient({ baseURL: '' })

/** ID of the VEDO Demos group in the URL path. */
export const VEDO_DEMOS_GROUP_SLUG = 'vedo-demos'

export interface ForkResponse {
  project_id: string
  ontology_id: string
  upstream_project_id: string
}

export interface DemoProject {
  id: string
  name: string
  description: string
  classCount?: number
  propertyCount?: number
  domain?: string
}

function optionalNumber(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

function normalizeDemoProject(raw: unknown): DemoProject {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const description = record.description ?? record.desc
  return {
    id: String(record.id ?? record.project_id ?? ''),
    name: String(record.name ?? record.label ?? record.slug ?? ''),
    description: description == null ? '' : String(description),
    classCount: optionalNumber(record.classCount ?? record.class_count),
    propertyCount: optionalNumber(record.propertyCount ?? record.property_count),
    domain: record.domain == null || record.domain === '' ? undefined : String(record.domain)
  }
}

/**
 * Fork a project by source project ID.
 * POST /api/v1/projects/{id}/fork with Idempotency-Key header.
 */
export async function forkProject(sourceProjectId: string): Promise<ForkResponse> {
  const res = await api.post(
    `/api/v1/projects/${sourceProjectId}/fork`,
    {},
    {
      headers: { 'Idempotency-Key': crypto.randomUUID() }
    }
  )
  return res.data
}

/**
 * Fetch demo projects from the VEDO Demos group.
 * GET /api/v1/groups/{vedo-demos-slug}/projects
 */
export async function fetchDemoProjects(): Promise<DemoProject[]> {
  const res = await api.get(`/api/v1/groups/${VEDO_DEMOS_GROUP_SLUG}/projects`)
  const payload = res.data as
    | { projects?: unknown[]; data?: { projects?: unknown[] } | unknown[] }
    | unknown[]
    | undefined
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(payload?.projects)
      ? payload.projects
      : Array.isArray(payload?.data)
        ? payload.data
        : Array.isArray(payload?.data?.projects)
          ? payload.data.projects
          : []
  return list.map(normalizeDemoProject)
}
