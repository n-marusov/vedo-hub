// REST API client for ontology entity CRUD operations and project overview.
//
// Entity writes are REST-only per ADR-DES.API.rest-graphql-mutation-boundary:
// they carry Idempotency-Key, pass through API Gateway auth/audit, and use
// the branch-local ?ref= contract.

import { apiRequest, asNumber, asRecord, asString, newIdempotencyKey, withQuery } from '@/api/http'

export { getEntityBlame, getEntityHistory } from '@/api/versioning'

export interface CreateClassRequest {
  ontologyId: string
  id: string
  label: string
  parents?: string[]
  comment?: string
  annotations?: Array<{ propertyIri: string; value: string }>
  ref?: string
}

export interface ClassResult {
  id: string
  label: string
  comment: string | null
  parents: string[]
  children: string[]
}

export async function createClass(req: CreateClassRequest): Promise<ClassResult> {
  const data = await apiRequest<ClassResult>(
    'ontology',
    'createClass',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/classes`, { ref: req.ref }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        id: req.id,
        label: req.label,
        comment: req.comment,
        parents: req.parents ?? [],
        annotations: req.annotations
      }
    },
    { ontologyId: req.ontologyId, ref: req.ref }
  )
  return data
}

export interface CreatePropertyRequest {
  ontologyId: string
  label: string
  propertyType: string
  domain?: string
  range?: string
  description?: string
  ref?: string
}

export interface PropertyResult {
  id: string
  label: string
  propertyType: string
  domains: string[]
  ranges: string[]
}

export async function createProperty(req: CreatePropertyRequest): Promise<PropertyResult> {
  const data = await apiRequest<PropertyResult>(
    'ontology',
    'createProperty',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/properties`, {
        ref: req.ref
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        label: req.label,
        propertyType: req.propertyType,
        domain: req.domain,
        range: req.range,
        description: req.description
      }
    },
    { ontologyId: req.ontologyId, ref: req.ref }
  )
  return data
}

export interface PropertyValueInput {
  propertyId: string
  value: string
  xsdType?: string
}

export interface CreateIndividualRequest {
  ontologyId: string
  label: string
  classId: string
  propertyValues?: PropertyValueInput[]
  ref?: string
}

export interface IndividualResult {
  id: string
  label: string
  classId: string
  classLabel: string
}

export async function createIndividual(req: CreateIndividualRequest): Promise<IndividualResult> {
  const data = await apiRequest<IndividualResult>(
    'ontology',
    'createIndividual',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/individuals`, {
        ref: req.ref
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        label: req.label,
        classId: req.classId,
        propertyValues: req.propertyValues
      }
    },
    { ontologyId: req.ontologyId, ref: req.ref }
  )
  return data
}

export interface OntologyOverviewInfo {
  id: string
  name: string
  description: string | null
  visibility: string
  updatedAt: string | null
  ontologyId: string
}

export async function getOntologyOverview(projectId: string): Promise<OntologyOverviewInfo> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'overview',
    { method: 'GET', url: `/projects/${encodeURIComponent(projectId)}` },
    { projectId }
  )
  const unwrapped = asRecord(data)
  const source =
    unwrapped.project && typeof unwrapped.project === 'object'
      ? (unwrapped.project as Record<string, unknown>)
      : unwrapped
  return {
    id: asString(source.id ?? projectId),
    name: asString(source.name),
    description: (source.description as string | null) ?? null,
    visibility: asString(source.visibility ?? 'private').toLowerCase(),
    updatedAt: (source.updatedAt ?? source.updated_at ?? null) as string | null,
    ontologyId: asString(source.ontologyId ?? source.ontology_id ?? projectId)
  }
}

export interface OntologyClassSummary {
  id: string
  label: string
  comment: string | null
  parents: string[]
}

export interface OntologyClassList {
  items: OntologyClassSummary[]
  total: number
}

export async function listOntologyClasses(
  ontologyId: string,
  options: { page?: number; perPage?: number; q?: string } = {}
): Promise<OntologyClassList> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'listClasses',
    {
      method: 'GET',
      url: withQuery(`/ontologies/${encodeURIComponent(ontologyId)}/classes`, {
        page: options.page ?? 0,
        per_page: options.perPage ?? 100,
        q: options.q
      })
    },
    { ontologyId, ...options }
  )
  const unwrapped = asRecord(data)
  const rawItems = Array.isArray(unwrapped.items) ? unwrapped.items : []
  const items = rawItems.map((raw) => {
    const record = (raw ?? {}) as Record<string, unknown>
    return {
      id: asString(record.id),
      label: asString(record.label),
      comment: (record.comment as string | null) ?? null,
      parents: Array.isArray(record.parents) ? record.parents.map(String) : []
    }
  })
  return {
    items,
    total: asNumber(unwrapped.total, items.length)
  }
}
