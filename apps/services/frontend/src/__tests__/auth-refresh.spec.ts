// Validates: US-auth.login.keycloak-login
// Validates: US-api.auth.jwt
// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: ADR-DES.UI.error-feedback-strategy
import {
  createAuthenticatedClient,
  resetAuthRedirectForTests,
  setLoginRedirectHandler
} from '@/api/auth-client'
import { handleCallback } from '@/auth/keycloak'
import { consumeAuthNotice, consumePostLoginRedirect, savePostLoginRedirect } from '@/auth/session'
import axios, { AxiosError, AxiosHeaders } from 'axios'
import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function encodeSegment(value: unknown): string {
  return btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function makeJwt(payload: Record<string, unknown>): string {
  return `${encodeSegment({ alg: 'none', typ: 'JWT' })}.${encodeSegment(payload)}.sig`
}

function seedSession(overrides: Record<string, unknown> = {}): void {
  const session = {
    accessToken: 'old-access-token',
    refreshToken: 'refresh-token-1',
    userId: 'user-1',
    tenantId: 'tenant-1',
    roles: ['Owner'],
    expiresAt: Date.now() - 60_000,
    ...overrides
  }
  sessionStorage.setItem('vedo_session', JSON.stringify(session))
  localStorage.setItem('vedo-jwt-token', String(session.accessToken))
}

function unauthorizedError(config: InternalAxiosRequestConfig): AxiosError {
  const response = {
    data: { error: { message: 'token expired' } },
    status: 401,
    statusText: 'Unauthorized',
    headers: {},
    config
  } as AxiosResponse
  return new AxiosError(
    'Request failed with status code 401',
    'ERR_BAD_REQUEST',
    config,
    null,
    response
  )
}

function mockRefreshSuccess(accessToken: string, refreshToken = 'refresh-token-2') {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ access_token: accessToken, refresh_token: refreshToken, expires_in: 900 })
  })
}

