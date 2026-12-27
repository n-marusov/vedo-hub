// Validates: US-editor.classes.edit
// Validates: US-editor.classes.delete
// Validates: US-abox.individuals.edit-property-values
// Validates: specs/known-issues.md KI-072
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import PropertyPanel from '@/components/organisms/PropertyPanel.vue'
import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'

const TeleportStub = { template: '<div><slot /></div>' }

const classEntity = {
  id: 'Person',
  label: 'Person',
  type: 'class',
  description: 'A human',
  properties: [{ name: 'label', type: 'string', value: 'Person' }]
}

describe('PropertyPanel', () => {
  it('should edit label/description and emit save when valid', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: classEntity, ontologyId: 'ont-1', currentRef: 'main' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-edit"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-label-input"]').setValue('Human')
    await wrapper
      .get('[data-testid="organism-property-panel-description-input"]')
      .setValue('Updated')
    await wrapper.get('[data-testid="organism-property-panel-save"]').trigger('click')
    expect(wrapper.emitted('save')?.[0]).toEqual([{ label: 'Human', description: 'Updated' }])
  })

  it('should show validation error and not emit when label is empty', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: classEntity, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-edit"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-label-input"]').setValue('   ')
    await wrapper.get('[data-testid="organism-property-panel-save"]').trigger('click')
    expect(wrapper.find('[data-testid="organism-property-panel-validation"]').exists()).toBe(true)
    expect(wrapper.emitted('save')).toBeFalsy()
  })

  it('should require confirmation before emitting delete', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: classEntity, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-delete"]').trigger('click')
    await nextTick()
    expect(wrapper.emitted('delete')).toBeFalsy()
    await wrapper.get('[data-testid="property-panel-delete-confirm-confirm"]').trigger('click')
    expect(wrapper.emitted('delete')).toBeTruthy()
  })

  it('should emit select-property when a class property link is clicked', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: {
        entity: {
          ...classEntity,
          properties: [{ id: 'hasName', name: 'has name', type: 'datatype', value: 'Person' }]
        },
        ontologyId: 'ont-1'
      },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="property-panel-tab-properties"]').trigger('click')
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-property-link"]').trigger('click')
    expect(wrapper.emitted('select-property')?.[0]).toEqual(['hasName'])
  })

  it('should emit annotate when add annotation is clicked', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: classEntity, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="organism-property-panel-add-annotation"]').trigger('click')
    expect(wrapper.emitted('annotate')).toBeTruthy()
  })

  it('should hide edit/delete actions when readonly', async () => {
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: classEntity, readonly: true, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    expect(wrapper.find('[data-testid="organism-property-panel-edit"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="organism-property-panel-delete"]').exists()).toBe(false)
  })

  it('should emit value removal and addition for individuals', async () => {
    const individual = {
      id: 'john',
      label: 'John',
      type: 'individual',
      properties: [
        {
          id: 'val-1',
          name: 'name',
          type: 'string',
          value: 'John',
          kind: 'literal' as const
        },
        {
          id: 'edge-1',
          name: 'worksAt',
          type: 'reference',
          value: 'Acme',
          kind: 'reference' as const
        }
      ]
    }
    const wrapper = mountWithProviders(PropertyPanel, {
      props: { entity: individual, ontologyId: 'proj-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await nextTick()
    await wrapper.get('[data-testid="property-panel-tab-properties"]').trigger('click')
    await nextTick()
    const removeButtons = wrapper.findAll('[data-testid="organism-property-panel-value-remove"]')
    await removeButtons[0]?.trigger('click')
    expect(wrapper.emitted('update-values')?.[0]).toEqual([{ removeLiteralIds: ['val-1'] }])
    await removeButtons[1]?.trigger('click')
    expect(wrapper.emitted('update-values')?.[1]).toEqual([{ removeReferenceIds: ['edge-1'] }])

    await wrapper.get('[data-testid="organism-property-panel-literal-property"]').setValue('age')
    await wrapper.get('[data-testid="organism-property-panel-literal-value"]').setValue('42')
    await wrapper.get('[data-testid="organism-property-panel-value-add"]').trigger('click')
    expect(wrapper.emitted('update-values')?.[2]).toEqual([
      { addLiterals: [{ propertyId: 'age', value: '42' }] }
    ])

    await wrapper
      .get('[data-testid="organism-property-panel-reference-property"]')
      .setValue('knows')
    await wrapper.get('[data-testid="organism-property-panel-reference-target"]').setValue('jane')
    await wrapper.get('[data-testid="organism-property-panel-reference-add"]').trigger('click')
    expect(wrapper.emitted('update-values')?.[3]).toEqual([
      { addReferences: [{ propertyId: 'knows', targetId: 'jane' }] }
    ])
  })
})
