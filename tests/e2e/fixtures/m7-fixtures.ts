// @ctx: Shared M7 real-stack API fixtures — auth, groups, projects, members,
// ontology entity CRUD, isolated demo ontologies for SPARQL isolation, and
// deterministic error-path interception. No product code lives here.
//
// Validates: REQ-FR-process.workflow.e2e-testing
// Validates: TC-platform.mvp.demo-chain
import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test'
import { OWNER_JWT } from '../specs/jwt-tokens'

export const M7_API = '/api/v1'
export const M7_AUTH = { Authorization: `Bearer ${OWNER_JWT}` }

export type M7Method = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface M7ApiResponse {
  method: M7Method
  url: string
  status: number
  body: unknown
  raw: string
}

export interface M7CallOptions {
  data?: unknown
  headers?: Record<string, string>
  multipart?: Record<string, unknown>
  auth?: boolean
}

export interface M7CleanupState {
  projectIds: string[]
  groupIds: string[]
}

let sequence = 0

export function m7Stamp(): string {
  sequence += 1
  return `${Date.now()}-${sequence}`
}

export function m7Log(step: string, fields: Record<string, unknown> = {}): void {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'm7.fixture',
      step,
      ...fields,
      ts: new Date().toISOString()
    })
  )
}

export function m7AsRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export function m7AsArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function responseRecord(body: unknown): Record<string, unknown> {
  const root = m7AsRecord(body) ?? {}
  return m7AsRecord(root.data) ?? root
}

/** Dispatch a real HTTP request with bearer auth and auto Idempotency-Key. */
export async function m7ApiCall(
  request: APIRequestContext,
  method: M7Method,
  path: string,
  options: M7CallOptions = {}
): Promise<M7ApiResponse> {
  const headers: Record<string, string> = {
    ...(options.auth === false ? {} : M7_AUTH),
    ...(options.headers ?? {})
  }
  if (method !== 'GET' && !options.multipart && !headers['Idempotency-Key']) {
    headers['Idempotency-Key'] = `m7-${m7Stamp()}-${Math.random().toString(36).slice(2, 10)}`
  }
  const response = await request.fetch(path, {
    method,
    headers,
    data: options.data,
    multipart: options.multipart as never
  })
  const raw = await response.text()
  let body: unknown = null
  try {
    body = raw ? JSON.parse(raw) : null
  } catch {
    body = raw
  }
  return { method, url: path, status: response.status(), body, raw }
}

/** Assert HTTP status; logs method/URL/status/body on failure. */
export function m7ExpectOk(
  res: M7ApiResponse,
  label: string,
  expected: number[] = [200, 201]
): void {
  test.info().annotations.push({ type: 'step', description: `${label}: status=${res.status}` })
  expect(
    expected,
    `${label} ${res.method} ${res.url} -> unexpected status ${res.status}; body=${res.raw.slice(0, 500)}`
  ).toContain(res.status)
}

export function m7CleanupState(): M7CleanupState {
  return { projectIds: [], groupIds: [] }
}

/** Delete tracked projects and groups in reverse creation order (best effort). */
export async function m7Cleanup(request: APIRequestContext, state: M7CleanupState): Promise<void> {
  for (const id of [...state.projectIds].reverse()) {
    const res = await m7ApiCall(request, 'DELETE', `${M7_API}/projects/${id}`, { data: {} })
    m7Log('cleanup.project', { id, status: res.status })
  }
  for (const id of [...state.groupIds].reverse()) {
    const res = await m7ApiCall(request, 'DELETE', `${M7_API}/groups/${id}`, { data: {} })
    m7Log('cleanup.group', { id, status: res.status })
  }
  state.projectIds.length = 0
  state.groupIds.length = 0
}

export interface M7Group {
  id: string
  name: string
}

export async function m7CreateGroup(
  request: APIRequestContext,
  state?: M7CleanupState,
  namePrefix = 'M7 Group'
): Promise<M7Group> {
  const name = `${namePrefix} ${m7Stamp()}`
  const res = await m7ApiCall(request, 'POST', `${M7_API}/groups`, {
    data: { name, description: 'M7 fixture group', visibility: 'Private' }
  })
  m7ExpectOk(res, 'POST /groups')
  const record = m7AsRecord(res.body)
  const group = m7AsRecord(record?.data) ?? record ?? {}
  const id = String(group.id ?? '')
  expect(id, `group id missing: ${res.raw.slice(0, 300)}`).not.toBe('')
  state?.groupIds.push(id)
  m7Log('group.created', { id, name })
  return { id, name }
}

export interface M7Project {
  id: string
  ontologyId: string
  name: string
}

