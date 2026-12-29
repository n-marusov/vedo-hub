// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-ui.usability.style-unification
// Validates: REQ-NFR-ui.usability.design-system-consistency
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ClassTree from '@/components/organisms/ClassTree.vue'
import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const nodes = [
  {
    id: 'owl:Thing',
    label: 'owl:Thing',
    expanded: true,
    childrenCount: 1,
    children: [
      {
        id: 'Person',
        label: 'Person',
        expanded: true,
        childrenCount: 1,
        children: [
          {
            id: 'Employee',
            label: 'Employee',
            expanded: true,
            childrenCount: 1,
            children: [
              {
                id: 'Manager',
                label: 'Manager',
                childrenCount: 0
              }
            ]
          }
        ]
      }
    ]
  }
]

describe('ClassTree classic TreeView accessibility', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('should render recursive treeitems without bullet glyphs when nested classes exist', () => {
    // given/when: tree with four nested levels mounts
    const wrapper = mountWithProviders(ClassTree, {
      props: { nodes, ontologyId: 'ont-1', selectedId: 'Person' }
    })
    // then: arbitrary depth renders with ARIA levels and no bullet glyphs
    const items = wrapper.findAll('[role="treeitem"]')
    expect(items).toHaveLength(4)
    expect(items.map((item) => item.attributes('aria-level'))).toEqual(['1', '2', '3', '4'])
    expect(wrapper.findAll('[role="group"]').length).toBeGreaterThanOrEqual(3)
    expect(wrapper.text()).not.toContain('◆')
    expect(wrapper.text()).not.toContain('▶')
    expect(wrapper.text()).not.toContain('▼')
  })

  it('should render Lucide chevrons for expandable rows and an indent spacer for leaves', () => {
    // given/when: tree mounts
    const wrapper = mountWithProviders(ClassTree, { props: { nodes, ontologyId: 'ont-1' } })
    // then: expandable rows have icon toggles, leaf rows have no bullet marker
    const toggle = wrapper.get('.class-tree__toggle')
    expect(toggle.find('svg').exists()).toBe(true)
    expect(toggle.attributes('aria-label')).toBeTruthy()
    expect(wrapper.findAll('.class-tree__indent').length).toBeGreaterThanOrEqual(1)
    expect(wrapper.findAll('.class-tree__node-icon')).toHaveLength(4)
    expect(wrapper.find('.class-tree__icon').exists()).toBe(false)
  })

  it('should keep the leaf spacer compact so leaf icons sit next to the branch guide', () => {
    // given/when: tree mounts with an expandable root and a nested leaf
    const wrapper = mountWithProviders(ClassTree, { props: { nodes, ontologyId: 'ont-1' } })
    const leaf = wrapper.get('[role="treeitem"][aria-level="4"]')
    const leafRow = leaf.get('.class-tree__row')
    // then: the leaf has no toggle slot and its icon immediately follows the compact spacer
    expect(leaf.find('.class-tree__toggle').exists()).toBe(false)
    expect(leafRow.find('.class-tree__indent').exists()).toBe(true)
    expect(leafRow.element.children[0]?.classList.contains('class-tree__indent')).toBe(true)
    expect(leafRow.element.children[1]?.classList.contains('class-tree__node-icon')).toBe(true)
    // then: expandable rows keep their toggle before the icon
    const expandableRow = wrapper.get('[role="treeitem"][aria-level="1"] > .class-tree__row')
    expect(expandableRow.element.children[0]?.classList.contains('class-tree__toggle')).toBe(true)
    expect(expandableRow.element.children[1]?.classList.contains('class-tree__node-icon')).toBe(
      true
    )
  })

  it('should keep treeitem semantics and roving tabindex on the same focusable row', () => {
    // given/when: Person is selected
    const wrapper = mountWithProviders(ClassTree, {
      props: { nodes, ontologyId: 'ont-1', selectedId: 'Person' }
    })
    // then: the selected row is aria-selected and the only tab stop
    const selected = wrapper.get('[role="treeitem"][aria-selected="true"]')
    expect(selected.text()).toContain('Person')
    expect(selected.attributes('tabindex')).toBe('0')
    expect(selected.attributes('aria-expanded')).toBe('true')
    expect(selected.get('.class-tree__row').classes()).toContain('class-tree__row--selected')
    expect(selected.get('.class-tree__row').attributes('data-selected')).toBe('true')
    const other = wrapper.get('[role="treeitem"][aria-level="1"]')
    expect(other.attributes('tabindex')).toBe('-1')
  })

  it('should move focus with Arrow keys, Home, End and select with Enter or Space when focused', async () => {
    // given: tree attached to document with first row focused
    const wrapper = mountWithProviders(ClassTree, {
      props: { nodes, ontologyId: 'ont-1' },
      attachTo: document.body
    })
    await nextTick()
    const rows = wrapper.findAll('[role="treeitem"]')
    const first = rows[0]
    ;(first.element as HTMLElement).focus()
    expect(document.activeElement).toBe(first.element)

    // when: ArrowDown moves to the next visible row
    await first.trigger('keydown', { key: 'ArrowDown' })
    expect(document.activeElement?.textContent).toContain('Person')

    // when: End jumps to the last row and Home returns to first
    await wrapper.get('[role="treeitem"]:focus').trigger('keydown', { key: 'End' })
    expect(document.activeElement?.textContent).toContain('Manager')
    await wrapper.get('[role="treeitem"]:focus').trigger('keydown', { key: 'Home' })
    expect(document.activeElement?.textContent).toContain('owl:Thing')

    // when: ArrowRight enters the expanded child and Enter selects it
    await wrapper.get('[role="treeitem"]:focus').trigger('keydown', { key: 'ArrowRight' })
    await wrapper.get('[role="treeitem"]:focus').trigger('keydown', { key: 'Enter' })
    // then: selection is emitted for the focused child node
    const emitted = wrapper.emitted('select')
    expect(emitted?.[emitted.length - 1]?.[0]).toMatchObject({ id: 'Person' })
    wrapper.unmount()
  })

  it('should expose class panel toolbar actions and emit create-class when create is clicked', async () => {
    // given/when: tree toolbar mounts
    const wrapper = mountWithProviders(ClassTree, { props: { nodes, ontologyId: 'ont-1' } })
    const toolbar = wrapper.get('[role="toolbar"]')
    expect(toolbar.attributes('aria-label')).toBeTruthy()
    // then: all ArchiGraph.MIR class panel actions are present with accessible names
    for (const id of [
      'workspace-create-class',
      'class-tree-favorites',
      'class-tree-view-toggle',
      'class-tree-expand-toggle'
    ]) {
      expect(wrapper.find(`[data-testid="${id}"]`).exists()).toBe(true)
    }
    expect(wrapper.find('[data-testid="class-tree-expand-all"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="class-tree-collapse-all"]').exists()).toBe(false)
    // when: create is clicked
    await wrapper.get('[data-testid="workspace-create-class"]').trigger('click')
    // then: create-class is emitted
    expect(wrapper.emitted('create-class')).toBeTruthy()
  })

  it('should filter to favorite classes and their ancestors when favorites filter is active', async () => {
    // given: Manager is marked as favorite
    const wrapper = mountWithProviders(ClassTree, { props: { nodes, ontologyId: 'ont-1' } })
    await wrapper.get('[data-testid="class-tree-favorite-Manager"]').trigger('click')
    // when: favorites filter is enabled
    const favorites = wrapper.get('[data-testid="class-tree-favorites"]')
    expect(favorites.attributes('aria-pressed')).toBe('false')
    expect(favorites.classes()).not.toContain('icon-btn--pressed')
    await favorites.trigger('click')
    // then: ancestors and favorite remain visible
    expect(favorites.attributes('aria-pressed')).toBe('true')
    expect(favorites.classes()).toContain('icon-btn--pressed')
    expect(wrapper.text()).toContain('Manager')
    expect(wrapper.text()).toContain('Employee')
    expect(wrapper.text()).toContain('Person')
    expect(wrapper.text()).toContain('owl:Thing')
    expect(JSON.parse(localStorage.getItem('vedo.classTree.favorites.ont-1') ?? '[]')).toContain(
      'Manager'
    )
  })

  it('should switch to a flat list mode and expand/collapse all when toolbar actions are used', async () => {
    // given: tree with collapsed branches
    const collapsed = [
      {
        ...nodes[0],
        expanded: false,
        children: [{ ...nodes[0].children[0], expanded: false, children: [] }]
      }
    ]
    const wrapper = mountWithProviders(ClassTree, {
      props: { nodes: collapsed, ontologyId: 'ont-1' }
    })
    // when: view toggle is clicked
    await wrapper.get('[data-testid="class-tree-view-toggle"]').trigger('click')
    // then: flat list mode renders with options instead of treeitems
    expect(wrapper.find('.class-tree__flat').exists()).toBe(true)
    expect(wrapper.find('[role="listbox"]').exists()).toBe(true)
    await wrapper.get('[data-testid="class-tree-view-toggle"]').trigger('click')

    const expandToggle = wrapper.get('[data-testid="class-tree-expand-toggle"]')
    // when: expand toggle is clicked
    expect(expandToggle.attributes('aria-label')).toBe('Expand all')
    await expandToggle.trigger('click')
    // then: nested rows become visible and the control switches to collapse
    expect(wrapper.text()).toContain('Person')
    expect(expandToggle.attributes('aria-label')).toBe('Collapse all')
    // when: the same toggle is clicked again
    await expandToggle.trigger('click')
    // then: children are hidden again and the control switches back
    expect(wrapper.text()).not.toContain('Person')
    expect(expandToggle.attributes('aria-label')).toBe('Expand all')
  })
})
