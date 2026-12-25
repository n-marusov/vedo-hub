import { mountWithProviders } from '@/__tests__/setup/mock-providers'
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-FR-ui.experience.gui-implementation
import HelpPage from '@/pages/HelpPage.vue'
import router from '@/router'
import { describe, expect, it } from 'vitest'

describe('Help and metrics routes', () => {
  it('should resolve /help to a real help route when navigated', () => {
    // given/when: the router resolves the sidebar help destination
    const resolved = router.resolve('/help')

    // then: it maps to a real route, never the catch-all 404
    expect(resolved.name).toBe('help')
    expect(resolved.name).not.toBe('not-found')
  })

  it('should resolve /metrics to the SPA metrics page when requested', () => {
    // given/when: the router resolves the /metrics SPA path
    const resolved = router.resolve('/metrics')

    // then: it maps to MetricsPage rather than a Prometheus text endpoint
    expect(resolved.name).toBe('metrics')
  })

  it('should render guide links and shortcuts on the help page', () => {
    // given: the help page is mounted
    const wrapper = mountWithProviders(HelpPage)

    // when/then: both Antora guide links and keyboard shortcuts are present
    const links = wrapper.findAll('a.help-link')
    expect(links.length).toBe(2)
    expect(links[0].attributes('href')).toBe('/api/v1/documentation/user-guide/')
    expect(links[1].attributes('href')).toBe('/api/v1/documentation/developer-guide/')
    expect(wrapper.find('.help-shortcuts').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should use VEDO_DOCS_URL for the Antora guide links when configured', () => {
    // given: an external documentation base URL in the runtime config
    const previous = window.__VEDO_CONFIG__
    window.__VEDO_CONFIG__ = { DOCS_URL: 'https://docs.example.test/' }

    // when: the help page is mounted
    const wrapper = mountWithProviders(HelpPage)

    // then: guide links point at the configured base without a double slash
    const links = wrapper.findAll('a.help-link')
    expect(links[0].attributes('href')).toBe('https://docs.example.test/user-guide/')
    expect(links[1].attributes('href')).toBe('https://docs.example.test/developer-guide/')

    wrapper.unmount()
    window.__VEDO_CONFIG__ = previous
  })
})
