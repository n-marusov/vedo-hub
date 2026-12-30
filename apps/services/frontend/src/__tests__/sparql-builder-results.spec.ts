import QueryResultView from '@/components/organisms/QueryResultView.vue'
import SparqlBuilder from '@/components/organisms/SparqlBuilder.vue'
import { serializeSparqlResults, sparqlResultFilename } from '@/utils/sparql-export'
// Validates: US-browse.search.construct-sparql-query
// Validates: US-browse.search.export-sparql-results
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

describe('SparqlBuilder', () => {
  it('should emit valid read-only SPARQL when class and property are selected', async () => {
    // given: classes and a property with domain Person
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [
          { id: 'Person', label: 'Person' },
          { id: 'Organization', label: 'Organization' }
        ],
        properties: [{ id: 'worksFor', label: 'works for', domains: ['Person'] }]
      }
    })

    // when: the user selects subject class, property and object class
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Person')
    await wrapper.find('[data-testid="sparql-builder-property-worksFor"]').trigger('click')
    await wrapper.find('[data-testid="sparql-builder-object-class"]').setValue('Organization')

    // then: the generated query contains the classes, property and LIMIT
    const events = wrapper.emitted('update:query')
    expect(events).toBeTruthy()
    const query = events?.[events.length - 1]?.[0] as string
    expect(query).toContain('SELECT ?subject ?object WHERE {')
    expect(query).toContain('?subject a <Person> .')
    expect(query).toContain('?subject <worksFor> ?object .')
    expect(query).toContain('?object a <Organization> .')
    expect(query).toContain('LIMIT 100')
    expect(query).not.toMatch(/\b(INSERT|DELETE|DROP|CLEAR|LOAD)\b/i)
  })

  it('should emit FILTER when filter property and value are provided', async () => {
    // given: a builder with a selected subject class
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [{ id: 'Person', label: 'Person' }],
        properties: [{ id: 'worksFor', label: 'works for' }]
      }
    })
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Person')

    // when: the user adds a filter on name = Alice
    await wrapper.find('[data-testid="sparql-builder-filter-property"]').setValue('name')
    await wrapper.find('[data-testid="sparql-builder-filter-value"]').setValue('Alice')

    // then: the generated query contains FILTER
    const events = wrapper.emitted('update:query')
    const query = events?.[events.length - 1]?.[0] as string
    expect(query).toContain('FILTER(?name = "Alice")')
  })

  it('should show only properties available for the selected subject class', async () => {
    // given: worksFor is limited to Person while name has no domain
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [
          { id: 'Person', label: 'Person' },
          { id: 'Organization', label: 'Organization' }
        ],
        properties: [
          { id: 'worksFor', label: 'works for', domains: ['Person'] },
          { id: 'name', label: 'name', domains: [] }
        ]
      }
    })

    // when: Organization is selected as subject class
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Organization')

    // then: worksFor is not rendered and the domain filter hint is shown
    expect(wrapper.find('[data-testid="sparql-builder-property-worksFor"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sparql-builder-property-name"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sparql-builder-domain-hint"]').exists()).toBe(true)
  })

  it('should show all properties while no subject class is selected', () => {
    // given: properties with different domains
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [
          { id: 'Person', label: 'Person' },
          { id: 'Organization', label: 'Organization' }
        ],
        properties: [
          { id: 'worksFor', label: 'works for', domains: ['Person'] },
          { id: 'name', label: 'name', domains: [] }
        ]
      }
    })

    // then: no class filter is applied yet
    expect(wrapper.find('[data-testid="sparql-builder-property-worksFor"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="sparql-builder-property-name"]').exists()).toBe(true)
  })

  it('should show properties inherited from a parent class domain', async () => {
    // given: Student inherits from Person and worksFor has domain Person
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [
          { id: 'Person', label: 'Person' },
          { id: 'Student', label: 'Student', parents: ['Person'] }
        ],
        properties: [{ id: 'worksFor', label: 'works for', domains: ['Person'] }]
      }
    })

    // when: Student is selected as subject class
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Student')

    // then: the inherited property remains available
    expect(wrapper.find('[data-testid="sparql-builder-property-worksFor"]').exists()).toBe(true)
  })

  it('should clear the selected property when the subject class changes', async () => {
    // given: worksFor is selected for Person
    const wrapper = mount(SparqlBuilder, {
      props: {
        classes: [
          { id: 'Person', label: 'Person' },
          { id: 'Organization', label: 'Organization' }
        ],
        properties: [{ id: 'worksFor', label: 'works for', domains: ['Person'] }]
      }
    })
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Person')
    await wrapper.find('[data-testid="sparql-builder-property-worksFor"]').trigger('click')

    // when: Organization is selected and has no available properties
    await wrapper.find('[data-testid="sparql-builder-subject-class"]').setValue('Organization')

    // then: the stale property is cleared and an empty-state message is shown
    expect(wrapper.find('[data-testid="sparql-builder-property-worksFor"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="sparql-builder-no-properties"]').exists()).toBe(true)
    const events = wrapper.emitted('update:query')
    const query = events?.[events.length - 1]?.[0] as string
    expect(query).not.toContain('worksFor')
  })
})

