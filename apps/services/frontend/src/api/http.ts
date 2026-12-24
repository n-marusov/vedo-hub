// Shared REST transport for frontend API clients.
// Injects the JWT, logs structured API events, and maps every failure through
// the shared ApiError surface so pages can render honest unavailable/error states.

import { mapApiError } from '@/api/errors'
import { logApiEvent } from '@/utils/structured-logger'
import axios from 'axios'
import type { AxiosRequestConfig } from 'axios'

export const api = axios.create({
  baseURL: '/api/v1',
  headers: { 'X-Requested-With': 'XMLHttpRequest' }
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('vedo-jwt-token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

export function withQuery(
  path: string,
  params: Record<string, string | number | boolean | null | undefined>
): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  }
  const query = search.toString()
  return query ? `${path}?${query}` : path
}

export async function apiRequest<T>(
  module: string,
  operation: string,
  config: AxiosRequestConfig,
  meta: Record<string, unknown> = {}
): Promise<T> {
  const startedAt = Date.now()
  logApiEvent(module, operation, { ...meta, status: 'start' }, 'debug')

  try {
    const response = await api.request<T>(config)
    logApiEvent(
      module,
      operation,
      {
        ...meta,
        status: 'success',
        httpStatus: response.status,
        durationMs: Date.now() - startedAt
      },
      'debug'
    )
    return response.data
  } catch (error) {
    const mapped = mapApiError(error, `API ${module}.${operation} failed`)
    logApiEvent(
      module,
      operation,
      {
        ...meta,
        status: 'error',
        code: mapped.code,
        httpStatus: mapped.status,
        domainCode: mapped.domainCode,
        durationMs: Date.now() - startedAt
      },
      'error'
    )
    throw mapped
  }
}

export function extractList<T>(
  payload: unknown,
  normalize: (raw: Record<string, unknown>) => T
): T[] {
  if (Array.isArray(payload)) {
    return payload.map((item) => normalize((item ?? {}) as Record<string, unknown>))
  }
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>
  if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
    return extractList(record.data, normalize)
  }
  const list = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.items)
      ? record.items
      : Array.isArray(record.releases)
        ? record.releases
        : (Object.values(record).find(Array.isArray) ?? [])
  return list.map((item) => normalize((item ?? {}) as Record<string, unknown>))
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {}
  const record = value as Record<string, unknown>
  if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
    return record.data as Record<string, unknown>
  }
  return record
}

export function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : value == null ? fallback : String(value)
}

export function asNumber(value: unknown, fallback = 0): number {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
