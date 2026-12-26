// REST API client for create-only entity annotations.
// POST /ontologies/:id/annotations with { target_id, property_iri, value }.

import { apiRequest, asRecord, asString, newIdempotencyKey, withQuery } from '@/api/http'

export interface CreateAnnotationRequest {
  ontologyId: string
  targetId: string
  propertyIri: string
  value: string
  ref?: string
}

export interface AnnotationResult {
  targetId: string
  propertyIri: string
  value: string
  commitId: string
}

export async function createAnnotation(req: CreateAnnotationRequest): Promise<AnnotationResult> {
  const data = await apiRequest<Record<string, unknown>>(
    'annotations',
    'create',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(req.ontologyId)}/annotations`, {
        ref: req.ref ?? undefined
      }),
      headers: { 'Idempotency-Key': newIdempotencyKey() },
      data: {
        target_id: req.targetId,
        property_iri: req.propertyIri,
        value: req.value
      }
    },
    { ontologyId: req.ontologyId, targetId: req.targetId, propertyIri: req.propertyIri }
  )
  const raw = asRecord(data)
  return {
    targetId: asString(raw.target_id ?? req.targetId),
    propertyIri: asString(raw.property_iri ?? req.propertyIri),
    value: asString(raw.value ?? req.value),
    commitId: asString(raw.commit_id ?? raw.commitId)
  }
}
