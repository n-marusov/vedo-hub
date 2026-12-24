import { mountWithProviders } from '@/__tests__/setup/mock-providers'
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-NFR-ui.usability.accessibility
// Validates: REQ-NFR-ui.usability.error-feedback
import LoginPage from '@/pages/LoginPage.vue'
import { describe, expect, it } from 'vitest'

describe('LoginPage OAuth providers', () => {
  it('should explain why external providers are disabled when login page loads', () => {
    // given/when: the login page is mounted
    const wrapper = mountWithProviders(LoginPage)

    // then: a visible localized explanation accompanies the disabled buttons
    const note = wrapper.get('[data-testid="oauth-unavailable-note"]')
    expect(note.text().length).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('should link disabled OAuth buttons to the reason and keep them disabled', () => {
    // given: the login page is mounted
    const wrapper = mountWithProviders(LoginPage)

    // when: disabled provider buttons are inspected
    const buttons = wrapper.findAll('.oauth-btn')
    const disabledButtons = buttons.filter((button) => button.attributes('disabled') !== undefined)

    // then: each disabled button remains disabled, exposes a description, and SSO stays enabled
    expect(disabledButtons.length).toBe(4)
    for (const button of disabledButtons) {
      expect(button.attributes('aria-describedby')).toBeTruthy()
      expect(button.attributes('title')).toBeTruthy()
    }
    const sso = wrapper.get('.oauth-btn--corporate_sso')
    expect((sso.element as HTMLButtonElement).disabled).toBe(false)
    wrapper.unmount()
  })
})
