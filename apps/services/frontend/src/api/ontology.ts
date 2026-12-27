// REST API client for ontology entity CRUD operations and project overview.
//
// Entity writes are REST-only per ADR-DES.API.rest-graphql-mutation-boundary:
// they carry Idempotency-Key, pass through API Gateway auth/audit, and use
// the branch-local ?ref= contract.

import { apiRequest, asNumber, asRecord, asString, newIdempotencyKey, withQuery } from '@/api/http'

export { getEntityBlame, getEntityHistory } from '@/api/versioning'

// ── Classes ───────────────────────────────────────────────────────────────────

export interface CreateClassRequest {
  ontologyId: string
  id: string
  label: string
  parents?: string[]
  comment?: string
  ref?: string
}

export interface UpdateClassRequest {
  ontologyId: string
  classId: string
  label: string
  parents?: string[]
  comment?: string
  ref?: string
  /** Optional precheck mode (returns inherited-property loss without writing). */
  precheck?: boolean
  /** Apply despite inherited-property loss. */
  confirm?: boolean
}

export interface ClassMovePrecheck {
  classId: string
  newParents: string[]
  lostProperties: string[]
}

export interface DeleteClassRequest {
  ontologyId: string
  classId: string
  cascade?: boolean
  ref?: string
}

export interface DeleteEntityResult {
  deleted: boolean
  entityId: string
  warning?: string
  dependentCount?: number
}

export interface ClassResult {
  id: string
  label: string
  comment: string | null
  parents: string[]
  children: string[]
}

function classPayload(data: unknown, fallback: { id: string; label: string }): ClassResult {
  const raw = asRecord(data)
  return {
    id: asString(raw.id ?? fallback.id),
    label: asString(raw.label ?? fallback.label),
    comment: (raw.comment as string | null) ?? null,
    parents: Array.isArray(raw.parents) ? raw.parents.map(String) : [],
    children: Array.isArray(raw.children) ? raw.children.map(String) : []
  }
}

