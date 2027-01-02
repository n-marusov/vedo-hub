// Validates: REQ-FR-ui.experience.external-llm-consent
import NlQueryOptInDialog from '@/components/organisms/NlQueryOptInDialog.vue'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

describe('NlQueryOptInDialog', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('should keep allow disabled until the confirmation checkbox is checked', async () => {
    // given: an open consent dialog for an external provider
    mount(NlQueryOptInDialog, {
      props: { open: true, ontologyName: 'Atlas', visibility: 'public', providerName: 'openai' },
      attachTo: document.body
    })
    await nextTick()

    // when: the dialog is rendered without checking the confirmation
    const allow = document.body.querySelector(
      '[data-testid="nl-query-opt-in-allow"]'
    ) as HTMLButtonElement
    const checkbox = document.body.querySelector(
      '[data-testid="nl-query-opt-in-checkbox"]'
    ) as HTMLInputElement
    expect(allow).toBeTruthy()
    expect(allow.disabled).toBe(true)

    // then: checking the box enables Allow
    checkbox.checked = true
    checkbox.dispatchEvent(new Event('change'))
    await nextTick()
    expect(allow.disabled).toBe(false)
  })
})
