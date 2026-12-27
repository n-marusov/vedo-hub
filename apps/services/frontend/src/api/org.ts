// REST API client for organization model (groups, projects, members).
//
// After GraphQL tightening: org reads migrated from GraphQL
// (groups, projects, members) to REST endpoints in routes.go.

import { createAuthenticatedClient } from '@/api/auth-client'
import { mapApiError } from '@/api/errors'
import { logUiEvent } from '@/utils/structured-logger'
import axios from 'axios'

const BASE = '/api/v1'

const api = createAuthenticatedClient({ baseURL: BASE })

// ── Error helper ──────────────────────────────────────────────────────────────────

function extractErrorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as Record<string, unknown> | undefined
    return (data?.error as Record<string, string> | undefined)?.message ?? err.message ?? fallback
  }
  if (err instanceof Error) {
    return err.message
  }
  return fallback
}

// ── Types ──────────────────────────────────────────────────────────────────────────

export interface GroupInfo {
  id: string
  slug: string
  name: string
  description: string | null
  parentGroupId: string | null
  childGroups?: GroupInfo[]
  childCount?: number
  visibility: string
  memberCount: number
  projectCount: number
  createdAt?: string | null
  role?: string | null
}

export interface ProjectInfo {
  id: string
  slug: string
  name: string
  description: string | null
  visibility: string
  ontologyId: string
  memberCount: number
  stars?: number
  forks?: number
  mergeRequests?: number
  upstreamProjectId?: string | null
  updatedAt: string | null
}

function normalizeGroup(raw: Record<string, unknown>): GroupInfo {
  const rawChildren = raw.childGroups ?? raw.children
  const childGroups = Array.isArray(rawChildren)
    ? rawChildren.map((child) => normalizeGroup((child ?? {}) as Record<string, unknown>))
    : undefined
  const rawParent = raw.parentGroupId ?? raw.parent_id
  return {
    id: String(raw.id ?? ''),
    slug: String(raw.slug ?? ''),
    name: String(raw.name ?? ''),
    description: (raw.description as string | null) ?? null,
    parentGroupId: rawParent ? String(rawParent) : null,
    childGroups,
    childCount: Number(raw.childCount ?? raw.child_count ?? childGroups?.length ?? 0),
    visibility: String(raw.visibility ?? 'Private').toLowerCase(),
    memberCount: Number(raw.memberCount ?? raw.member_count ?? 0),
    projectCount: Number(raw.projectCount ?? raw.project_count ?? 0),
    createdAt: (raw.createdAt ?? raw.created_at ?? null) as string | null,
    role: raw.role ? String(raw.role) : null
  }
}

export interface MemberInfo {
  userId: string
  username: string | null
  avatarUrl: string | null
  role: string
  addedAt: string | null
}

// ── Groups ─────────────────────────────────────────────────────────────────────────

export async function listGroups(q?: string): Promise<GroupInfo[]> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.groups.list.request',
      q,
      ts: new Date().toISOString()
    })
  )

  try {
    const params = q ? `?search=${encodeURIComponent(q)}` : ''
    const { data } = await api.get(`/groups${params}`)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'org.groups.list.success',
        count: data.data?.length ?? 0,
        ts: new Date().toISOString()
      })
    )
    // Map API snake_case fields to the camelCase GroupInfo interface.
    // The REST groups endpoint returns parent_id / childGroups not nested.
    return (data.data ?? []).map((g: Record<string, unknown>) => normalizeGroup(g))
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to list groups')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.groups.list.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

export async function createGroup(params: {
  name: string
  slug?: string
  description?: string
  visibility?: string
  parent_id?: string | null
}): Promise<GroupInfo> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.groups.create.request',
      name: params.name,
      visibility: params.visibility,
      parent_id: params.parent_id,
      ts: new Date().toISOString()
    })
  )

  try {
    const payload: Record<string, unknown> = {
      name: params.name,
      description: params.description,
      visibility: params.visibility,
      parent_id: params.parent_id
    }
    if (params.slug) {
      payload.slug = params.slug
    }

    const { data } = await api.post('/groups', payload)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'org.groups.create.success',
        id: data.data?.id ?? data.id,
        name: params.name,
        ts: new Date().toISOString()
      })
    )
    return data.data ?? data
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to create group')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.groups.create.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

