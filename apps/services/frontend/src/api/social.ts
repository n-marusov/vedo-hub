// REST API client for the Social Hub: stars, issues, public profiles,
// sponsorships, and commissions (US-social.*).

import { api } from '@/api/http'

export interface StarState {
  starred: boolean
  count: number
}

export interface IssueSummary {
  id: string
  project_id: string
  author_id: string
  title: string
  body: string
  template_id?: string
  status: string
  created_at: string
  updated_at: string
}

export interface IssueTemplate {
  id: string
  name: string
  description: string
  body: string
}

export interface PublicProfile {
  handle: string
  display_name: string
  bio: string
  avatar_url: string
  rating: string
  fork_count: number
  contribution_count: number
}

export interface PublishedOntology {
  /** Project identifier; link target for `/project/:id/*` views. */
  id: string
  project_id: string
  ontology_id: string
  name: string
  description: string
  visibility: string
  release_count: number
}

export interface SponsorshipTier {
  id: string
  label: string
  amount: string
}

export interface Commission {
  id: string
  owner_id: string
  project_id: string
  title: string
  amount: string
  status: string
  date: string
}

async function getJson<T>(url: string, params?: Record<string, string>): Promise<T> {
  const response = await api.get<T>(url, { params })
  return response.data
}

export async function getStarState(projectId: string): Promise<StarState> {
  const data = await getJson<{ starred?: boolean; count?: number }>(
    `/projects/${encodeURIComponent(projectId)}/star`
  )
  return { starred: Boolean(data.starred), count: Number(data.count ?? 0) }
}

export async function starProject(projectId: string): Promise<StarState> {
  const response = await api.post<{ starred?: boolean; count?: number }>(
    `/projects/${encodeURIComponent(projectId)}/star`
  )
  const data = response.data ?? {}
  return { starred: Boolean(data.starred), count: Number(data.count ?? 0) }
}

export async function unstarProject(projectId: string): Promise<StarState> {
  const response = await api.delete<{ starred?: boolean; count?: number }>(
    `/projects/${encodeURIComponent(projectId)}/star`
  )
  const data = response.data ?? {}
  return { starred: Boolean(data.starred), count: Number(data.count ?? 0) }
}

export async function listIssues(projectId: string, status?: string): Promise<IssueSummary[]> {
  const data = await getJson<{ issues?: IssueSummary[] }>(
    `/projects/${encodeURIComponent(projectId)}/issues`,
    status ? { status } : undefined
  )
  return data.issues ?? []
}

export async function createIssue(
  projectId: string,
  payload: { title: string; body: string; template_id: string }
): Promise<IssueSummary> {
  const response = await api.post(`/projects/${encodeURIComponent(projectId)}/issues`, payload)
  return response.data
}

export async function listIssueTemplates(projectId: string): Promise<IssueTemplate[]> {
  return getJson<IssueTemplate[]>(`/projects/${encodeURIComponent(projectId)}/issue_templates`)
}

export async function getPublicProfile(handle: string): Promise<PublicProfile> {
  return getJson<PublicProfile>(`/public/profiles/${encodeURIComponent(handle)}`)
}

export async function listPublicOntologies(handle: string): Promise<PublishedOntology[]> {
  return getJson<PublishedOntology[]>(`/public/profiles/${encodeURIComponent(handle)}/ontologies`)
}

export async function listSponsorshipTiers(handle: string): Promise<SponsorshipTier[]> {
  return getJson<SponsorshipTier[]>(`/authors/${encodeURIComponent(handle)}/sponsorship_tiers`)
}

export async function createSponsorship(
  handle: string,
  tierId: string
): Promise<{ id: string; status: string }> {
  const response = await api.post(`/authors/${encodeURIComponent(handle)}/sponsorships`, {
    tier_id: tierId
  })
  return response.data
}

export async function listCommissions(): Promise<Commission[]> {
  return getJson<Commission[]>('/commissions')
}

export async function requestCommissionPayout(
  commissionId: string
): Promise<{ id: string; status: string }> {
  const response = await api.post(`/commissions/${encodeURIComponent(commissionId)}/payout`)
  return response.data
}
