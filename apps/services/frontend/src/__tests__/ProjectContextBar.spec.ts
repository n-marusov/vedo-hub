// Validates: REQ-FR-ui.experience.gui-implementation
import ProjectContextBar from '@/components/layout/ProjectContextBar.vue'
import { Folder } from '@lucide/vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

describe('ProjectContextBar', () => {
  it('should render a named region only when an aria-label is provided', async () => {
    const wrapper = mount(ProjectContextBar, {
      props: { items: [{ text: 'Project', primary: true }] }
    })
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-label')).toBeUndefined()

    await wrapper.setProps({ ariaLabel: 'Project context' })
    expect(wrapper.attributes('role')).toBe('region')
    expect(wrapper.attributes('aria-label')).toBe('Project context')
  })

  it('should render item text, badges, icons, hints and testids', () => {
    const wrapper = mount(ProjectContextBar, {
      props: {
        items: [
          { icon: Folder, text: 'Ontology', testid: 'context-project' },
          { badge: 'main', primary: true, testid: 'context-branch' }
        ],
        hint: 'Read-only context',
        hintIcon: Folder
      }
    })
    expect(wrapper.get('[data-testid="context-project"]').text()).toBe('Ontology')
    expect(wrapper.get('[data-testid="context-branch"]').text()).toBe('main')
    expect(wrapper.findAll('.context-bar__icon')).toHaveLength(2)
    expect(wrapper.get('.context-bar__hint').text()).toBe('Read-only context')
  })
})