export async function getGroup(id: string): Promise<GroupInfo> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.group.get.request',
      id,
      ts: new Date().toISOString()
    })
  )

  try {
    const { data } = await api.get(`/groups/${id}`)
    const raw = data.data ?? data
    return normalizeGroup((raw ?? {}) as Record<string, unknown>)
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to get group')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.group.get.failed',
        id,
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

// ── Projects ───────────────────────────────────────────────────────────────────────

export async function listProjects(params?: {
  q?: string
  sortBy?: string
  sortDir?: string
  page?: number
  perPage?: number
}): Promise<{ items: ProjectInfo[]; total: number }> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.projects.list.request',
      ...params,
      ts: new Date().toISOString()
    })
  )

  try {
    const searchParams = new URLSearchParams()
    if (params?.q) searchParams.set('search', params.q)
    if (params?.sortBy) searchParams.set('sort_by', params.sortBy)
    if (params?.sortDir) searchParams.set('sort_dir', params.sortDir)
    if (params?.page !== undefined) searchParams.set('page', String(params.page))
    if (params?.perPage !== undefined) searchParams.set('per_page', String(params.perPage))
    const qs = searchParams.toString()
    const { data } = await api.get(`/projects${qs ? `?${qs}` : ''}`)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'org.projects.list.success',
        total: data.total ?? data.data?.length ?? 0,
        ts: new Date().toISOString()
      })
    )
    // Map API snake_case fields to the camelCase ProjectInfo interface.
    const items = (data.data ?? []).map((p: Record<string, unknown>) => ({
      id: String(p.id ?? ''),
      slug: String(p.slug ?? ''),
      name: String(p.name ?? ''),
      description: (p.description as string | null) ?? null,
      visibility: String(p.visibility ?? 'Private').toLowerCase(),
      ontologyId: String(p.ontology_id ?? ''),
      memberCount: Number(p.member_count ?? 0),
      stars: Number(p.stars ?? p.star_count ?? 0),
      forks: Number(p.forks ?? p.fork_count ?? 0),
      mergeRequests: Number(p.mergeRequests ?? p.merge_requests ?? 0),
      upstreamProjectId: (p.upstreamProjectId ?? p.upstream_project_id ?? null) as string | null,
      updatedAt: (p.updated_at as string | null) ?? null
    }))
    return { items, total: data.total ?? 0 }
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to list projects')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.projects.list.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

export async function createProject(params: {
  name: string
  description?: string
  groupId?: string | null
  visibility?: string
  slug?: string
}): Promise<ProjectInfo> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.projects.create.request',
      name: params.name,
      groupId: params.groupId,
      visibility: params.visibility,
      slug: params.slug,
      ts: new Date().toISOString()
    })
  )

  try {
    const payload: Record<string, unknown> = {
      name: params.name,
      description: params.description,
      group_id: params.groupId ?? undefined,
      visibility: params.visibility ?? 'Private'
    }
    if (params.slug) {
      payload.slug = params.slug
    }

    // Add Idempotency-Key for safe retry (REQ-FUN.API.write-idempotency).
    const idempotencyKey = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`

    const { data } = await api.post('/projects', payload, {
      headers: { 'Idempotency-Key': idempotencyKey }
    })
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'org.projects.create.success',
        id: data.data?.id ?? data.id,
        name: params.name,
        ts: new Date().toISOString()
      })
    )
    return data.data ?? data
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to create project')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.projects.create.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

export async function getProject(id: string): Promise<ProjectInfo> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.project.get.request',
      id,
      ts: new Date().toISOString()
    })
  )

  try {
    const { data } = await api.get(`/projects/${id}`)
    const source =
      data?.data?.project && typeof data.data.project === 'object'
        ? (data.data.project as Record<string, unknown>)
        : data?.data && typeof data.data === 'object'
          ? (data.data as Record<string, unknown>)
          : ((data ?? {}) as Record<string, unknown>)
    return {
      id: String(source.id ?? id),
      slug: String(source.slug ?? ''),
      name: String(source.name ?? ''),
      description: (source.description as string | null) ?? null,
      visibility: String(source.visibility ?? 'Private').toLowerCase(),
      ontologyId: String(source.ontologyId ?? source.ontology_id ?? ''),
      memberCount: Number(source.memberCount ?? source.member_count ?? 0),
      stars: Number(source.stars ?? source.star_count ?? 0),
      forks: Number(source.forks ?? source.fork_count ?? 0),
      mergeRequests: Number(source.mergeRequests ?? source.merge_requests ?? 0),
      upstreamProjectId: (source.upstreamProjectId ?? source.upstream_project_id ?? null) as
        | string
        | null,
      updatedAt: (source.updatedAt ?? source.updated_at ?? null) as string | null
    }
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to get project')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.project.get.failed',
        id,
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

// ── Members ────────────────────────────────────────────────────────────────────────

function normalizeMember(m: Record<string, unknown>): MemberInfo {
  return {
    userId: String(m.userId ?? m.user_id ?? ''),
    username: (m.username as string | null) ?? null,
    avatarUrl: (m.avatarUrl ?? m.avatar_url ?? null) as string | null,
    role: String(m.role ?? 'Viewer'),
    addedAt: (m.addedAt ?? m.added_at ?? null) as string | null
  }
}

export async function updateMemberRole(
  projectId: string,
  userId: string,
  role: string
): Promise<MemberInfo> {
  logUiEvent('org.members.update.request', { projectId, role }, 'debug')
  try {
    const { data } = await api.put(
      `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { role }
    )
    const source = data?.data && typeof data.data === 'object' ? data.data : {}
    return normalizeMember(source as Record<string, unknown>)
  } catch (err: unknown) {
    logUiEvent(
      'org.members.update.failed',
      { projectId, errorCode: err instanceof Error ? err.name : 'unknown' },
      'warn'
    )
    throw mapApiError(err)
  }
}