export async function m7CreateProject(
  request: APIRequestContext,
  options: {
    groupId?: string
    state?: M7CleanupState
    namePrefix?: string
    description?: string
    visibility?: string
  } = {}
): Promise<M7Project> {
  const name = `${options.namePrefix ?? 'M7 Project'} ${m7Stamp()}`
  const res = await m7ApiCall(request, 'POST', `${M7_API}/projects`, {
    data: {
      name,
      group_id: options.groupId,
      visibility: options.visibility ?? 'Private',
      description: options.description ?? 'M7 fixture project'
    }
  })
  m7ExpectOk(res, 'POST /projects')
  const project = responseRecord(res.body)
  const id = String(project.id ?? '')
  const ontologyId = String(project.ontology_id ?? '')
  expect(id, `project id missing: ${res.raw.slice(0, 300)}`).not.toBe('')
  expect(ontologyId, `ontology id missing: ${res.raw.slice(0, 300)}`).not.toBe('')
  options.state?.projectIds.push(id)
  m7Log('project.created', { id, ontologyId, name, groupId: options.groupId })
  return { id, ontologyId, name }
}

export interface M7Member {
  userId: string
  username: string | null
  role: string
}

export async function m7AddMember(
  request: APIRequestContext,
  projectId: string,
  userId: string,
  role = 'Developer'
): Promise<void> {
  const res = await m7ApiCall(request, 'POST', `${M7_API}/projects/${projectId}/members`, {
    data: { user_id: userId, role }
  })
  m7ExpectOk(res, 'POST /projects/:id/members', [200, 201, 409])
  m7Log('member.added', { projectId, userId, role, status: res.status })
}

export async function m7ListMembers(
  request: APIRequestContext,
  projectId: string
): Promise<M7Member[]> {
  const res = await m7ApiCall(request, 'GET', `${M7_API}/projects/${projectId}/members`)
  m7ExpectOk(res, 'GET /projects/:id/members', [200])
  const record = m7AsRecord(res.body)
  const items = m7AsArray(record?.data ?? record?.members ?? res.body)
  return items.map((raw) => {
    const m = m7AsRecord(raw) ?? {}
    return {
      userId: String(m.user_id ?? m.userId ?? ''),
      username: (m.username as string | null) ?? null,
      role: String(m.role ?? '')
    }
  })
}

export interface M7CreateClassInput {
  id: string
  label: string
  comment?: string
  parents?: string[]
  ref?: string
}

export interface M7CreatePropertyInput {
  id: string
  label: string
  comment?: string
  propertyType: 'object' | 'datatype' | 'annotation'
  domains?: string[]
  ranges?: string[]
  xsdType?: string
  ref?: string
}

export interface M7CreateIndividualInput {
  id?: string
  label: string
  comment?: string
  classId: string
  literalValues?: Array<{ propertyId: string; value: string; xsdType?: string }>
  referenceValues?: Array<{ propertyId: string; targetId: string }>
  ref?: string
}

function withRef(path: string, ref?: string): string {
  return ref ? `${path}${path.includes('?') ? '&' : '?'}ref=${encodeURIComponent(ref)}` : path
}

export async function m7CreateClass(
  request: APIRequestContext,
  ontologyId: string,
  input: M7CreateClassInput
): Promise<M7ApiResponse> {
  const res = await m7ApiCall(
    request,
    'POST',
    withRef(`${M7_API}/ontologies/${ontologyId}/classes`, input.ref),
    {
      data: {
        id: input.id,
        label: input.label,
        comment: input.comment,
        parents: input.parents ?? []
      }
    }
  )
  m7ExpectOk(res, 'POST /ontologies/:id/classes')
  m7Log('class.created', { ontologyId, id: input.id, status: res.status })
  return res
}

export async function m7CreateProperty(
  request: APIRequestContext,
  ontologyId: string,
  input: M7CreatePropertyInput
): Promise<M7ApiResponse> {
  const res = await m7ApiCall(
    request,
    'POST',
    withRef(`${M7_API}/ontologies/${ontologyId}/properties`, input.ref),
    {
      data: {
        id: input.id,
        label: input.label,
        comment: input.comment,
        property_type: input.propertyType,
        domains: input.domains ?? [],
        ranges: input.ranges ?? [],
        xsd_type: input.xsdType
      }
    }
  )
  m7ExpectOk(res, 'POST /ontologies/:id/properties')
  m7Log('property.created', { ontologyId, id: input.id, status: res.status })
  return res
}

export async function m7CreateIndividual(
  request: APIRequestContext,
  ontologyId: string,
  input: M7CreateIndividualInput
): Promise<M7ApiResponse> {
  const res = await m7ApiCall(
    request,
    'POST',
    withRef(`${M7_API}/ontologies/${ontologyId}/individuals`, input.ref),
    {
      data: {
        id: input.id,
        label: input.label,
        comment: input.comment,
        class_id: input.classId,
        literal_values: (input.literalValues ?? []).map((v) => ({
          property_id: v.propertyId,
          value: v.value,
          xsd_type: v.xsdType
        })),
        reference_values: (input.referenceValues ?? []).map((v) => ({
          property_id: v.propertyId,
          target_id: v.targetId
        }))
      }
    }
  )
  m7ExpectOk(res, 'POST /ontologies/:id/individuals')
  m7Log('individual.created', { ontologyId, label: input.label, status: res.status })
  return res
}

