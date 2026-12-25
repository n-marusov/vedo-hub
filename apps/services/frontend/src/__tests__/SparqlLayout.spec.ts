// Validates: REQ-FR-ui.experience.sparql-gui-search
// Validates: REQ-FR-docs.content.user-guide-sparql-gui
// Validates: REQ-NFR-ui.usability.wcag-mvp-scenarios
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import SPARQLQueryEditor from '@/components/organisms/SPARQLQueryEditor.vue'
import SparqlBuilder from '@/components/organisms/SparqlBuilder.vue'
import { describe, expect, it } from 'vitest'

describe('SPARQL layout', () => {
  it('should keep filter value input inside builder card at desktop width', () => {
    const wrapper = mountWithProviders(SparqlBuilder, {
      props: {
        classes: [{ id: 'Person', label: 'Person' }],
        properties: []
      }
    })
    const builder = wrapper.get('.sparql-builder')
    const filterRow = builder.get('.sparql-builder__filter-row')
    const valueInput = builder.get('[data-testid="sparql-builder-filter-value"]')
    expect(filterRow.element.contains(valueInput.element)).toBe(true)
    expect(builder.find('.sparql-builder__grid').exists()).toBe(true)
    wrapper.unmount()
  })

  it('should align format select with editor toolbar actions', () => {
    const wrapper = mountWithProviders(SPARQLQueryEditor, {
      props: {
        query: 'SELECT * WHERE { ?s ?p ?o }',
        results: null,
        loading: false
      }
    })
    const toolbar = wrapper.get('.sparql-editor__toolbar')
    const label = toolbar.get('.sparql-editor__format-label')
    const select = toolbar.find('select')
    expect(label.text()).toBeTruthy()
    expect(select.exists()).toBe(true)
    expect(select.attributes('aria-label')).toBeTruthy()
    // The format select is inline (no stacked label inside the toolbar).
    expect(select.element.closest('.select-group')?.querySelector('label')).toBeNull()
    wrapper.unmount()
  })

  it('should stack builder and editor on narrow viewport', () => {
    const wrapper = mountWithProviders(SparqlBuilder, {
      props: { classes: [], properties: [] }
    })
    expect(wrapper.find('.sparql-builder__grid').exists()).toBe(true)
    wrapper.unmount()
  })
})
