// Validates: REQ-FR-ui.experience.gui-implementation
import Panel from '@/components/ui-kit/Panel.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

describe('Panel', () => {
  it('should render title and default body', () => {
    const wrapper = mount(Panel, {
      props: { title: 'Validation' },
      slots: { default: '<p>Panel content</p>' }
    })
    expect(wrapper.get('.ui-panel__header').text()).toContain('Validation')
    expect(wrapper.get('.ui-panel__body').text()).toContain('Panel content')
  })

  it('should render header and actions slots without duplicating the title', () => {
    const wrapper = mount(Panel, {
      props: { title: 'Ignored when header slot is present' },
      slots: {
        header: '<h2 class="custom-heading">Custom</h2>',
        actions: '<button>Act</button>'
      }
    })
    expect(wrapper.find('.ui-panel__title').exists()).toBe(false)
    expect(wrapper.get('.custom-heading').text()).toBe('Custom')
    expect(wrapper.get('.ui-panel__actions').text()).toBe('Act')
  })

  it('should omit header chrome when no header content exists and support flush bodies', () => {
    const wrapper = mount(Panel, {
      props: { flush: true },
      slots: { default: '<span>Body</span>' }
    })
    expect(wrapper.find('.ui-panel__header').exists()).toBe(false)
    expect(wrapper.get('.ui-panel__body').classes()).toContain('ui-panel__body--flush')
  })
})
