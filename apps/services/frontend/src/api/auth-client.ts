// Shared authenticated Axios client factory.
// Injects the JWT, refreshes it once on 401 (preserving request config and
// Idempotency-Key), and redirects to login with a session-expired notice when
// refresh fails. Used by every frontend API transport.

import { refreshSession, savePostLoginRedirect, setAuthNotice } from '@/auth/session'
import { logApiEvent } from '@/utils/structured-logger'
import axios, { AxiosHeaders } from 'axios'
import type { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios'

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _authRetry?: boolean
}

type LoginRedirectHandler = (url: string) => void

let loginRedirectHandler: LoginRedirectHandler = (url) => {
  window.location.assign(url)
}
let loginRedirectInFlight = false

export function setLoginRedirectHandler(handler: LoginRedirectHandler | null): void {
  loginRedirectHandler =
    handler ??
    ((url) => {
      window.location.assign(url)
    })
}

export function resetAuthRedirectForTests(): void {
  loginRedirectInFlight = false
  setLoginRedirectHandler(null)
}

export function redirectToLoginWithExpiredNotice(targetPath?: string): void {
  if (typeof window === 'undefined') return
  if (loginRedirectInFlight) return
  if (window.location.pathname === '/login') return
  const current = targetPath ?? `${window.location.pathname}${window.location.search}`
  loginRedirectInFlight = true
  setAuthNotice('session_expired')
  savePostLoginRedirect(current)
  loginRedirectHandler(`/login?redirect=${encodeURIComponent(current)}`)
}

export function installAuthRefresh(instance: AxiosInstance): void {
  instance.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const config = error.config as RetriableRequestConfig | undefined
      if (!config || error.response?.status !== 401 || config._authRetry) {
        return Promise.reject(error)
      }
      config._authRetry = true
      logApiEvent('auth', 'refresh', { status: 'start', httpStatus: 401 }, 'debug')

      const refreshed = await refreshSession()
      if (!refreshed) {
        redirectToLoginWithExpiredNotice()
        return Promise.reject(error)
      }

      // Preserve the original request body and headers (including Idempotency-Key);
      // only the Authorization header is replaced with the refreshed token.
      const headers = AxiosHeaders.from(config.headers)
      headers.set('Authorization', `Bearer ${refreshed.accessToken}`)
      config.headers = headers
      logApiEvent('auth', 'refresh', { status: 'retry' }, 'debug')
      return instance.request(config)
    }
  )
}

export interface AuthenticatedClientOptions {
  baseURL?: string
  attachToken?: boolean
}

export function createAuthenticatedClient(options: AuthenticatedClientOptions = {}): AxiosInstance {
  const { baseURL = '/api/v1', attachToken = true } = options
  const instance = axios.create({
    baseURL,
    headers: { 'X-Requested-With': 'XMLHttpRequest' }
  })

  if (attachToken) {
    instance.interceptors.request.use((config) => {
      const token = localStorage.getItem('vedo-jwt-token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
      return config
    })
  }

  installAuthRefresh(instance)
  return instance
}
