// Validates: REQ-NFR-ui.usability.error-feedback
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: ADR-DES.UI.navigation-state-strategy
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import RouteErrorBoundary from '@/components/layout/RouteErrorBoundary.vue'
import RouteProgress from '@/components/layout/RouteProgress.vue'
import {
  failRouteNavigation,
  finishRouteNavigation,
  resetRouteProgressForTests,
  startRouteNavigation
} from '@/router/progress'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick } from 'vue'

const BrokenPage = defineComponent({
  name: 'BrokenPage',
  setup() {
    throw new Error('render failure')
  },
  template: '<div>never rendered</div>'
})

describe('Route resilience', () => {
  afterEach(() => {
    resetRouteProgressForTests()
  })

  it('should contain page render error without blanking the shell', async () => {
    const Wrapper = defineComponent({
      components: { RouteErrorBoundary, BrokenPage },
      template: '<RouteErrorBoundary><BrokenPage /></RouteErrorBoundary>'
    })
    const wrapper = mountWithProviders(Wrapper, { route: '/metrics' })
    await nextTick()

    expect(wrapper.find('[data-testid="layout-route-error-boundary"]').exists()).toBe(true)
    expect(wrapper.find('.error-state').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should expose navigation busy state during lazy route load', async () => {
    startRouteNavigation()
    const wrapper = mountWithProviders(RouteProgress)
    await nextTick()

    const status = wrapper.find('[data-testid="layout-route-progress"]')
    expect(status.attributes('aria-busy')).toBe('true')
    expect(status.classes()).toContain('route-progress--busy')

    finishRouteNavigation()
    await nextTick()
    expect(wrapper.find('[data-testid="layout-route-progress"]').attributes('aria-busy')).toBe(
      'false'
    )
    wrapper.unmount()
  })

  it('should show retry state when a lazy route chunk fails to load', async () => {
    failRouteNavigation('metrics', 'ChunkLoadError')
    const Wrapper = defineComponent({
      components: { RouteErrorBoundary },
      template: '<RouteErrorBoundary><div class="page-content">ok</div></RouteErrorBoundary>'
    })
    const wrapper = mountWithProviders(Wrapper, { route: '/metrics' })
    await nextTick()

    expect(wrapper.find('[data-testid="layout-route-error-boundary"]').exists()).toBe(true)
    expect(wrapper.find('.page-content').exists()).toBe(false)
    const retry = wrapper.find('.error-state__retry')
    expect(retry.exists()).toBe(true)
    expect(retry.text()).toBe('Retry')
    wrapper.unmount()
  })
})
