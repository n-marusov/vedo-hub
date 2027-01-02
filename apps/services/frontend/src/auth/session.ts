// auth session management — JWT storage, role extraction, token validation per GUI-LOGIN-001
import { clearAllConsentStorage } from '@/utils/nl-consent-storage'
import { logUiEvent } from '@/utils/structured-logger'

export interface UserSession {
  accessToken: string
  refreshToken: string
  userId: string
  tenantId: string
  roles: string[]
  expiresAt: number
}

// SKIP_AUTH is disabled in production builds — Vite's dead-code elimination
// removes all SKIP_AUTH branches at build time when MODE=production.
// In non-production builds (dev server, dev/e2e images), the runtime
// window.__VEDO_CONFIG__.SKIP_AUTH value is honored.
// NOTE: must use MODE (not import.meta.env.PROD) — vite build sets
// NODE_ENV=production (→ PROD=true) for ANY --mode, so PROD would
// tree-shake SKIP_AUTH even in dev/e2e builds.
const SKIP_AUTH =
  import.meta.env.MODE === 'production'
    ? false
    : (window.__VEDO_CONFIG__?.SKIP_AUTH || 'false') === 'true'

const SESSION_KEY = 'vedo_session'
const POST_LOGIN_REDIRECT_KEY = 'vedo_post_login_redirect'
const AUTH_NOTICE_KEY = 'vedo_auth_notice'

// Mock session for test mode — provides a valid session so Apollo Client
// and Axios interceptors can inject Authorization header without Keycloak.
// When the dev overlay mints a real self-signed JWT (DEV_JWT_TOKEN in
// window.__VEDO_CONFIG__), that token is used instead so the API Gateway
// accepts the request (skip-auth-token alone is rejected with 401).
const MOCK_SESSION: UserSession = {
  accessToken: 'skip-auth-token',
  refreshToken: 'skip-auth-token',
  userId: 'test-user',
  tenantId: 'org-001',
  roles: ['Owner'],
  expiresAt: 9999999999999
}

// Decode the exp claim (seconds) from a JWT payload without verifying the
// signature — used only to seed expiresAt for the dev-minted token.
function looksLikeJwt(token: string): boolean {
  const parts = token.split('.')
  return parts.length === 3 && parts.every(Boolean)
}

function decodeJwtExpiry(token: string): number {
  try {
    const payload = token.split('.')[1]
    if (!payload) return Number.MAX_SAFE_INTEGER
    const padded = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '=')
    const json = JSON.parse(decodeURIComponent(atob(padded)))
    return typeof json.exp === 'number' ? json.exp * 1000 : Number.MAX_SAFE_INTEGER
  } catch {
    return Number.MAX_SAFE_INTEGER
  }
}

// @ctx: store access token also in localStorage.vedo-jwt-token so Apollo Client
// and Axios interceptors can read it. The auth flow stores the full session in
// sessionStorage (vedo_session) but GraphQL/REST clients read from localStorage.
export function saveSession(session: UserSession): void {
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  localStorage.setItem('vedo-jwt-token', session.accessToken)
}

// Eagerly seed the session at app startup (called once from main.ts).
// In SKIP_AUTH mode the router guard short-circuits without calling
// getSession(), so without this the dev-minted JWT would never reach
// localStorage.vedo-jwt-token — API clients (Apollo/Axios) read that key
// directly and would send no (or a stale) Authorization header → 401.
// Always calls getSession() (even when a session already exists) so the
// token is synced to localStorage in every SKIP_AUTH branch.
export function initSession(): void {
  if (SKIP_AUTH) {
    getSession()
  }
}

export function getSession(): UserSession | null {
  // In SKIP_AUTH (test) mode, honor an explicitly injected session first
  // (e.g. tests that set sessionStorage.vedo_session to control roles),
  // then the dev-minted JWT (DEV_JWT_TOKEN), then the mock session.
  if (SKIP_AUTH) {
    const devToken = window.__VEDO_CONFIG__?.DEV_JWT_TOKEN
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as UserSession
        // In the dev/test overlay a leftover Keycloak/OIDC JWT cannot be
        // verified by the auth-service's dev key and causes 500 on org reads.
        // Prefer the host-minted dev JWT while preserving non-JWT injected
        // test sessions (tests control roles with plain token strings).
        const staleOidcSession =
          Boolean(devToken) && parsed.accessToken !== devToken && looksLikeJwt(parsed.accessToken)
        if (!staleOidcSession) {
          // Keep localStorage in sync so API clients carry the token.
          if (parsed.accessToken) {
            localStorage.setItem('vedo-jwt-token', parsed.accessToken)
          }
          return parsed
        }
        sessionStorage.removeItem(SESSION_KEY)
      } catch {
        // fall through to dev token / mock
      }
    }
    if (devToken) {
      // Save via saveSession to sync both storage backends — API clients
      // (Apollo, Axios) read localStorage.vedo-jwt-token for the header.
      const devSession: UserSession = {
        accessToken: devToken,
        refreshToken: devToken,
        userId: 'dev-user',
        tenantId: 'org-001',
        roles: ['Owner'],
        expiresAt: decodeJwtExpiry(devToken)
      }
      saveSession(devSession)
      return devSession
    }
    // No dev token (e.g. e2e without the dev overlay): seed the mock
    // session token too so interceptors still attach an Authorization
    // header (the gateway is configured to accept only the dev key in
    // dev/test, but the browser must at least send SOMETHING consistent).
    if (!sessionStorage.getItem(SESSION_KEY)) {
      saveSession(MOCK_SESSION)
    }
    return MOCK_SESSION
  }
  const raw = sessionStorage.getItem(SESSION_KEY)
  if (!raw) return null
  try {
    return JSON.parse(raw) as UserSession
  } catch {
    return null
  }
}