export async function createClass(req: CreateClassRequest): Promise<ClassResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'createClass',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/classes`, {
        ref: req.ref ?? undefined
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        id: req.id,
        label: req.label,
        comment: req.comment,
        parents: req.parents ?? []
      }
    },
    { ontologyId: req.ontologyId, entityId: req.id, ref: req.ref }
  )
  return classPayload(data, { id: req.id, label: req.label })
}

export async function getClass(
  ontologyId: string,
  classId: string,
  ref?: string
): Promise<ClassResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'getClass',
    {
      method: 'GET',
      url: withQuery(
        `/ontologies/${encodeURIComponent(ontologyId)}/classes/${encodeURIComponent(classId)}`,
        { ref: ref ?? undefined }
      )
    },
    { ontologyId, entityId: classId, ref }
  )
  return classPayload(data, { id: classId, label: classId })
}

export async function updateClass(req: UpdateClassRequest): Promise<ClassResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'updateClass',
    {
      method: 'PUT',
      url: withQuery(
        `/ontologies/${encodeURIComponent(req.ontologyId)}/classes/${encodeURIComponent(req.classId)}`,
        {
          ref: req.ref ?? undefined,
          precheck: req.precheck ? true : undefined,
          confirm: req.confirm ? true : undefined
        }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        label: req.label,
        comment: req.comment,
        parents: req.parents ?? []
      }
    },
    {
      ontologyId: req.ontologyId,
      entityId: req.classId,
      ref: req.ref,
      precheck: req.precheck ?? false
    }
  )
  return classPayload(data, { id: req.classId, label: req.label })
}

export async function precheckClassMove(
  req: Omit<UpdateClassRequest, 'precheck' | 'confirm'>
): Promise<ClassMovePrecheck> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'precheckClassMove',
    {
      method: 'PUT',
      url: withQuery(
        `/ontologies/${encodeURIComponent(req.ontologyId)}/classes/${encodeURIComponent(req.classId)}`,
        {
          ref: req.ref ?? undefined,
          precheck: true
        }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        label: req.label,
        comment: req.comment,
        parents: req.parents ?? []
      }
    },
    {
      ontologyId: req.ontologyId,
      entityId: req.classId,
      ref: req.ref,
      precheck: true
    }
  )
  const raw = asRecord(data)
  return {
    classId: asString(raw.class_id ?? req.classId),
    newParents: Array.isArray(raw.new_parents) ? raw.new_parents.map(String) : [],
    lostProperties: Array.isArray(raw.lost_properties) ? raw.lost_properties.map(String) : []
  }
}

export async function deleteClass(req: DeleteClassRequest): Promise<DeleteEntityResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'deleteClass',
    {
      method: 'DELETE',
      url: withQuery(
        `/ontologies/${encodeURIComponent(req.ontologyId)}/classes/${encodeURIComponent(req.classId)}`,
        { ref: req.ref ?? undefined, cascade: req.cascade ? true : undefined }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { ontologyId: req.ontologyId, entityId: req.classId, ref: req.ref }
  )
  const raw = asRecord(data)
  return {
    deleted: raw.deleted !== false,
    entityId: asString(raw.class_id ?? req.classId),
    warning: typeof raw.warning === 'string' ? raw.warning : undefined,
    dependentCount: raw.dependent_count === undefined ? undefined : asNumber(raw.dependent_count, 0)
  }
}

// ── Properties ────────────────────────────────────────────────────────────────

export type PropertyType = 'object' | 'datatype' | 'annotation'

export interface CreatePropertyRequest {
  ontologyId: string
  id: string
  label: string
  comment?: string
  propertyType: PropertyType
  domains?: string[]
  ranges?: string[]
  xsdType?: string
  ref?: string
}

export interface PropertyCharacteristics {
  functional?: boolean
  inverse_functional?: boolean
  transitive?: boolean
  symmetric?: boolean
  min_cardinality?: number | null
  max_cardinality?: number | null
}

export interface PropertyAnnotation {
  property_iri: string
  value: string
}

export interface UpdatePropertyRequest {
  ontologyId: string
  propertyId: string
  label: string
  comment?: string
  domains?: string[]
  ranges?: string[]
  xsdType?: string
  characteristics?: PropertyCharacteristics
  annotations?: PropertyAnnotation[]
  ref?: string
}

export interface PropertySummary {
  id: string
  label: string
  propertyType: string
  xsdType?: string | null
  domains: string[]
  ranges?: string[]
}

export interface PropertyList {
  items: PropertySummary[]
  total: number
}

export interface DeletePropertyRequest {
  ontologyId: string
  propertyId: string
  ref?: string
}

export interface PropertyResult {
  id: string
  label: string
  comment: string | null
  propertyType: string
  domains: string[]
  ranges: string[]
  xsdType: string | null
  characteristics: PropertyCharacteristics
  annotations: PropertyAnnotation[]
}

function propertyCharacteristics(raw: unknown): PropertyCharacteristics {
  const record = asRecord(raw)
  return {
    functional: record.functional === true,
    inverse_functional: record.inverse_functional === true,
    transitive: record.transitive === true,
    symmetric: record.symmetric === true,
    min_cardinality:
      record.min_cardinality === null || record.min_cardinality === undefined
        ? null
        : asNumber(record.min_cardinality, 0),
    max_cardinality:
      record.max_cardinality === null || record.max_cardinality === undefined
        ? null
        : asNumber(record.max_cardinality, 0)
  }
}

function propertyAnnotations(raw: unknown): PropertyAnnotation[] {
  if (!Array.isArray(raw)) return []
  return raw.map((item) => {
    const record = asRecord(item)
    return {
      property_iri: asString(record.property_iri),
      value: asString(record.value)
    }
  })
}

function propertyPayload(
  data: unknown,
  fallback: {
    id: string
    label: string
    propertyType: string
    domains: string[]
    ranges: string[]
    xsdType?: string
  }
): PropertyResult {
  const raw = asRecord(data)
  const stringList = (value: unknown, fallbackList: string[]) =>
    Array.isArray(value) ? value.map(String) : fallbackList
  return {
    id: asString(raw.id ?? fallback.id),
    label: asString(raw.label ?? fallback.label),
    comment: (raw.comment as string | null) ?? null,
    propertyType: asString(raw.property_type ?? raw.propertyType ?? fallback.propertyType),
    domains: stringList(raw.domains, fallback.domains),
    ranges: stringList(raw.ranges, fallback.ranges),
    xsdType: (raw.xsd_type ?? raw.xsdType ?? fallback.xsdType ?? null) as string | null,
    characteristics: propertyCharacteristics(raw.characteristics),
    annotations: propertyAnnotations(raw.annotations)
  }
}

export async function listProperties(
  ontologyId: string,
  options: { page?: number; perPage?: number; q?: string } = {}
): Promise<PropertyList> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'listProperties',
    {
      method: 'GET',
      url: withQuery(`/ontologies/${encodeURIComponent(ontologyId)}/properties`, {
        page: options.page ?? 1,
        per_page: options.perPage ?? 100,
        q: options.q
      })
    },
    { ontologyId, ...options }
  )
  const unwrapped = asRecord(data)
  const rawItems = Array.isArray(unwrapped.items) ? unwrapped.items : []
  const items = rawItems.map((raw) => {
    const record = asRecord(raw)
    return {
      id: asString(record.id),
      label: asString(record.label),
      propertyType: asString(record.property_type ?? record.propertyType),
      xsdType:
        record.xsd_type === null || record.xsd_type === undefined
          ? null
          : asString(record.xsd_type),
      domains: Array.isArray(record.domains) ? record.domains.map(String) : [],
      ranges: Array.isArray(record.ranges) ? record.ranges.map(String) : []
    }
  })
  return {
    items,
    total: asNumber(unwrapped.total, items.length)
  }
}

export async function getProperty(
  ontologyId: string,
  propertyId: string,
  ref?: string
): Promise<PropertyResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'getProperty',
    {
      method: 'GET',
      url: withQuery(
        `/ontologies/${encodeURIComponent(ontologyId)}/properties/${encodeURIComponent(propertyId)}`,
        { ref: ref ?? undefined }
      )
    },
    { ontologyId, entityId: propertyId, ref }
  )
  return propertyPayload(data, {
    id: propertyId,
    label: propertyId,
    propertyType: '',
    domains: [],
    ranges: [],
    xsdType: undefined
  })
}

export async function createProperty(req: CreatePropertyRequest): Promise<PropertyResult> {
  const domains = req.domains ?? []
  const ranges = req.ranges ?? []
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'createProperty',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/properties`, {
        ref: req.ref ?? undefined
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        id: req.id,
        label: req.label,
        comment: req.comment,
        property_type: req.propertyType,
        domains,
        ranges,
        xsd_type: req.xsdType
      }
    },
    { ontologyId: req.ontologyId, entityId: req.id, propertyType: req.propertyType, ref: req.ref }
  )
  return propertyPayload(data, {
    id: req.id,
    label: req.label,
    propertyType: req.propertyType,
    domains,
    ranges,
    xsdType: req.xsdType
  })
}

