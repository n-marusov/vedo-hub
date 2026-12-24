// Validates: REQ-FR-ui.experience.merge-request-checks
// Validates: REQ-FR-api.contract.validation-pr
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ChecksList from '@/components/organisms/ChecksList.vue'
import { describe, expect, it } from 'vitest'

const checks = [
  {
    id: 'check-pass',
    name: 'SHACL validation',
    status: 'passed' as const,
    blocking: true,
    message: 'All rules passed',
    detailsUrl: '/project/ont-1/validation'
  },
  {
    id: 'check-fail',
    name: 'Blocking rule',
    status: 'failed' as const,
    blocking: true,
    message: 'Missing label'
  },
  {
    id: 'check-warn',
    name: 'Style',
    status: 'warning' as const,
    blocking: false,
    message: '2 warnings'
  }
]

function mountChecks(overrides: Record<string, unknown> = {}) {
  return mountWithProviders(ChecksList, {
    props: {
      checks,
      loading: false,
      error: null,
      busy: false,
      validationUrl: '/project/ont-1/validation',
      history: [],
      ...overrides
    }
  })
}

describe('ChecksList', () => {
  it('should render pass, fail, and warning statuses with icon and text', () => {
    // given/when: mixed checks render
    const wrapper = mountChecks()

    // then: counts and status labels are readable
    expect(wrapper.get('[data-testid="checks-summary"]').text()).toContain('1 passed')
    expect(wrapper.get('[data-testid="checks-summary"]').text()).toContain('1 failed')
    expect(wrapper.get('[data-testid="checks-summary"]').text()).toContain('1 warnings')
    expect(wrapper.get('[data-testid="mr-check-check-pass"]').text()).toContain('passed')
    expect(wrapper.get('[data-testid="mr-check-check-fail"]').text()).toContain('failed')
    expect(wrapper.get('[data-testid="mr-check-check-warn"]').text()).toContain('warning')
  })

  it('should announce blocking failures and expose validation details link', () => {
    // given/when: blocking failure exists
    const wrapper = mountChecks()

    // then: blocking note and details link are present
    expect(wrapper.find('[data-testid="checks-blocking-note"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="checks-details-link"]').attributes('to')).toBe(
      '/project/ont-1/validation'
    )
  })

  it('should not block on warnings alone', () => {
    // given: only warnings and passed checks
    const wrapper = mountChecks({
      checks: checks.filter((check) => check.id !== 'check-fail')
    })

    // then: warning note says warnings do not block
    expect(wrapper.find('[data-testid="checks-blocking-note"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="checks-warning-note"]').exists()).toBe(true)
  })

  it('should emit rerun when rerun button is clicked', async () => {
    // given: checks list is rendered
    const wrapper = mountChecks()

    // when: rerun is clicked
    await wrapper.get('[data-testid="mr-rerun-checks"]').trigger('click')

    // then: rerun event is emitted
    expect(wrapper.emitted('rerun')).toBeTruthy()
  })

  it('should render loading, error, empty, and history states', () => {
    // given/then: loading
    expect(mountChecks({ loading: true }).text()).toContain('Loading checks')
    // given/then: error
    expect(mountChecks({ error: 'Checks failed' }).text()).toContain('Checks failed')
    // given/then: empty
    expect(mountChecks({ checks: [] }).find('[data-testid="checks-empty"]').exists()).toBe(true)
    // given/then: history
    const wrapper = mountChecks({
      history: [
        {
          id: 'h1',
          status: 'failed',
          blockingCount: 1,
          warningCount: 0,
          createdAt: '2026-12-22T00:00:00Z'
        }
      ]
    })
    expect(wrapper.find('[data-testid="checks-history"]').exists()).toBe(true)
  })
})