describe('sparql result export', () => {
  const result = {
    columns: ['s', 'p', 'o'],
    rows: [
      ['Person', 'rdf:type', 'Class'],
      ['Student', 'rdfs:subClassOf', 'Person']
    ],
    total: 2,
    executionTimeMs: 12
  }

  it('should serialize CSV with quoted values', () => {
    // given: a two-row result set
    // when: CSV serialization runs
    const { content, extension } = serializeSparqlResults(result, 'csv')

    // then: cells are quoted and filename is csv
    expect(extension).toBe('csv')
    expect(content).toContain('"Person"')
    expect(content).toContain('"Student"')
    expect(sparqlResultFilename('csv')).toBe('sparql-results.csv')
  })

  it('should serialize JSON matching the result set', () => {
    // given: a two-row result set
    // when: JSON serialization runs
    const { content, extension } = serializeSparqlResults(result, 'json')

    // then: the parsed payload matches the rows
    const parsed = JSON.parse(content)
    expect(extension).toBe('json')
    expect(parsed.columns).toEqual(result.columns)
    expect(parsed.rows).toEqual(result.rows)
    expect(parsed.total).toBe(2)
  })

  it('should serialize Turtle statements for each row', () => {
    // given: a two-row result set
    // when: Turtle serialization runs
    const { content, extension } = serializeSparqlResults(result, 'turtle')

    // then: two rdf:Statement blocks are present
    expect(extension).toBe('ttl')
    expect(content).toContain('@prefix rdf:')
    expect(content).toContain('rdf:subject "Person"')
    expect(content).toContain('rdf:subject "Student"')
  })
})

describe('QueryResultView', () => {
  it('should toggle between table and graph views', async () => {
    // given: a result view with two rows
    const wrapper = mount(QueryResultView, {
      props: {
        columns: ['s', 'p', 'o'],
        rows: [
          ['Person', 'rdf:type', 'Class'],
          ['Student', 'rdfs:subClassOf', 'Person']
        ],
        total: 2,
        executionTimeMs: 12
      }
    })

    // when: the graph view button is clicked
    await wrapper.find('[data-testid="query-results-graph-view"]').trigger('click')

    // then: the graph list is rendered and the table is hidden
    expect(wrapper.find('[data-testid="query-results-graph"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="query-results-table"]').exists()).toBe(false)
  })

  it('should render graph view when CYPHER returns n/r/m relationship columns', async () => {
    // given: a CYPHER result with node/relationship/target columns
    const wrapper = mount(QueryResultView, {
      props: {
        columns: ['n', 'r', 'm'],
        rows: [['Organization', 'hasDepartment', 'Department']],
        total: 1,
        executionTimeMs: 7
      }
    })

    // when: the graph view button is clicked
    await wrapper.find('[data-testid="query-results-graph-view"]').trigger('click')

    // then: the graph adapter renders nodes from n/m instead of falling back to a table
    expect(wrapper.find('[data-testid="query-results-graph"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="query-results-table"]').exists()).toBe(false)
  })

  it('should render real Neo4j node and relationship objects as graph labels', async () => {
    // given: node/relationship cells shaped like serde_json property maps
    const wrapper = mount(QueryResultView, {
      props: {
        columns: ['n', 'r', 'm'],
        rows: [
          [
            { id: 'org-1', label: 'Organization' },
            { property_id: 'hasDepartment', edge_id: 'e-1' },
            { id: 'dep-1', label: 'Department' }
          ]
        ],
        total: 1,
        executionTimeMs: 7
      }
    })

    // when: the graph view is opened
    await wrapper.find('[data-testid="query-results-graph-view"]').trigger('click')

    // then: labels and edge type are extracted instead of [object Object]
    expect(wrapper.text()).toContain('Organization')
    expect(wrapper.text()).toContain('Department')
    expect(wrapper.text()).not.toContain('[object Object]')
    expect(wrapper.find('[data-testid="query-results-graph"]').exists()).toBe(true)
  })

  it('should emit export with the selected format', async () => {
    // given: a result view with rows
    const wrapper = mount(QueryResultView, {
      props: {
        columns: ['s', 'p', 'o'],
        rows: [['Person', 'rdf:type', 'Class']],
        total: 1,
        executionTimeMs: 5
      }
    })

    // when: the Turtle export button is clicked
    await wrapper.find('[data-testid="query-results-export-turtle"]').trigger('click')

    // then: export emits the turtle format
    expect(wrapper.emitted('export')?.[0]).toEqual(['turtle'])
  })
})