export async function m7ListClasses(
  request: APIRequestContext,
  ontologyId: string
): Promise<Array<Record<string, unknown>>> {
  const res = await m7ApiCall(
    request,
    'GET',
    `${M7_API}/ontologies/${ontologyId}/classes?per_page=100`
  )
  m7ExpectOk(res, 'GET /ontologies/:id/classes', [200])
  return m7AsArray(m7AsRecord(res.body)?.items).map((item) => m7AsRecord(item) ?? {})
}

export async function m7ListIndividuals(
  request: APIRequestContext,
  projectId: string
): Promise<Array<Record<string, unknown>>> {
  const res = await m7ApiCall(
    request,
    'GET',
    `${M7_API}/projects/${projectId}/abox/individuals?per_page=100`
  )
  m7ExpectOk(res, 'GET /projects/:id/abox/individuals', [200])
  return m7AsArray(m7AsRecord(res.body)?.items).map((item) => m7AsRecord(item) ?? {})
}

export interface M7DemoProject {
  id: string
  ontologyId: string
  name: string
  visibility: string
}

/** Resolve a seeded `VEDO Demos` project by name (run `make seed-test` first). */
export async function m7FindDemoProject(
  request: APIRequestContext,
  name: string
): Promise<M7DemoProject> {
  const res = await m7ApiCall(request, 'GET', `${M7_API}/projects`)
  m7ExpectOk(res, 'GET /projects', [200])
  const record = m7AsRecord(res.body)
  const projects = m7AsArray(record?.data ?? record?.projects ?? res.body).map(
    (p) => m7AsRecord(p) ?? {}
  )
  const match = projects.find(
    (p) => p.name === name && String(p.visibility ?? '').toLowerCase() === 'public'
  )
  expect(match, `seeded demo project "${name}" missing — run make seed-test`).toBeTruthy()
  return {
    id: String(match?.id ?? ''),
    ontologyId: String(match?.ontology_id ?? match?.ontologyId ?? ''),
    name: String(match?.name ?? name),
    visibility: String(match?.visibility ?? 'Public')
  }
}

export interface M7IsolatedOntologies {
  projectA: M7DemoProject
  projectB: M7DemoProject
  classIdsA: string[]
  classIdsB: string[]
}

/**
 * Resolve two seeded demo ontologies with disjoint entity sets for SPARQL
 * isolation tests (Organization vs Product; both materialized in Neo4j by the
 * test seed). Deterministic, no cleanup needed.
 */
export async function m7SeedIsolatedOntologies(
  request: APIRequestContext
): Promise<M7IsolatedOntologies> {
  const projectA = await m7FindDemoProject(request, 'Organization')
  const projectB = await m7FindDemoProject(request, 'Product')
  const classesA = await m7ListClasses(request, projectA.ontologyId)
  const classesB = await m7ListClasses(request, projectB.ontologyId)
  const classIdsA = classesA.map((c) => String(c.id ?? '')).filter(Boolean)
  const classIdsB = classesB.map((c) => String(c.id ?? '')).filter(Boolean)
  expect(classIdsA.length, 'Organization demo classes missing').toBeGreaterThan(0)
  expect(classIdsB.length, 'Product demo classes missing').toBeGreaterThan(0)
  expect(
    classIdsA.some((id) => classIdsB.includes(id)),
    'isolated demo ontologies must not share class ids'
  ).toBe(false)
  m7Log('isolated.ontologies', {
    projectA: projectA.id,
    projectB: projectB.id,
    classCountA: classIdsA.length,
    classCountB: classIdsB.length
  })
  return { projectA, projectB, classIdsA, classIdsB }
}

export interface M7ErrorRouteOptions {
  method?: string
  status?: number
  code?: string
  message?: string
  body?: unknown
  times?: number
}

/**
 * Deterministically intercept one URL pattern with an error response for
 * error-path UI tests. Returns a counter object with the number of calls.
 */
export async function installM7ErrorRoutes(
  page: Page,
  urlPattern: string | RegExp,
  options: M7ErrorRouteOptions = {}
): Promise<{ calls: number }> {
  const state = { calls: 0 }
  const maxCalls = options.times ?? Number.POSITIVE_INFINITY
  await page.route(urlPattern, async (route: Route) => {
    if (options.method && route.request().method() !== options.method.toUpperCase()) {
      await route.continue()
      return
    }
    if (state.calls >= maxCalls) {
      await route.continue()
      return
    }
    state.calls += 1
    const status = options.status ?? 500
    const body =
      options.body ??
      {
        error: {
          code: options.code ?? 'M7-FIXTURE-ERROR',
          message: options.message ?? 'Deterministic M7 fixture error'
        }
      }
    m7Log('error.route', { pattern: String(urlPattern), method: route.request().method(), status })
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body)
    })
  })
  return state
}
