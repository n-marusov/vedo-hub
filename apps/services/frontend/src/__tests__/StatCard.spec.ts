// Validates: REQ-FR-ui.experience.gui-implementation
import StatCard from '@/components/ui-kit/StatCard.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

describe('StatCard', () => {
  it('should render the label and value as a non-interactive metric', () => {
    const wrapper = mount(StatCard, {
      props: { label: 'Classes', value: 42 }
    })
    expect(wrapper.get('.ui-stat-card__label').text()).toBe('Classes')
    expect(wrapper.get('.ui-stat-card__value').text()).toBe('42')
    expect(wrapper.find('.ui-stat-card__sub').exists()).toBe(false)
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('tabindex')).toBeUndefined()
  })

  it('should display a placeholder string value', () => {
    const wrapper = mount(StatCard, {
      props: { label: 'Properties', value: '—' }
    })
    expect(wrapper.get('.ui-stat-card__value').text()).toBe('—')
  })

  it('should render an optional trend subtitle', () => {
    const wrapper = mount(StatCard, {
      props: { label: 'Classes', value: 42, sub: '+3 this week' }
    })
    expect(wrapper.get('.ui-stat-card__sub').text()).toBe('+3 this week')
  })
})
