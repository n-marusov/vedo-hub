// Validates: US-auth.login.keycloak-login
// Validates: REQ-NFR-ui.usability.error-feedback
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import { savePostLoginRedirect } from '@/auth/session'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { handleCallbackMock, replaceMock } = vi.hoisted(() => ({
  handleCallbackMock: vi.fn(),
  replaceMock: vi.fn()
}))

vi.mock('@/auth/keycloak', () => ({ handleCallback: handleCallbackMock }))

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return { ...actual, useRouter: () => ({ replace: replaceMock }) }
})

describe('AuthCallbackPage', () => {
  beforeEach(() => {
    sessionStorage.clear()
    handleCallbackMock.mockReset()
    replaceMock.mockReset()
  })

  afterEach(() => {
    sessionStorage.clear()
  })

  it('should not render raw token endpoint error on callback failure', async () => {
    handleCallbackMock.mockRejectedValue(new Error('AUTH_TOKEN_EXCHANGE_FAILED'))
    const AuthCallbackPage = (await import('@/pages/AuthCallbackPage.vue')).default
    const wrapper = mountWithProviders(AuthCallbackPage)
    await waitForQuery()
    await nextTick()

    const text = wrapper.text()
    expect(text).toContain('Sign-in could not be completed')
    expect(text).not.toContain('AUTH_TOKEN_EXCHANGE_FAILED')
    expect(text).not.toContain('invalid_grant')
    wrapper.unmount()
  })

  it('should redirect to the preserved target after successful callback', async () => {
    savePostLoginRedirect('/project/p1/workspace')
    handleCallbackMock.mockResolvedValue({})
    const AuthCallbackPage = (await import('@/pages/AuthCallbackPage.vue')).default
    const wrapper = mountWithProviders(AuthCallbackPage)
    await waitForQuery()
    await nextTick()

    expect(replaceMock).toHaveBeenCalledWith('/project/p1/workspace')
    wrapper.unmount()
  })
})
