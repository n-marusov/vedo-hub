// @ctx: Maps API/GraphQL errors to localized user-facing messages without exposing raw server text
import { mapApiError } from '@/api/errors'
import { logUiEvent } from '@/utils/structured-logger'

export type TranslateFn = (key: string, params?: Record<string, string>) => string

const ERROR_MESSAGE_KEYS: Record<string, string> = {
  unauthorized: 'errors.unauthorized',
  forbidden: 'errors.forbidden',
  not_found: 'errors.not_found',
  conflict: 'errors.conflict',
  validation: 'errors.validation',
  network: 'errors.network',
  server: 'errors.server',
  unavailable: 'errors.unavailable',
  unknown: 'errors.unknown'
}

export function describeApiError(error: unknown, t: TranslateFn, page: string): string {
  const mapped = mapApiError(error)
  logUiEvent(
    'ui.error.presented',
    { page, errorCode: mapped.code, domainCode: mapped.domainCode, status: mapped.status ?? null },
    'debug'
  )
  const key = ERROR_MESSAGE_KEYS[mapped.code] ?? 'errors.unknown'
  return t(key)
}

export function errorCodeOf(error: unknown): string {
  return mapApiError(error).code
}
