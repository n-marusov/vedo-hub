// REST API client for project-scoped ABox operations (individuals search,
// branch/commit writes, bulk edit/delete, XLSX export, linked individuals).

import { mapApiError } from '@/api/errors'
import { api, newIdempotencyKey } from '@/api/http'

export interface IndividualDetail {
  id: string
  label: string
  comment?: string | null
  class_id?: string
  class_label?: string
  literal_values?: Array<{
    property_id: string
    property_label?: string
    value: string
    xsd_type?: string
    value_id?: string
  }>
  reference_values?: Array<{
    property_id: string
    property_label?: string
    target_id: string
    target_label?: string
    edge_id?: string
  }>
  commit_id?: string
}

export interface BulkConflict {
  individual_id: string
  dependent_count?: number
  message?: string
}

export interface BulkDeleteResult {
  status: number
  data: {
    deleted?: string[]
    conflicts?: BulkConflict[]
    commit_id?: string
    cancelled?: boolean
  }
}

function projectPath(projectId: string, suffix: string): string {
  return `/projects/${encodeURIComponent(projectId)}/abox${suffix}`
}

export async function getIndividual(
  projectId: string,
  individualId: string,
  ref?: string
): Promise<IndividualDetail> {
  const response = await api.get<IndividualDetail>(
    projectPath(projectId, `/individuals/${encodeURIComponent(individualId)}`),
    { params: ref ? { ref } : undefined }
  )
  return response.data
}

export interface UpdateIndividualPayload {
  label?: string
  comment?: string
  addLiterals?: Array<{ propertyId: string; value: string; xsdType?: string }>
  addReferences?: Array<{ propertyId: string; targetId: string }>
  removeLiteralIds?: string[]
  removeReferenceIds?: string[]
}

export interface UpdateIndividualResult {
  id: string
  label?: string
  comment?: string | null
  commit_id?: string
}

/** PUT /projects/:id/abox/individuals/:individualId — single individual update. */
export async function updateIndividual(
  projectId: string,
  individualId: string,
  payload: UpdateIndividualPayload,
  ref?: string
): Promise<UpdateIndividualResult> {
  const body: Record<string, unknown> = {
    label: payload.label,
    comment: payload.comment,
    add_literals: (payload.addLiterals ?? []).map((value) => ({
      property_id: value.propertyId,
      value: value.value,
      xsd_type: value.xsdType
    })),
    add_references: (payload.addReferences ?? []).map((value) => ({
      property_id: value.propertyId,
      target_id: value.targetId
    })),
    remove_literal_ids: payload.removeLiteralIds ?? [],
    remove_reference_ids: payload.removeReferenceIds ?? []
  }
  const response = await api.put<UpdateIndividualResult>(
    projectPath(projectId, `/individuals/${encodeURIComponent(individualId)}`),
    body,
    {
      params: ref ? { ref } : undefined,
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    }
  )
  return response.data
}

export interface DeleteIndividualResult {
  deleted?: boolean
  individual_id?: string
  warning?: string
  commit_id?: string
}

/** DELETE /projects/:id/abox/individuals/:individualId — single individual delete. */
export async function deleteIndividual(
  projectId: string,
  individualId: string,
  ref?: string
): Promise<DeleteIndividualResult> {
  const response = await api.request<DeleteIndividualResult>({
    method: 'DELETE',
    url: projectPath(projectId, `/individuals/${encodeURIComponent(individualId)}`),
    params: ref ? { ref } : undefined,
    headers: { 'Idempotency-Key': newIdempotencyKey() }
  })
  return response.data ?? {}
}

export async function bulkEditIndividuals(
  projectId: string,
  payload: { individual_ids: string[]; changes: Record<string, unknown> },
  ref?: string
): Promise<{
  updated: string[]
  conflicts: BulkConflict[]
  commit_id?: string
}> {
  const response = await api.post(projectPath(projectId, '/bulk_edit'), payload, {
    params: ref ? { ref } : undefined,
    headers: { 'Idempotency-Key': newIdempotencyKey() }
  })
  return response.data
}

export async function bulkDeleteIndividuals(
  projectId: string,
  payload: { individual_ids: string[]; cascade?: boolean },
  ref?: string
): Promise<BulkDeleteResult> {
  const response = await api.request<BulkDeleteResult['data']>({
    method: 'POST',
    url: projectPath(projectId, '/bulk_delete'),
    params: ref ? { ref } : undefined,
    data: payload,
    validateStatus: () => true
  })
  return { status: response.status, data: response.data ?? {} }
}

export async function exportIndividualsXlsx(
  projectId: string,
  payload: { individual_ids: string[]; columns: string[] }
): Promise<void> {
  try {
    const response = await api.post(projectPath(projectId, '/export_xlsx'), payload, {
      responseType: 'blob'
    })
    const blob = new Blob([response.data], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'individuals.xlsx'
    anchor.click()
    URL.revokeObjectURL(url)
  } catch (error) {
    throw mapApiError(error, 'ABox XLSX export failed')
  }
}
