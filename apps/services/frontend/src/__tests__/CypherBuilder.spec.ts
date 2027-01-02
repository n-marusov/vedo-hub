// Validates: REQ-FR-api.contract.cypher-query-language
import CypherBuilder from '@/components/organisms/CypherBuilder.vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'

describe('CypherBuilder', () => {
  it('should not overwrite a loaded saved query when the CYPHER builder mounts', () => {
    // given: the CYPHER language is opened after a saved CYPHER query was loaded
    const wrapper = mount(CypherBuilder, {
      props: {
        classes: [{ id: 'Organization', label: 'Organization' }],
        relationshipTypes: ['hasDepartment']
      }
    })

    // when: the component mounts without user selection
    // then: no default MATCH query is emitted to replace the loaded query
    expect(wrapper.emitted('update:query')).toBeUndefined()
  })

  it('should emit a read-only MATCH query when node, relationship and target class are selected', async () => {
    // given: a visual CYPHER builder with introspection classes and relationship ids
    const wrapper = mount(CypherBuilder, {
      props: {
        classes: [
          { id: 'Organization', label: 'Organization' },
          { id: 'Department', label: 'Department' }
        ],
        relationshipTypes: ['hasDepartment']
      }
    })

    // when: the user selects the node, relationship and target class
    await wrapper.find('[data-testid="cypher-builder-node-class"]').setValue('Organization')
    await wrapper.find('[data-testid="cypher-builder-relationship"]').setValue('hasDepartment')
    await wrapper.find('[data-testid="cypher-builder-target-class"]').setValue('Department')

    // then: the emitted query is a bounded read-only MATCH
    const events = wrapper.emitted('update:query')
    const query = events?.[events.length - 1]?.[0] as string
    expect(query).toContain('MATCH (n:Individual)-[r:HAS_REF]->(m:Individual)')
    expect(query).toContain('(n)-[:INSTANCE_OF]->(c:Class)')
    expect(query).toContain('(m)-[:INSTANCE_OF]->(d:Class)')
    expect(query).toContain("r.property_id = 'hasDepartment'")
    expect(query).toContain("c.id = 'Organization'")
    expect(query).toContain("d.id = 'Department'")
    expect(query).toContain('RETURN n, r, m LIMIT 100')
    expect(query).not.toMatch(/\b(CREATE|DELETE|SET|MERGE)\b/)
  })
})
