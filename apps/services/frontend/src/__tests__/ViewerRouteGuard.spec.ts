// Validates: REQ-NFR-security.functional-suitability.organization-access-model
// Validates: REQ-FR-ui.experience.gui-implementation
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function seedViewerSession(): void {
  sessionStorage.setItem(
    'vedo_session',
    JSON.stringify({
      accessToken: 'viewer-token',
      refreshToken: 'viewer-refresh',
      userId: 'viewer-user',
      tenantId: 'org-001',
      roles: ['Viewer'],
      expiresAt: Date.now() + 3600_000
    })
  )
  localStorage.setItem('vedo-jwt-token', 'viewer-token')
}

describe('Viewer route guard', () => {
  beforeEach(() => {
    vi.resetModules()
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })

  it('should block direct navigation to create routes when session role is viewer', async () => {
    seedViewerSession()
    const { default: router } = await import('@/router')

    await router.push('/dashboard/projects/new')
    expect(router.currentRoute.value.name).toBe('projects')

    await router.push('/dashboard/groups/new')
    expect(router.currentRoute.value.name).toBe('groups')
  })
})
