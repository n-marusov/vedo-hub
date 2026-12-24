// REST API client for dashboard aggregate data (GET /api/v1/dashboard).
// The gateway returns partial data with metadata.errors when a sub-source is
// unavailable; callers render per-widget markers and a partial warning.

import { apiRequest } from '@/api/http'

export interface DashboardWidget {
  title: string
  count: number
  icon: string
  subtitle: string
  time: string
  error?: string
}

export interface DemoProject {
  name: string
  desc: string
  classes: string
  properties: string
  domain: string
}

export interface RecentOntology {
  id: string
  name: string
  description: string | null
  visibility: string
  updatedAt: string
}

export interface ActivityItem {
  id: string
  text: string
  author: string
  timestamp: string
  type: string
}

export interface AttentionItem {
  id: string
  text: string
  severity: string
  count: number
}

export interface DashboardData {
  widgets: DashboardWidget[]
  demoProjects: DemoProject[]
  recentOntologies: RecentOntology[]
  activityFeed: ActivityItem[]
  attentionItems: AttentionItem[]
  partial: boolean
  errors: Record<string, string>
}

interface RawRecord {
  [key: string]: unknown
}

export async function getDashboard(): Promise<DashboardData> {
  const data = await apiRequest<RawRecord>('dashboard', 'get', {
    method: 'GET',
    url: '/dashboard'
  })
  const record = data.data && typeof data.data === 'object' ? (data.data as RawRecord) : data
  const metadata =
    data.metadata && typeof data.metadata === 'object' ? (data.metadata as RawRecord) : {}
  const errors =
    metadata.errors && typeof metadata.errors === 'object'
      ? (metadata.errors as Record<string, string>)
      : {}
  return {
    widgets: Array.isArray(record.widgets) ? (record.widgets as DashboardWidget[]) : [],
    demoProjects: Array.isArray(record.demoProjects) ? (record.demoProjects as DemoProject[]) : [],
    recentOntologies: Array.isArray(record.recentOntologies)
      ? (record.recentOntologies as RecentOntology[])
      : [],
    activityFeed: Array.isArray(record.activityFeed) ? (record.activityFeed as ActivityItem[]) : [],
    attentionItems: Array.isArray(record.attentionItems)
      ? (record.attentionItems as AttentionItem[])
      : [],
    partial: metadata.partial === true || Object.keys(errors).length > 0,
    errors
  }
}
