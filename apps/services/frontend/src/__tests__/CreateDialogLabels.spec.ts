// Validates: REQ-NFR-ui.usability.accessibility
import { mountWithProviders, waitForQuery } from '@/__tests__/setup/mock-providers'
import CreateClassDialog from '@/components/ontology/CreateClassDialog.vue'
import CreateIndividualDialog from '@/components/ontology/CreateIndividualDialog.vue'
import CreatePropertyDialog from '@/components/ontology/CreatePropertyDialog.vue'
import type { VueWrapper } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/api/ontology', () => ({
  createClass: vi.fn(),
  createProperty: vi.fn(),
  createIndividual: vi.fn()
}))

const TeleportStub = { template: '<div><slot /></div>' }

function assertFieldsProgrammaticallyLinked(wrapper: VueWrapper): void {
  const fields = wrapper.findAll('input[type="text"], textarea')
  expect(fields.length).toBeGreaterThan(0)
  for (const field of fields) {
    const id = field.attributes('id')
    const ariaLabel = field.attributes('aria-label')
    expect(Boolean(id || ariaLabel)).toBe(true)
    if (id) {
      expect(wrapper.find(`label[for="${id}"]`).exists()).toBe(true)
    }
  }
}

describe('Create entity dialog labels', () => {
  it('should programmatically link CreateClassDialog fields to labels', async () => {
    const wrapper = mountWithProviders(CreateClassDialog, {
      props: { open: true, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await waitForQuery()
    await nextTick()

    assertFieldsProgrammaticallyLinked(wrapper)
    const iri = wrapper.get('#create-class-iri')
    expect(iri.attributes('aria-labelledby')).toBe('create-class-iri-label')
    wrapper.unmount()
  })

  it('should programmatically link CreatePropertyDialog fields to labels', async () => {
    const wrapper = mountWithProviders(CreatePropertyDialog, {
      props: { open: true, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await waitForQuery()
    await nextTick()

    assertFieldsProgrammaticallyLinked(wrapper)
    wrapper.unmount()
  })

  it('should programmatically link CreateIndividualDialog fields to labels', async () => {
    const wrapper = mountWithProviders(CreateIndividualDialog, {
      props: { open: true, ontologyId: 'ont-1' },
      global: { stubs: { Teleport: TeleportStub } }
    })
    await waitForQuery()
    await nextTick()

    assertFieldsProgrammaticallyLinked(wrapper)
    const addButton = wrapper.findAll('button').find((btn) => btn.text().includes('Add property'))
    await addButton?.trigger('click')
    await nextTick()
    const rowInputs = wrapper.findAll('.pv-row input')
    expect(rowInputs.length).toBe(2)
    for (const input of rowInputs) {
      expect(input.attributes('aria-label')).toBeTruthy()
    }
    wrapper.unmount()
  })
})
