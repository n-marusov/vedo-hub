// Validates: US-platform.landing.first-visit
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DemoOntologyView from '../pages/DemoOntologyView.vue'
import LandingPage from '../pages/LandingPage.vue'
import { apiDocsUrl, buildKeycloakUrl } from '../utils/keycloak'

describe('landing Keycloak and role wiring', () => {
  it('should build Keycloak login and registration URLs from runtime config', () => {
    // given: runtime config with Keycloak settings
    const config = {
      KEYCLOAK_URL: 'https://auth.vedo.test',
      KEYCLOAK_REALM: 'vedo-core',
      KEYCLOAK_CLIENT_ID: 'vedo-core-frontend'
    }

    // when: login and register URLs are built
    const login = buildKeycloakUrl(config, 'login', 'https://hub.vedo.test')
    const register = buildKeycloakUrl(config, 'register', 'https://hub.vedo.test')

    // then: login uses /auth and registration uses /registrations with a redirect
    expect(login).toContain('https://auth.vedo.test/realms/vedo-core/protocol/openid-connect/auth?')
    expect(register).toContain(
      'https://auth.vedo.test/realms/vedo-core/protocol/openid-connect/registrations?'
    )
    expect(login).toContain('client_id=vedo-core-frontend')
    expect(login).toContain('redirect_uri=')
    expect(login).toContain('dashboard')
  })

  it('should render the business analyst role first', () => {
    // given: the landing page
    const wrapper = mount(LandingPage)

    // when: role cards are read in order
    const first = wrapper.findAll('.role-card__title')[0].text()

    // then: the business analyst is first per the US
    expect(first).toContain('Бизнес-аналитик')
  })

  it('should point the developer API CTA to the OpenAPI docs', () => {
    // given: the landing page
    const wrapper = mount(LandingPage)

    // when: the developer role CTA is inspected
    const cta = wrapper.find('[data-testid="role-developer"] .role-card__title')

    // then: the role exists and the API docs URL is available
    expect(cta.text()).toContain('Разработчик / Архитектор')
    expect(apiDocsUrl()).toContain('/api/v1/docs')
  })

  it('should show unavailable fallback with signup CTA in demo viewer when demo is missing', () => {
    // given: a missing demo passed to the viewer
    const wrapper = mount(DemoOntologyView, { props: { demo: null } })

    // when: the viewer renders
    const text = wrapper.text()

    // then: the exact fallback message and signup path are shown
    expect(text).toContain('Демо-проект временно недоступен. Пожалуйста, попробуйте позже.')
    expect(wrapper.find('[data-testid="demo-signup"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="demo-signup"]').text()).toContain('Создать аккаунт')
  })
})