export async function addMember(
  projectId: string,
  userId: string,
  role: string
): Promise<MemberInfo> {
  logUiEvent('org.members.add.request', { projectId, userId, role }, 'debug')
  try {
    const { data } = await api.post(`/projects/${encodeURIComponent(projectId)}/members`, {
      user_id: userId,
      role
    })
    const source = data?.data && typeof data.data === 'object' ? data.data : {}
    const member = normalizeMember(source as Record<string, unknown>)
    logUiEvent('org.members.add.success', { projectId, userId, role }, 'info')
    return member
  } catch (err: unknown) {
    logUiEvent(
      'org.members.add.failed',
      { projectId, userId, role, errorCode: mapApiError(err).code },
      'warn'
    )
    throw mapApiError(err)
  }
}

export async function removeMember(projectId: string, userId: string): Promise<void> {
  logUiEvent('org.members.remove.request', { projectId }, 'debug')
  try {
    await api.delete(
      `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`
    )
  } catch (err: unknown) {
    logUiEvent(
      'org.members.remove.failed',
      { projectId, errorCode: err instanceof Error ? err.name : 'unknown' },
      'warn'
    )
    throw mapApiError(err)
  }
}

function normalizeProjectSummary(raw: Record<string, unknown>): ProjectInfo {
  return {
    id: String(raw.id ?? ''),
    slug: String(raw.slug ?? ''),
    name: String(raw.name ?? raw.label ?? ''),
    description: (raw.description as string | null) ?? null,
    visibility: String(raw.visibility ?? 'Private').toLowerCase(),
    ontologyId: String(raw.ontologyId ?? raw.ontology_id ?? ''),
    memberCount: Number(raw.memberCount ?? raw.member_count ?? 0),
    stars: Number(raw.stars ?? raw.star_count ?? 0),
    forks: Number(raw.forks ?? raw.fork_count ?? 0),
    mergeRequests: Number(raw.mergeRequests ?? raw.merge_requests ?? 0),
    upstreamProjectId: (raw.upstreamProjectId ?? raw.upstream_project_id ?? null) as string | null,
    updatedAt: (raw.updated_at as string | null) ?? null
  }
}

export async function listGroupProjects(groupId: string): Promise<ProjectInfo[]> {
  logUiEvent('org.group.projects.request', { groupId }, 'debug')
  try {
    const { data } = await api.get(`/groups/${encodeURIComponent(groupId)}/projects`)
    const list = Array.isArray(data?.projects)
      ? data.projects
      : Array.isArray(data?.data?.projects)
        ? data.data.projects
        : Array.isArray(data?.data)
          ? data.data
          : []
    const projects = list.map((project: Record<string, unknown>) =>
      normalizeProjectSummary(project ?? {})
    )
    logUiEvent('org.group.projects.success', { groupId, count: projects.length }, 'info')
    return projects
  } catch (err: unknown) {
    logUiEvent('org.group.projects.failed', { groupId, errorCode: mapApiError(err).code }, 'warn')
    throw mapApiError(err)
  }
}

export async function listGroupMembers(groupId: string): Promise<MemberInfo[]> {
  logUiEvent('org.group.members.request', { groupId }, 'debug')
  try {
    const { data } = await api.get(`/groups/${encodeURIComponent(groupId)}/members`)
    const list = Array.isArray(data?.data)
      ? data.data
      : Array.isArray(data?.members)
        ? data.members
        : []
    const members = list.map((member: Record<string, unknown>) => normalizeMember(member ?? {}))
    logUiEvent('org.group.members.success', { groupId, count: members.length }, 'info')
    return members
  } catch (err: unknown) {
    logUiEvent('org.group.members.failed', { groupId, errorCode: mapApiError(err).code }, 'warn')
    throw mapApiError(err)
  }
}

export async function listMembers(projectId: string): Promise<MemberInfo[]> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'org.members.list.request',
      projectId,
      ts: new Date().toISOString()
    })
  )

  try {
    const { data } = await api.get(`/projects/${projectId}/members`)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'org.members.list.success',
        projectId,
        count: data.data?.length ?? 0,
        ts: new Date().toISOString()
      })
    )
    // Map API snake_case fields to the camelCase MemberInfo interface.
    // The members endpoint returns user_id; username/avatarUrl are absent.
    return (data.data ?? []).map((m: Record<string, unknown>) => normalizeMember(m ?? {}))
  } catch (err: unknown) {
    const msg = extractErrorMessage(err, 'Failed to list members')
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'org.members.list.failed',
        projectId,
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}
