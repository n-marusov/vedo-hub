// REST API client for metrics service (ontology KPIs and trends).
//
// After GraphQL tightening: metrics migrated from GraphQL
// (ONTOLOGY_METRICS_QUERY) to REST via API Gateway proxy.

import { createAuthenticatedClient } from '@/api/auth-client'
import { mapApiError } from '@/api/errors'

const BASE = '/api/v1'

const api = createAuthenticatedClient({ baseURL: BASE })

// ── Types ──────────────────────────────────────────────────────────────────────────

export interface MetricsCounters {
  classCount: number
  propertyCount: number
  individualCount: number
  axiomCount: number
  commentCount: number
  mergeRequestCount: number
}

export interface MetricsTrendPoint {
  date: string
  classCount: number
  propertyCount: number
  individualCount: number
}

export interface OntologyMetrics {
  ontologyId?: string
  name?: string
  counters: MetricsCounters
  trends: MetricsTrendPoint[]
}

function normalizeMetrics(raw: Record<string, unknown>): OntologyMetrics {
  const countersRaw =
    raw.counters && typeof raw.counters === 'object'
      ? (raw.counters as Record<string, unknown>)
      : raw
  const trends = Array.isArray(raw.trends) ? (raw.trends as MetricsTrendPoint[]) : []
  const rawId = raw.ontologyId ?? raw.ontology_id ?? raw.id
  const rawName = raw.name ?? raw.ontologyName ?? raw.ontology_name
  return {
    ontologyId: typeof rawId === 'string' && rawId.length > 0 ? rawId : undefined,
    name: typeof rawName === 'string' && rawName.length > 0 ? rawName : undefined,
    counters: {
      classCount: Number(countersRaw.classCount ?? countersRaw.class_count ?? 0),
      propertyCount: Number(countersRaw.propertyCount ?? countersRaw.property_count ?? 0),
      individualCount: Number(countersRaw.individualCount ?? countersRaw.individual_count ?? 0),
      axiomCount: Number(countersRaw.axiomCount ?? countersRaw.axiom_count ?? 0),
      commentCount: Number(countersRaw.commentCount ?? countersRaw.comment_count ?? 0),
      mergeRequestCount: Number(
        countersRaw.mergeRequestCount ?? countersRaw.merge_request_count ?? 0
      )
    },
    trends
  }
}

// ── Get Ontology Metrics ───────────────────────────────────────────────────────────

export async function getOntologyMetrics(ontologyId: string): Promise<OntologyMetrics> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'metrics.ontology.get.request',
      ontologyId,
      ts: new Date().toISOString()
    })
  )

  try {
    const { data } = await api.get(`/metrics/ontologies/${ontologyId}`)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'metrics.ontology.get.success',
        ontologyId,
        ts: new Date().toISOString()
      })
    )
    return normalizeMetrics(data as Record<string, unknown>)
  } catch (err: unknown) {
    const e = err as {
      response?: { data?: { error?: { message?: string } } }
      message?: string
    }
    const msg = e.response?.data?.error?.message ?? e.message ?? 'Failed to get ontology metrics'
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'metrics.ontology.get.failed',
        ontologyId,
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}

// ── List All Metrics ───────────────────────────────────────────────────────────────

export async function listAllMetrics(): Promise<OntologyMetrics[]> {
  console.info(
    JSON.stringify({
      level: 'info',
      msg: 'metrics.list.request',
      ts: new Date().toISOString()
    })
  )

  try {
    const { data } = await api.get('/metrics/ontologies')
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'metrics.list.success',
        count: data?.length ?? 0,
        ts: new Date().toISOString()
      })
    )
    return Array.isArray(data)
      ? data.map((entry) => normalizeMetrics(entry as Record<string, unknown>))
      : []
  } catch (err: unknown) {
    const e = err as {
      response?: { data?: { error?: { message?: string } } }
      message?: string
    }
    const msg = e.response?.data?.error?.message ?? e.message ?? 'Failed to list metrics'
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'metrics.list.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
    throw mapApiError(err)
  }
}
