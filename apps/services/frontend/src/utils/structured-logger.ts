// @ctx: structured logging for router navigation and UI/API events per observability constraints
export type StructuredLogLevel = 'debug' | 'info' | 'warn' | 'error'

export interface NavigationLog {
  route: string
  path: string
  timestamp: string
}

export interface AuthRedirectLog {
  reason: string
  target: string
  timestamp: string
}

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|passwd|authorization|cookie|api[-_]?key|comment|rawtext|rawquery|body|content|prompt|email)/i

const MAX_LOG_DEPTH = 4

function isDebugEnabled(): boolean {
  return import.meta.env.MODE === 'development'
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > MAX_LOG_DEPTH) return '[truncated]'
  if (value == null) return value
  if (typeof value === 'string') return value.length > 500 ? `${value.slice(0, 500)}…` : value
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1))
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[redacted]'
      } else {
        out[key] = sanitizeValue(nested, depth + 1)
      }
    }
    return out
  }
  return String(value)
}

export function sanitizeLogData(data: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(data)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = '[redacted]'
    } else {
      out[key] = sanitizeValue(value)
    }
  }
  return out
}

function emit(level: StructuredLogLevel, payload: Record<string, unknown>): void {
  if (level === 'debug' && !isDebugEnabled()) return
  const line = JSON.stringify({
    level,
    ...payload,
    ts: new Date().toISOString()
  })
  if (level === 'error') {
    console.error(line)
  } else if (level === 'warn') {
    console.warn(line)
  } else if (level === 'debug') {
    console.debug(line)
  } else {
    console.info(line)
  }
}

export function logNavigation(data: { route: string; path: string }): void {
  console.info(
    JSON.stringify({
      level: 'info',
      event: 'router.navigation',
      route: data.route,
      path: data.path,
      timestamp: new Date().toISOString()
    })
  )
}

export function logAuthRedirect(data: {
  reason: string
  target: string
}): void {
  console.info(
    JSON.stringify({
      level: 'warn',
      event: 'router.auth_redirect',
      reason: data.reason,
      target: data.target,
      timestamp: new Date().toISOString()
    })
  )
}

/** Structured UI event logger. Never log tokens, secrets, or raw comment text. */
export function logUiEvent(
  event: string,
  data: Record<string, unknown> = {},
  level: StructuredLogLevel = 'info'
): void {
  emit(level, { event, ...sanitizeLogData(data) })
}

/** Structured API event logger keyed by module, e.g. logApiEvent("versioning", "listCommits", {...}). */
export function logApiEvent(
  module: string,
  operation: string,
  data: Record<string, unknown> = {},
  level: StructuredLogLevel = 'info'
): void {
  emit(level, {
    event: `api.${module}`,
    operation,
    ...sanitizeLogData(data)
  })
}