export async function updateProperty(req: UpdatePropertyRequest): Promise<PropertyResult> {
  const domains = req.domains ?? []
  const ranges = req.ranges ?? []
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'updateProperty',
    {
      method: 'PUT',
      url: withQuery(
        `/ontologies/${encodeURIComponent(req.ontologyId)}/properties/${encodeURIComponent(req.propertyId)}`,
        { ref: req.ref ?? undefined }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        label: req.label,
        comment: req.comment,
        domains,
        ranges,
        xsd_type: req.xsdType,
        characteristics: req.characteristics,
        annotations: req.annotations
      }
    },
    { ontologyId: req.ontologyId, entityId: req.propertyId, ref: req.ref }
  )
  return propertyPayload(data, {
    id: req.propertyId,
    label: req.label,
    propertyType: '',
    domains,
    ranges,
    xsdType: req.xsdType
  })
}

export async function deleteProperty(req: DeletePropertyRequest): Promise<DeleteEntityResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'deleteProperty',
    {
      method: 'DELETE',
      url: withQuery(
        `/ontologies/${encodeURIComponent(req.ontologyId)}/properties/${encodeURIComponent(req.propertyId)}`,
        { ref: req.ref ?? undefined }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { ontologyId: req.ontologyId, entityId: req.propertyId, ref: req.ref }
  )
  const raw = asRecord(data)
  return {
    deleted: raw.deleted !== false,
    entityId: asString(raw.property_id ?? req.propertyId),
    warning: typeof raw.warning === 'string' ? raw.warning : undefined,
    dependentCount: raw.dependent_count === undefined ? undefined : asNumber(raw.dependent_count, 0)
  }
}

// ── Individuals (create) ──────────────────────────────────────────────────────

export interface LiteralValueInput {
  propertyId: string
  value: string
  xsdType?: string
}

export interface ReferenceValueInput {
  propertyId: string
  targetId: string
}

export interface CreateIndividualRequest {
  ontologyId: string
  id?: string
  label: string
  comment?: string
  classId: string
  literalValues?: LiteralValueInput[]
  referenceValues?: ReferenceValueInput[]
  ref?: string
}

export interface IndividualResult {
  id: string
  label: string
  comment?: string | null
  classId: string
  classLabel: string
}

export async function createIndividual(req: CreateIndividualRequest): Promise<IndividualResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'ontology',
    'createIndividual',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/individuals`, {
        ref: req.ref ?? undefined
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        id: req.id,
        label: req.label,
        comment: req.comment,
        class_id: req.classId,
        literal_values: (req.literalValues ?? []).map((value) => ({
          property_id: value.propertyId,
          value: value.value,
          xsd_type: value.xsdType
        })),
        reference_values: (req.referenceValues ?? []).map((value) => ({
          property_id: value.propertyId,
          target_id: value.targetId
        }))
      }
    },
    { ontologyId: req.ontologyId, label: req.label, classId: req.classId, ref: req.ref }
  )
  const raw = asRecord(data)
  return {
    id: asString(raw.id),
    label: asString(raw.label ?? req.label),
    comment: (raw.comment as string | null) ?? null,
    classId: asString(raw.class_id ?? raw.classId ?? req.classId),
    classLabel: asString(raw.class_label ?? raw.classLabel ?? req.classId)
  }
}

// ── Overview and listing ──────────────────────────────────────────────────────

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
        page: options.page ?? 1,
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
