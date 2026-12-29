// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.style-unification
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import OntologyToolbar from '@/components/organisms/OntologyToolbar.vue'
import { describe, expect, it } from 'vitest'

const baseProps = {
  refs: [],
  currentRef: 'main',
  workingBranch: 'main'
}

const global = {
  stubs: {
    RevisionContextSwitcher: { template: '<div class="revision-stub" />' }
  }
}

describe('OntologyToolbar', () => {
  it('should render only the branch, AI import and commit actions in the top toolbar', () => {
    // given/when: toolbar mounts
    const wrapper = mountWithProviders(OntologyToolbar, { props: baseProps, global })
    // then: only the three requested controls are present
    expect(wrapper.find('.revision-stub').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-ai-import"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-commit"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-overview-link"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-publish"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-save"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-fullscreen-toggle"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-more"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="workspace-create"]').exists()).toBe(false)
  })

  it('should expose aria-expanded and active styling on the AI trigger when the panel is open', () => {
    // given/when: toolbar renders with AI panel closed
    const closed = mountWithProviders(OntologyToolbar, {
      props: { ...baseProps, aiOpen: false },
      global
    })
    const trigger = closed.get('[data-testid="workspace-ai-import"]')
    // then: trigger reports collapsed state
    expect(trigger.attributes('aria-expanded')).toBe('false')
    expect(trigger.attributes('aria-controls')).toBe('workspace-ai-panel')
    expect(trigger.classes()).not.toContain('ui-btn-active')

    // given/when: toolbar renders with AI panel open
    const open = mountWithProviders(OntologyToolbar, {
      props: { ...baseProps, aiOpen: true },
      global
    })
    // then: trigger reports expanded state and active class
    const activeTrigger = open.get('[data-testid="workspace-ai-import"]')
    expect(activeTrigger.attributes('aria-expanded')).toBe('true')
    expect(activeTrigger.classes()).toContain('ui-btn-active')
  })

  it('should emit toggleAi and commit actions and disable them in read-only mode', async () => {
    // given/when: toolbar mounts on a writable branch
    const wrapper = mountWithProviders(OntologyToolbar, { props: baseProps, global })
    await wrapper.get('[data-testid="workspace-ai-import"]').trigger('click')
    await wrapper.get('[data-testid="workspace-commit"]').trigger('click')
    // then: actions are emitted
    expect(wrapper.emitted('toggleAi')).toBeTruthy()
    expect(wrapper.emitted('commit')).toBeTruthy()

    // given/when: toolbar mounts on a read-only snapshot
    const readonly = mountWithProviders(OntologyToolbar, {
      props: { ...baseProps, isReadOnly: true },
      global
    })
    // then: both mutation entry points are disabled
    expect(readonly.get('[data-testid="workspace-ai-import"]').attributes('disabled')).toBeDefined()
    expect(readonly.get('[data-testid="workspace-commit"]').attributes('disabled')).toBeDefined()
  })
})