export function isAuthenticated(): boolean {
  if (SKIP_AUTH) return true
  const session = getSession()
  if (!session) return false
  return isTokenValid()
}

export function isTokenValid(): boolean {
  if (SKIP_AUTH) return true
  const session = getSession()
  if (!session) return false
  return Date.now() < session.expiresAt
}

// role extraction for nav item visibility per GUI-OW-001 Security
export function getUserRole(): string | null {
  const session = getSession()
  if (!session || session.roles.length === 0) return null
  return session.roles[0]
}

export function hasRole(role: string): boolean {
  const session = getSession()
  if (!session) return false
  return session.roles.includes(role)
}

export function logout(): void {
  sessionStorage.removeItem(SESSION_KEY)
  localStorage.removeItem('vedo-jwt-token')
  clearAllConsentStorage()
}

// ── Post-login redirect & auth notice ───────────────────────────────────────

export function savePostLoginRedirect(target: string): void {
  if (!target || !target.startsWith('/')) return
  try {
    sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, target)
  } catch {
    // storage unavailable — redirect falls back to default
  }
}

export function consumePostLoginRedirect(fallback = '/dashboard/home'): string {
  try {
    const stored = sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY)
    sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY)
    if (stored?.startsWith('/')) return stored
  } catch {
    // storage unavailable
  }
  return fallback
}

export function setAuthNotice(notice: string): void {
  try {
    sessionStorage.setItem(AUTH_NOTICE_KEY, notice)
  } catch {
    // storage unavailable
  }
}

export function consumeAuthNotice(): string | null {
  try {
    const notice = sessionStorage.getItem(AUTH_NOTICE_KEY)
    sessionStorage.removeItem(AUTH_NOTICE_KEY)
    return notice
  } catch {
    return null
  }
}

// ── Refresh token handling (single-flight) ──────────────────────────────────

function readStoredSession(): UserSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    return JSON.parse(raw) as UserSession
  } catch {
    return null
  }
}

export function hasRefreshToken(): boolean {
  const session = readStoredSession()
  return Boolean(session?.refreshToken)
}

export function getAccessTokenExpiresAt(): number | null {
  const session = readStoredSession()
  return session ? session.expiresAt : null
}

let refreshInFlight: Promise<UserSession | null> | null = null

interface RefreshTokenResponse {
  access_token?: string
  refresh_token?: string
  expires_in?: number
}

function decodeRefreshJwtPayload(token: string): Record<string, unknown> {
  try {
    const payload = token.split('.')[1]
    if (!payload) return {}
    const padded = payload
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(payload.length + ((4 - (payload.length % 4)) % 4), '=')
    return JSON.parse(decodeURIComponent(atob(padded))) as Record<string, unknown>
  } catch {
    return {}
  }
}

async function performRefresh(current: UserSession): Promise<UserSession | null> {
  const runtime = window.__VEDO_CONFIG__ || {}
  const realm = runtime.KEYCLOAK_REALM || 'vedo-core'
  const clientId = runtime.KEYCLOAK_CLIENT_ID || 'vedo-core-frontend'
  const url = runtime.KEYCLOAK_URL || 'http://localhost:8180'
  const startedAt = Date.now()

  try {
    const response = await fetch(`${url}/realms/${realm}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: clientId,
        refresh_token: current.refreshToken
      })
    })
    if (!response.ok) {
      logUiEvent('auth.refresh.failed', { httpStatus: response.status }, 'warn')
      logout()
      return null
    }
    const tokens = (await response.json()) as RefreshTokenResponse
    if (!tokens.access_token) {
      logUiEvent('auth.refresh.failed', { errorKind: 'missing_access_token' }, 'warn')
      logout()
      return null
    }
    const payload = decodeRefreshJwtPayload(tokens.access_token)
    const realmAccess = payload.realm_access as { roles?: unknown } | undefined
    const roles = Array.isArray(realmAccess?.roles)
      ? (realmAccess?.roles as string[]).filter(
          (role) =>
            !role.startsWith('default-') &&
            role !== 'offline_access' &&
            role !== 'uma_authorization'
        )
      : current.roles
    const expiresAt =
      typeof payload.exp === 'number'
        ? payload.exp * 1000
        : Date.now() + (tokens.expires_in ?? 300) * 1000
    const next: UserSession = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token || current.refreshToken,
      userId: typeof payload.sub === 'string' ? payload.sub : current.userId,
      tenantId: typeof payload.tenant_id === 'string' ? payload.tenant_id : current.tenantId,
      roles,
      expiresAt
    }
    saveSession(next)
    logUiEvent(
      'auth.refresh.success',
      { durationMs: Date.now() - startedAt, rotated: Boolean(tokens.refresh_token) },
      'debug'
    )
    return next
  } catch (e: unknown) {
    logUiEvent(
      'auth.refresh.failed',
      { errorKind: e instanceof Error ? e.name : 'unknown' },
      'warn'
    )
    logout()
    return null
  }
}

/**
 * Single-flight refresh of the stored session using the Keycloak refresh token.
 * Returns the refreshed session, or null when no refresh token exists or refresh fails.
 */
export async function refreshSession(): Promise<UserSession | null> {
  if (SKIP_AUTH) return getSession()
  if (refreshInFlight) return refreshInFlight
  const current = readStoredSession()
  if (!current?.refreshToken) {
    logUiEvent('auth.refresh.skipped', { reason: 'missing_refresh_token' }, 'debug')
    return null
  }
  refreshInFlight = performRefresh(current).finally(() => {
    refreshInFlight = null
  })
  return refreshInFlight
}
