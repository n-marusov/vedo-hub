// Validates: specs/known-issues.md KI-073
// Validates: US-editor.classes.hierarchy-drag-drop
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import ClassTree from '@/components/organisms/ClassTree.vue'
import { describe, expect, it } from 'vitest'

const nodes = [{ id: 'Dog', label: 'Dog', expanded: false }]

describe('ClassTree move feedback', () => {
  it('should render pending move status when move is in progress', () => {
    const wrapper = mountWithProviders(ClassTree, {
      props: {
        nodes,
        moveStatus: { state: 'pending', message: 'Moving class Dog...' }
      }
    })
    const status = wrapper.get('[data-testid="organism-class-tree-move-status"]')
    expect(status.attributes('data-state')).toBe('pending')
    expect(status.text()).toContain('Moving class Dog')
  })

  it('should render error move status with alert role when move fails', () => {
    const wrapper = mountWithProviders(ClassTree, {
      props: {
        nodes,
        moveStatus: { state: 'error', message: 'Move rejected: cycle' }
      }
    })
    const status = wrapper.get('[data-testid="organism-class-tree-move-status"]')
    expect(status.attributes('data-state')).toBe('error')
    expect(status.attributes('role')).toBe('alert')
    expect(status.text()).toContain('cycle')
  })

  it('should render success move status when move persists', () => {
    const wrapper = mountWithProviders(ClassTree, {
      props: {
        nodes,
        moveStatus: { state: 'success', message: 'Class Dog moved: Animal' }
      }
    })
    const status = wrapper.get('[data-testid="organism-class-tree-move-status"]')
    expect(status.attributes('data-state')).toBe('success')
    expect(status.attributes('role')).toBe('status')
  })
})
