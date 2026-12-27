// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-ui.usability.style-unification
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import OntologyToolbar from '@/components/organisms/OntologyToolbar.vue'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const baseProps = {
  ontologyId: 'ont-1',
  ontologyName: 'Test Ontology',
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
  it('should expose aria-expanded and active styling on the AI trigger when the panel is open', async () => {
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

  it('should toggle fullscreen and expose enter/exit labels when fullscreen changes', async () => {
    // given/when: toolbar mounts in normal mode
    const wrapper = mountWithProviders(OntologyToolbar, {
      props: { ...baseProps, fullscreen: false },
      global
    })
    const toggle = wrapper.get('[data-testid="workspace-fullscreen-toggle"]')
    // then: button is unpressed with enter label
    expect(toggle.attributes('aria-pressed')).toBe('false')
    expect(toggle.attributes('aria-label')).toBe('Fullscreen')
    // when: clicked
    await toggle.trigger('click')
    // then: toggleFullscreen is emitted
    expect(wrapper.emitted('toggleFullscreen')).toBeTruthy()

    // given/when: toolbar mounts in fullscreen mode
    const active = mountWithProviders(OntologyToolbar, {
      props: { ...baseProps, fullscreen: true },
      global
    })
    const activeToggle = active.get('[data-testid="workspace-fullscreen-toggle"]')
    // then: button is pressed with exit label
    expect(activeToggle.attributes('aria-pressed')).toBe('true')
    expect(activeToggle.attributes('aria-label')).toBe('Exit fullscreen')
  })

  it('should expose publish and commit in the overflow menu and emit their actions', async () => {
    // given/when: toolbar mounts
    const wrapper = mountWithProviders(OntologyToolbar, { props: baseProps, global })
    const more = wrapper.get('[data-testid="workspace-more"]')
    // then: inline publish/commit remain present and create dropdown is absent
    expect(wrapper.find('[data-testid="workspace-publish"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-commit"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="workspace-create"]').exists()).toBe(false)
    // when: overflow menu is opened
    await more.trigger('click')
    await nextTick()
    // then: overflow items exist with accessible names
    const publish = wrapper.get('[data-testid="workspace-more-publish"]')
    const commit = wrapper.get('[data-testid="workspace-more-commit"]')
    expect(publish.text()).toBeTruthy()
    expect(commit.text()).toBeTruthy()
    await publish.trigger('click')
    await more.trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="workspace-more-commit"]').trigger('click')
    // then: both actions are emitted
    expect(wrapper.emitted('publish')).toBeTruthy()
    expect(wrapper.emitted('commit')).toBeTruthy()
  })

  it('should use shared link styling for the overview link and omit duplicate ontology name', () => {
    // given/when: toolbar mounts
    const wrapper = mountWithProviders(OntologyToolbar, { props: baseProps, global })
    // then: overview uses shared link class and name is not repeated
    const overview = wrapper.get('[data-testid="workspace-overview-link"]')
    expect(overview.classes().some((c) => c.startsWith('ui-btn') || c === 'ui-link')).toBe(true)
    expect(wrapper.find('.ontology-toolbar__ontology').exists()).toBe(false)
  })
})
