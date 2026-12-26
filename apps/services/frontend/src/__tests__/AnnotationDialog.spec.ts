// @m4 — AnnotationDialog vitest spec (real annotation API)
// Validates: REQ-USR.UI.gui-implementation
// Validates: US-editor.annotations.add-label
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import AnnotationDialog from '@/components/ontology/AnnotationDialog.vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const { createAnnotationMock } = vi.hoisted(() => ({ createAnnotationMock: vi.fn() }))
vi.mock('@/api/annotations', () => ({ createAnnotation: createAnnotationMock }))

const TeleportStub = { template: '<div><slot /></div>' }

function mountDialog(props: Record<string, unknown> = {}) {
  return mountWithProviders(AnnotationDialog, {
    props: { open: true, ontologyId: 'ont-1', targetId: 'Person', ...props },
    global: { stubs: { Teleport: TeleportStub } }
  })
}

describe('AnnotationDialog', () => {
  beforeEach(() => {
    createAnnotationMock.mockReset()
    createAnnotationMock.mockResolvedValue({
      targetId: 'Person',
      propertyIri: 'rdfs:label',
      value: 'My Label',
      commitId: 'c1'
    })
  })

  it('should render the selected target entity when open', async () => {
    const wrapper = mountDialog()
    await waitForQuery()
    await nextTick()
    expect(wrapper.find('.dialog-overlay').exists()).toBe(true)
    expect(wrapper.get('[data-testid="dialog-annotation-target"]').text()).toContain('Person')
    expect(wrapper.find('.form-select').exists()).toBe(true)
    expect(wrapper.findAll('.form-input').length).toBeGreaterThanOrEqual(1)
  })

  it('should call the real annotation API and emit saved on successful save', async () => {
    const wrapper = mountDialog({ refName: 'main' })
    await nextTick()
    await wrapper.find('.form-select').setValue('rdfs:label')
    await wrapper.findAll('.form-input')[0]?.setValue('My Label')
    await wrapper.get('[data-testid="dialog-annotation-submit"]').trigger('click')
    await nextTick()
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(createAnnotationMock).toHaveBeenCalledWith({
      ontologyId: 'ont-1',
      targetId: 'Person',
      propertyIri: 'rdfs:label',
      value: 'My Label',
      ref: 'main'
    })
    expect(wrapper.emitted('saved')).toBeTruthy()
  })

  it('should validate missing property/value without calling the API', async () => {
    const wrapper = mountDialog()
    await nextTick()
    await wrapper.get('[data-testid="dialog-annotation-submit"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="dialog-annotation-error"]').exists()).toBe(true)
    expect(createAnnotationMock).not.toHaveBeenCalled()
  })

  it('should show mapped error when target is missing', async () => {
    const wrapper = mountDialog({ targetId: '' })
    await nextTick()
    await wrapper.find('.form-select').setValue('rdfs:label')
    await wrapper.findAll('.form-input')[0]?.setValue('My Label')
    await wrapper.get('[data-testid="dialog-annotation-submit"]').trigger('click')
    await nextTick()
    expect(wrapper.find('[data-testid="dialog-annotation-error"]').exists()).toBe(true)
    expect(createAnnotationMock).not.toHaveBeenCalled()
  })

  it('should emit close on cancel', async () => {
    const wrapper = mountDialog()
    await nextTick()
    await wrapper.get('[data-testid="dialog-annotation-cancel"]').trigger('click')
    expect(wrapper.emitted('close')).toBeTruthy()
  })
})
