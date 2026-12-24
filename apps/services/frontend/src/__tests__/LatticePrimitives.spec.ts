// Validates: REQ-FR-ui.experience.gui-implementation
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
import BrandLogo from '@/components/brand/BrandLogo.vue'
import DataTable from '@/components/ui-kit/DataTable.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import StatusBadge from '@/components/ui-kit/StatusBadge.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

describe('BrandLogo', () => {
  it('should expose an accessible name when rendered standalone', () => {
    const wrapper = mount(BrandLogo, { props: { size: 32 } })
    expect(wrapper.attributes('role')).toBe('img')
    expect(wrapper.attributes('aria-label')).toBe('VEDO Core')
    expect(wrapper.attributes('aria-hidden')).toBeUndefined()
  })

  it('should be hidden from assistive tech when paired with visible brand text', () => {
    const wrapper = mount(BrandLogo, { props: { decorative: true } })
    expect(wrapper.attributes('aria-hidden')).toBe('true')
    expect(wrapper.attributes('role')).toBeUndefined()
    expect(wrapper.attributes('aria-label')).toBeUndefined()
  })

  it('should render a transparent vector mark for light and dark variants', () => {
    const wrapper = mount(BrandLogo, { props: { variant: 'light' } })
    expect(wrapper.find('path').exists()).toBe(true)
    expect(wrapper.classes()).toContain('brand-logo--light')
    expect(wrapper.attributes('style')).toBeUndefined()
  })
})

describe('StatusBadge', () => {
  it('should convey status with text and icon in addition to color', () => {
    const wrapper = mount(StatusBadge, {
      props: { label: 'Failed', tone: 'error' }
    })
    expect(wrapper.text()).toContain('Failed')
    expect(wrapper.find('svg').exists()).toBe(true)
    expect(wrapper.classes()).toContain('status-badge--error')
  })
})

describe('DataTable', () => {
  const columns = [
    { key: 'name', label: 'Name', sortable: true },
    { key: 'stars', label: 'Stars' }
  ]
  const rows = [{ id: '1', name: 'Alpha', stars: 3 }]

  it('should emit sort with next direction when a sortable header is activated', async () => {
    const wrapper = mount(DataTable, {
      props: {
        columns,
        rows,
        rowKey: 'id',
        tableName: 'projects',
        sortField: 'name',
        sortDirection: 'ascending'
      }
    })
    await wrapper.get('th button').trigger('click')
    expect(wrapper.emitted('sort')?.[0]).toEqual(['name', 'descending'])
  })

  it('should emit row activation when a focusable row is activated by keyboard', async () => {
    const wrapper = mount(DataTable, {
      props: {
        columns,
        rows,
        rowKey: 'id',
        onRowActivate: () => undefined
      }
    })
    const row = wrapper.get('tbody tr')
    expect(row.attributes('tabindex')).toBe('0')
    await row.trigger('keydown', { key: 'Enter' })
    expect(wrapper.emitted('rowActivate')?.[0]?.[0]).toEqual(rows[0])
  })

  it('should render an alert with retry when loading fails', async () => {
    const wrapper = mount(DataTable, {
      props: { columns, rows: [], error: 'Server error', retryLabel: 'Retry' }
    })
    expect(wrapper.get('[role="alert"]').text()).toContain('Server error')
    await wrapper.get('button').trigger('click')
    expect(wrapper.emitted('retry')).toHaveLength(1)
  })
})

describe('Dialog', () => {
  it('should close on Escape and return focus to the opener', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    const wrapper = mount(Dialog, {
      props: { open: false, title: 'Confirm deletion' },
      global: { stubs: { teleport: true } },
      attachTo: document.body
    })
    await wrapper.setProps({ open: true })
    await nextTick()
    await nextTick()
    expect(document.activeElement).not.toBe(opener)
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toHaveLength(1)
    await wrapper.setProps({ open: false })
    expect(document.activeElement).toBe(opener)
    wrapper.unmount()
    opener.remove()
  })

  it('should expose dialog title and description ids for assistive tech', () => {
    const wrapper = mount(Dialog, {
      props: {
        open: true,
        title: 'Publish snapshot',
        description: 'Creates an immutable release.',
        modal: true
      },
      global: { stubs: { teleport: true } }
    })
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(dialog.attributes('aria-labelledby')).toBeTruthy()
    expect(dialog.attributes('aria-describedby')).toBeTruthy()
  })
})

describe('Tab', () => {
  it('should move selection with ArrowRight when tabs are focused', async () => {
    const wrapper = mount(Tab, {
      props: {
        modelValue: 'one',
        label: 'Sections',
        tabs: [
          { value: 'one', label: 'One' },
          { value: 'two', label: 'Two' }
        ]
      }
    })
    await wrapper.get('[role="tab"]').trigger('keydown', { key: 'ArrowRight' })
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual(['two'])
  })
})
