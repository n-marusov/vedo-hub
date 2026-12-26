// Shared API error mapping for frontend REST clients.
// Maps Axios/HTTP responses (including planned 501 endpoints and network
// failures) into a typed error surface the UI can present honestly.

import axios from 'axios'

export type ApiErrorCode =
  | 'unavailable'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'network'
  | 'server'
  | 'unknown'

export interface ApiErrorInit {
  message?: string
  status?: number | null
  retryable?: boolean
  domainCode?: string | null
  details?: Record<string, unknown> | null
  cause?: unknown
}

export class ApiError extends Error {
  readonly code: ApiErrorCode
  readonly status: number | null
  readonly retryable: boolean
  readonly domainCode: string | null
  readonly details: Record<string, unknown> | null

  constructor(code: ApiErrorCode, init: ApiErrorInit = {}) {
    super(init.message ?? 'API request failed')
    this.name = 'ApiError'
    this.code = code
    this.status = init.status ?? null
    this.retryable = init.retryable ?? false
    this.domainCode = init.domainCode ?? null
    this.details = init.details ?? null
    if (init.cause !== undefined) {
      ;(this as Error & { cause?: unknown }).cause = init.cause
    }
  }

  get isUnavailable(): boolean {
    return this.code === 'unavailable'
  }
}

export class ApiUnavailableError extends ApiError {
  constructor(init: ApiErrorInit = {}) {
    super('unavailable', {
      message: init.message ?? 'This capability is not available on the current backend.',
      status: init.status ?? 501,
      retryable: false,
      domainCode: init.domainCode ?? 'API-UNAVAILABLE',
      cause: init.cause
    })
    this.name = 'ApiUnavailableError'
  }
}

export function isUnavailableError(error: unknown): boolean {
  return (
    error instanceof ApiUnavailableError ||
    (error instanceof ApiError && error.code === 'unavailable')
  )
}

interface AxiosLikeResponse {
  status?: number
  headers?: Record<string, unknown>
  data?: unknown
}

interface AxiosErrorLike {
  isAxiosError?: boolean
  response?: AxiosLikeResponse
  message?: string
}

function isAxiosLike(error: unknown): error is AxiosErrorLike {
  if (!error || typeof error !== 'object') return false
  if (typeof axios.isAxiosError === 'function' && axios.isAxiosError(error)) {
    return true
  }
  const candidate = error as AxiosErrorLike
  return candidate.isAxiosError === true || 'response' in candidate
}

function headerValue(headers: Record<string, unknown> | undefined, name: string): string | null {
  if (!headers) return null
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) {
      return value == null ? null : String(value)
    }
  }
  return null
}

function bodyRecord(data: unknown): Record<string, unknown> | null {
  return data && typeof data === 'object' ? (data as Record<string, unknown>) : null
}

function extractDomainCode(data: unknown): string | null {
  const body = bodyRecord(data)
  if (!body) return null
  const nested = body.error
  if (typeof nested === 'string' && nested.length > 0) return nested
  if (nested && typeof nested === 'object') {
    const candidate = (nested as Record<string, unknown>).code
    if (typeof candidate === 'string' && candidate.length > 0) return candidate
  }
  if (typeof body.code === 'string' && body.code.length > 0) return body.code
  if (typeof body.domainCode === 'string' && body.domainCode.length > 0) {
    return body.domainCode
  }
  return null
}

function extractDetails(data: unknown): Record<string, unknown> | null {
  const body = bodyRecord(data)
  if (!body) return null
  if (body.details && typeof body.details === 'object' && !Array.isArray(body.details)) {
    return body.details as Record<string, unknown>
  }
  const nested = body.error
  if (nested && typeof nested === 'object') {
    const nestedDetails = (nested as Record<string, unknown>).details
    if (nestedDetails && typeof nestedDetails === 'object' && !Array.isArray(nestedDetails)) {
      return nestedDetails as Record<string, unknown>
    }
  }
  return null
}

function extractMessage(data: unknown, fallback?: string): string {
  const body = bodyRecord(data)
  if (body) {
    const nested = body.error
    if (nested && typeof nested === 'object') {
      const message = (nested as Record<string, unknown>).message
      if (typeof message === 'string' && message.length > 0) return message
    }
    if (typeof body.message === 'string' && body.message.length > 0) {
      return body.message
    }
    if (typeof body.detail === 'string' && body.detail.length > 0) {
      return body.detail
    }
  }
  return fallback ?? 'API request failed'
}

function isPlannedResponse(
  status: number | undefined,
  headers: Record<string, unknown> | undefined,
  data: unknown
): boolean {
  const header = headerValue(headers, 'x-vedo-status')
  const body = bodyRecord(data)
  return (
    status === 501 ||
    header?.toLowerCase() === 'planned' ||
    body?.status === 'planned' ||
    body?.planned === true
  )
}

export function mapApiError(error: unknown, fallbackMessage = 'API request failed'): ApiError {
  if (error instanceof ApiError) return error

  if (isAxiosLike(error)) {
    const response = error.response
    const status = response?.status
    const data = response?.data
    const domainCode = extractDomainCode(data)
    const message = extractMessage(data, error.message || fallbackMessage)
    const details = extractDetails(data)

    if (isPlannedResponse(status, response?.headers, data)) {
      return new ApiUnavailableError({
        message,
        status: status ?? 501,
        domainCode: domainCode ?? 'API-UNAVAILABLE',
        cause: error
      })
    }
    if (!response) {
      return new ApiError('network', {
        message: error.message || 'Network request failed',
        status: null,
        retryable: true,
        domainCode: domainCode ?? 'NETWORK-ERROR',
        cause: error
      })
    }
    if (status === 401) {
      return new ApiError('unauthorized', {
        message,
        status,
        retryable: false,
        domainCode,
        details,
        cause: error
      })
    }
    if (status === 403) {
      return new ApiError('forbidden', {
        message,
        status,
        retryable: false,
        domainCode,
        details,
        cause: error
      })
    }
    if (status === 404) {
      return new ApiError('not_found', {
        message,
        status,
        retryable: false,
        domainCode,
        details,
        cause: error
      })
    }
    if (status === 409) {
      return new ApiError('conflict', {
        message,
        status,
        retryable: false,
        domainCode,
        details,
        cause: error
      })
    }
    if (status === 400 || status === 422) {
      return new ApiError('validation', {
        message,
        status,
        retryable: false,
        domainCode,
        details,
        cause: error
      })
    }
    if (typeof status === 'number' && status >= 500) {
      return new ApiError('server', {
        message,
        status,
        retryable: true,
        domainCode,
        details,
        cause: error
      })
    }
    return new ApiError('unknown', {
      message,
      status: status ?? null,
      retryable: false,
      domainCode,
      details,
      cause: error
    })
  }

  if (error instanceof Error) {
    return new ApiError('unknown', {
      message: error.message || fallbackMessage,
      status: null,
      retryable: false,
      cause: error
    })
  }

  return new ApiError('unknown', {
    message: fallbackMessage,
    status: null,
    retryable: false,
    cause: error
  })
}

export function getApiErrorMessage(error: unknown, fallbackMessage = 'API request failed'): string {
  return mapApiError(error, fallbackMessage).message
}
