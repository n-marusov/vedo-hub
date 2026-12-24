// REST API client for SHACL validation and MR validation checks.

import {
  apiRequest,
  asNumber,
  asString,
  extractList,
  newIdempotencyKey,
  withQuery
} from '@/api/http'

export interface ValidationViolation {
  path: string
  message: string
  severity: string
  node: string
  rule_id?: string
  rule_name?: string
  focus_node?: string
}

export interface ValidationCheck {
  id: string
  name: string
  status: 'passed' | 'failed' | 'warning' | 'pending' | 'running'
  blocking: boolean
  message?: string
  detailsUrl?: string
  updatedAt?: string
}

export interface ValidationHistoryEntry {
  id: string
  status: string
  blockingCount: number
  warningCount: number
  commitId?: string
  createdAt: string
}

export interface ValidationReport {
  status: string
  violations: ValidationViolation[]
  validatedAt: string
  checks?: ValidationCheck[]
  blockingCount?: number
  warningCount?: number
}

interface RawRecord {
  [key: string]: unknown
}

function normalizeViolation(raw: RawRecord): ValidationViolation {
  return {
    path: asString(raw.path ?? raw.property_path),
    message: asString(raw.message),
    severity: asString(raw.severity ?? 'error'),
    node: asString(raw.node ?? raw.focus_node),
    rule_id: (raw.rule_id ?? raw.ruleId) as string | undefined,
    rule_name: (raw.rule_name ?? raw.ruleName) as string | undefined,
    focus_node: (raw.focus_node ?? raw.focusNode) as string | undefined
  }
}

function normalizeCheck(raw: RawRecord): ValidationCheck {
  const status = asString(raw.status ?? 'pending')
  return {
    id: asString(raw.id ?? raw.name),
    name: asString(raw.name ?? raw.title ?? 'Validation'),
    status: (['passed', 'failed', 'warning', 'pending', 'running'].includes(status)
      ? status
      : 'pending') as ValidationCheck['status'],
    blocking: raw.blocking !== false,
    message: (raw.message as string | undefined) ?? undefined,
    detailsUrl: (raw.detailsUrl ?? raw.details_url) as string | undefined,
    updatedAt: (raw.updatedAt ?? raw.updated_at) as string | undefined
  }
}

function normalizeSeverity(value: unknown): string {
  const severity = asString(value ?? 'error').toLowerCase()
  if (severity === 'violation') return 'error'
  if (severity === 'warning') return 'warning'
  return severity || 'error'
}

export function normalizeValidationReport(raw: RawRecord): ValidationReport {
  // ontology-service returns SHACL shape {conforms, results, entities_checked};
  // gateway/normalized responses return {violations, blockingCount, ...}.
  const sourceViolations = Array.isArray(raw.violations)
    ? raw.violations
    : Array.isArray(raw.results)
      ? raw.results
      : []
  const violations = sourceViolations.map((item) => {
    const normalized = normalizeViolation((item ?? {}) as RawRecord)
    return { ...normalized, severity: normalizeSeverity(normalized.severity) }
  })
  const checks = Array.isArray(raw.checks)
    ? raw.checks.map((c) => normalizeCheck((c ?? {}) as RawRecord))
    : undefined
  const blockingCount = asNumber(
    raw.blockingCount ?? raw.blocking_count,
    violations.filter((v) => v.severity === 'error').length
  )
  const warningCount = asNumber(
    raw.warningCount ?? raw.warning_count,
    violations.filter((v) => v.severity === 'warning').length
  )
  const derivedStatus = raw.conforms === false || blockingCount > 0 ? 'failed' : 'passed'
  return {
    status: asString(raw.status ?? derivedStatus),
    violations,
    validatedAt: asString(raw.validatedAt ?? raw.validated_at ?? new Date().toISOString()),
    checks,
    blockingCount,
    warningCount
  }
}

export async function runValidation(ontologyId: string, ref?: string): Promise<ValidationReport> {
  const data = await apiRequest<RawRecord>(
    'validation',
    'run',
    {
      method: 'POST',
      url: withQuery(`/ontologies/${encodeURIComponent(ontologyId)}/validate`, {
        ref
      }),
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': newIdempotencyKey()
      },
      data: {}
    },
    { ontologyId, ref }
  )
  return normalizeValidationReport(data.report ? (data.report as RawRecord) : data)
}

export async function runProjectValidation(
  projectId: string,
  ref?: string
): Promise<ValidationReport> {
  const data = await apiRequest<RawRecord>(
    'validation',
    'runProject',
    {
      method: 'POST',
      url: withQuery(`/projects/${encodeURIComponent(projectId)}/repository/validate`, { ref }),
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': newIdempotencyKey()
      },
      data: {}
    },
    { projectId, ref }
  )
  return normalizeValidationReport(data.report ? (data.report as RawRecord) : data)
}

export async function listValidationChecks(
  projectId: string,
  ref?: string
): Promise<ValidationCheck[]> {
  const data = await apiRequest<unknown>(
    'validation',
    'listChecks',
    {
      method: 'GET',
      url: withQuery(`/projects/${encodeURIComponent(projectId)}/repository/validation/checks`, {
        ref
      })
    },
    { projectId, ref }
  )
  return extractList(data, normalizeCheck)
}

export async function rerunValidationChecks(
  projectId: string,
  ref?: string
): Promise<ValidationCheck[]> {
  const data = await apiRequest<unknown>(
    'validation',
    'rerunChecks',
    {
      method: 'POST',
      url: withQuery(
        `/projects/${encodeURIComponent(projectId)}/repository/validation/checks/rerun`,
        { ref }
      ),
      headers: { 'Idempotency-Key': newIdempotencyKey() }
    },
    { projectId, ref }
  )
  return extractList(data, normalizeCheck)
}

export async function getValidationHistory(projectId: string): Promise<ValidationHistoryEntry[]> {
  const data = await apiRequest<unknown>(
    'validation',
    'history',
    {
      method: 'GET',
      url: `/projects/${encodeURIComponent(projectId)}/repository/validation/history`
    },
    { projectId }
  )
  return extractList(data, (raw) => ({
    id: asString(raw.id ?? raw.commitId ?? raw.commit_id),
    status: asString(raw.status ?? 'passed'),
    blockingCount: asNumber(raw.blockingCount ?? raw.blocking_count),
    warningCount: asNumber(raw.warningCount ?? raw.warning_count),
    commitId: (raw.commitId ?? raw.commit_id) as string | undefined,
    createdAt: asString(raw.createdAt ?? raw.created_at)
  }))
}