describe('Auth token refresh', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
    resetAuthRedirectForTests()
    vi.resetModules()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetAuthRedirectForTests()
    sessionStorage.clear()
    localStorage.clear()
  })

  it('should refresh an expired token once when API returns 401 and preserve Idempotency-Key', async () => {
    seedSession()
    const newToken = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })
    const fetchMock = mockRefreshSuccess(newToken)
    vi.stubGlobal('fetch', fetchMock)

    const client = createAuthenticatedClient({ baseURL: '/api/v1' })
    const seen: Array<{ auth: string | null; idem: string | null }> = []
    let calls = 0
    client.defaults.adapter = async (config) => {
      calls += 1
      const headers = AxiosHeaders.from(config.headers)
      seen.push({
        auth: headers.get('Authorization') as string | null,
        idem: headers.get('Idempotency-Key') as string | null
      })
      if (calls === 1) throw unauthorizedError(config)
      return { data: { ok: true }, status: 200, statusText: 'OK', headers: {}, config }
    }

    const result = await client.post(
      '/projects',
      { name: 'Project' },
      { headers: { 'Idempotency-Key': 'idem-key-1' } }
    )

    expect(result.data).toEqual({ ok: true })
    expect(calls).toBe(2)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(seen[0].idem).toBe('idem-key-1')
    expect(seen[1].idem).toBe('idem-key-1')
    expect(seen[1].auth).toBe(`Bearer ${newToken}`)
    expect(localStorage.getItem('vedo-jwt-token')).toBe(newToken)
    expect(JSON.parse(sessionStorage.getItem('vedo_session') as string).refreshToken).toBe(
      'refresh-token-2'
    )
  })

  it('should not retry a refresh loop when the retried request is also 401', async () => {
    seedSession()
    const newToken = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })
    const fetchMock = mockRefreshSuccess(newToken)
    vi.stubGlobal('fetch', fetchMock)

    const client = createAuthenticatedClient({ baseURL: '/api/v1' })
    let calls = 0
    client.defaults.adapter = async (config) => {
      calls += 1
      throw unauthorizedError(config)
    }

    await expect(client.get('/projects')).rejects.toBeTruthy()
    expect(calls).toBe(2)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('should clear session and redirect to login when refresh fails', async () => {
    seedSession()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400 }))
    const redirectSpy = vi.fn()
    setLoginRedirectHandler(redirectSpy)

    const client = createAuthenticatedClient({ baseURL: '/api/v1' })
    client.defaults.adapter = async (config) => {
      throw unauthorizedError(config)
    }

    await expect(client.get('/projects')).rejects.toBeTruthy()
    expect(sessionStorage.getItem('vedo_session')).toBeNull()
    expect(localStorage.getItem('vedo-jwt-token')).toBeNull()
    expect(redirectSpy).toHaveBeenCalledTimes(1)
    expect(redirectSpy.mock.calls[0][0]).toContain('/login?redirect=')
    expect(consumeAuthNotice()).toBe('session_expired')
  })

  it('should refresh an expired token through org, metrics and sparql clients', async () => {
    const newToken = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })
    const cases: Array<{
      modulePath: string
      call: (mod: Record<string, (...args: unknown[]) => Promise<unknown>>) => Promise<unknown>
      payload: unknown
    }> = [
      {
        modulePath: '@/api/org',
        call: (mod) => mod.listProjects(),
        payload: { items: [], total: 0 }
      },
      {
        modulePath: '@/api/metrics',
        call: (mod) => mod.listAllMetrics(),
        payload: []
      },
      {
        modulePath: '@/api/sparql',
        call: (mod) => mod.executeSparql({ ontologyId: 'o1', query: 'SELECT * WHERE {?s ?p ?o}' }),
        payload: { columns: [], rows: [] }
      }
    ]

    for (const testCase of cases) {
      vi.resetModules()
      seedSession()
      const fetchMock = mockRefreshSuccess(newToken)
      vi.stubGlobal('fetch', fetchMock)
      let calls = 0
      const authHeaders: Array<string | null> = []
      axios.defaults.adapter = async (config) => {
        calls += 1
        authHeaders.push(AxiosHeaders.from(config.headers).get('Authorization') as string | null)
        if (calls === 1) throw unauthorizedError(config)
        return { data: testCase.payload, status: 200, statusText: 'OK', headers: {}, config }
      }
      try {
        const mod = (await import(testCase.modulePath)) as unknown as Record<
          string,
          (...args: unknown[]) => Promise<unknown>
        >
        await testCase.call(mod)
        expect(calls).toBe(2)
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(authHeaders[1]).toBe(`Bearer ${newToken}`)
      } finally {
        axios.defaults.adapter = undefined
      }
    }
  })

  it('should refresh an expired token when navigating to a protected route', async () => {
    seedSession()
    const newToken = makeJwt({ sub: 'user-1', exp: Math.floor(Date.now() / 1000) + 3600 })
    const fetchMock = mockRefreshSuccess(newToken)
    vi.stubGlobal('fetch', fetchMock)

    const { default: router } = await import('@/router')
    await router.push('/metrics')

    expect(router.currentRoute.value.name).toBe('metrics')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem('vedo-jwt-token')).toBe(newToken)
  })

  it('should redirect to login when route refresh fails', async () => {
    seedSession()
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 400 }))

    const { default: router } = await import('@/router')
    await router.push('/metrics')

    expect(router.currentRoute.value.name).toBe('login')
    expect(router.currentRoute.value.query.redirect).toBe('/metrics')
    expect(sessionStorage.getItem('vedo_session')).toBeNull()
  })

  it('should preserve redirect target after callback', () => {
    savePostLoginRedirect('/project/p1/workspace')
    expect(consumePostLoginRedirect('/dashboard/home')).toBe('/project/p1/workspace')
    expect(consumePostLoginRedirect('/dashboard/home')).toBe('/dashboard/home')
  })

  it('should not expose raw token endpoint error body when callback exchange fails', async () => {
    sessionStorage.setItem('kc_state', 'state-1')
    sessionStorage.setItem('kc_code_verifier', 'verifier-1')
    window.history.replaceState({}, '', '/auth/callback?code=code-1&state=state-1')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        text: async () => '{"error":"invalid_grant","error_description":"secret body"}'
      })
    )

    await expect(handleCallback()).rejects.toThrow('AUTH_TOKEN_EXCHANGE_FAILED')
    try {
      await handleCallback()
    } catch (e: unknown) {
      expect((e as Error).message).not.toContain('secret body')
      expect((e as Error).message).not.toContain('invalid_grant')
    }
  })
})
