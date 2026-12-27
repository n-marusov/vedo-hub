// @m4 — ValidationPage vitest spec (RED phase for Block В)
// Validates: REQ-USR.UI.gui-implementation
// After GREEN (Task 4.4): page should run SHACL validation via RUN_VALIDATION_MUTATION and display results

import {
  describePage,
  mountWithProviders,
  resetMockResults,
  setMockOperationResult,
  waitForQuery
} from '@/__tests__/setup/mock-providers'
import { afterEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('vue-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue-router')>()
  return {
    ...actual,
    useRoute: () => ({ params: { id: 'ont-1' }, query: {} })
  }
})

vi.mock('@/api/validation', () => ({
  runValidation: vi.fn(),
  getValidationHistory: vi.fn().mockResolvedValue([])
}))

describePage('ValidationPage', () => {
  afterEach(() => {
    resetMockResults()
    vi.clearAllMocks()
  })

  it('should render validation page layout', async () => {
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.validation-page').exists()).toBe(true)
  })

  it('should show a single Run validation action in the empty state', async () => {
    // given/when: no validation history exists yet
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()

    // then: the header action is the only primary CTA (KI-068)
    expect(wrapper.findAll('.run-btn').length).toBe(1)
  })

  it('should show the last validation date from history instead of Never', async () => {
    // given: a previous validation run exists
    const { getValidationHistory } = await import('@/api/validation')
    vi.mocked(getValidationHistory).mockResolvedValue([
      {
        id: 'h1',
        status: 'passed',
        blockingCount: 0,
        warningCount: 0,
        createdAt: '2026-12-25T07:17:00Z'
      }
    ])
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()

    // then: the context banner reports the stored validation timestamp
    const banner = wrapper.get('.validation-context').text()
    expect(banner).not.toContain('Never')
    expect(banner).toContain('2026')
  })

  it('should show Run validation button', async () => {
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.run-btn').exists()).toBe(true)
  })

  it('should run validation when Run button is clicked', async () => {
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    const runBtn = wrapper.find('.run-btn')
    await runBtn.trigger('click')
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.validation-page').exists()).toBe(true)
  })

  it('should display validation results after running', async () => {
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    await wrapper.find('.run-btn').trigger('click')
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.validation-card').exists()).toBe(true)
  })

  it('should show context banner with ontology name', async () => {
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.validation-context').exists()).toBe(true)
  })

  it('should show current version context branch in the context banner', async () => {
    // given: version context is on a feature branch
    const { useVersionContext } = await import('@/composables/useVersionContext')
    useVersionContext().setContext('ont-1', 'feature/review', 'abc1234')
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()

    // then: branch badge reflects context instead of hardcoded main
    expect(wrapper.get('[data-testid="validation-branch"]').text()).toBe('feature/review')
    useVersionContext().reset()
  })

  it('should not crash when validation mutation fails', async () => {
    setMockOperationResult('RunValidation', null, new Error('Validation service unavailable'))
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()
    const runBtn = wrapper.find('.run-btn')
    await runBtn.trigger('click')
    await waitForQuery()
    await nextTick()
    // Component should render without crashing on mutation failure
    expect(wrapper.find('.validation-page').exists()).toBe(true)
  })

  it('should show an inline error and retry the request when validation fails', async () => {
    // given: the validation API fails on the first call and succeeds on retry
    const { runValidation } = await import('@/api/validation')
    vi.mocked(runValidation)
      .mockRejectedValueOnce(new Error('Validation service unavailable'))
      .mockResolvedValueOnce({
        status: 'passed',
        violations: [],
        validatedAt: '2026-12-24T00:00:00Z'
      })
    const ValidationPage = (await import('@/pages/ValidationPage.vue')).default
    const wrapper = mountWithProviders(ValidationPage)
    await waitForQuery()
    await nextTick()

    // when: the run button is clicked
    await wrapper.get('.run-btn').trigger('click')
    await waitForQuery()
    await nextTick()

    // then: an explicit error alert with Retry appears
    expect(wrapper.find('[data-testid="validation-error"]').exists()).toBe(true)

    // when: Retry is activated
    await wrapper.get('[data-testid="validation-error"] button').trigger('click')
    await waitForQuery()
    await nextTick()

    // then: the request is retried and the error clears
    expect(runValidation).toHaveBeenCalledTimes(2)
    expect(wrapper.find('[data-testid="validation-error"]').exists()).toBe(false)
  })
})
