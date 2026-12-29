import type { GraphEdge, GraphNode } from '@/types/graph'
// Validates: REQ-FR-ui.experience.graph-navigation
import { computeNeighborhood, filterVisibleGraph } from '@/utils/graphNeighborhood'
import { describe, expect, it } from 'vitest'

const nodes: GraphNode[] = [
  { id: 'A', label: 'A', type: 'class', x: 0, y: 0 },
  { id: 'B', label: 'B', type: 'class', x: 1, y: 1 },
  { id: 'C', label: 'C', type: 'class', x: 2, y: 2 },
  { id: 'D', label: 'D', type: 'class', x: 3, y: 3 },
  { id: 'E', label: 'E', type: 'individual', x: 4, y: 4 }
]

const edges: GraphEdge[] = [
  { source: 'A', target: 'B', type: 'subclass_of' },
  { source: 'B', target: 'C', type: 'subclass_of' },
  { source: 'A', target: 'D', type: 'object_property' },
  { source: 'D', target: 'C', type: 'subclass_of' },
  { source: 'B', target: 'D', type: 'subclass_of' }
]

describe('graphNeighborhood', () => {
  it('should return root and connected nodes up to the requested depth when BFS runs', () => {
    // given/when: neighborhood from A with depth 1
    const depthOne = computeNeighborhood({ nodes, edges, rootId: 'A', depth: 1 })
    // then: only immediate neighbors of A are visible
    expect(depthOne.nodes.map((n) => n.id)).toEqual(['A', 'B', 'D'])
    expect(depthOne.edges.map((e) => `${e.source}-${e.target}`)).toEqual(['A-B', 'A-D', 'B-D'])

    // given/when: depth 2 reaches C through B and D
    const depthTwo = computeNeighborhood({ nodes, edges, rootId: 'A', depth: 2 })
    // then: C is included and cycles terminate
    expect(depthTwo.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D'])
    expect(depthTwo.edges.map((e) => `${e.source}-${e.target}`)).toEqual([
      'A-B',
      'B-C',
      'A-D',
      'D-C',
      'B-D'
    ])
  })

  it('should return the whole graph and distance map when depth is infinite', () => {
    // given/when: full graph neighborhood
    const result = computeNeighborhood({
      nodes,
      edges,
      rootId: 'A',
      depth: Number.POSITIVE_INFINITY
    })
    // then: all nodes and edges are included and BFS distances are exposed
    expect(result.nodes.map((node) => node.id)).toEqual(['A', 'B', 'C', 'D', 'E'])
    expect(result.edges).toHaveLength(edges.length)
    expect(result.distances.get('A')).toBe(0)
    expect(result.distances.get('C')).toBe(2)
  })

  it('should return an empty result when the root class is missing', () => {
    // given/when: unknown root id
    const result = computeNeighborhood({ nodes, edges, rootId: 'missing', depth: 3 })
    // then: no nodes or edges are returned
    expect(result.nodes).toEqual([])
    expect(result.edges).toEqual([])
    expect(result.visibleIds.size).toBe(0)
  })

  it('should progressively expand neighbors and preserve shared paths on collapse when toggled', () => {
    // given: root A depth 1, user expanded B and D
    const expanded = computeNeighborhood({
      nodes,
      edges,
      rootId: 'A',
      depth: 1,
      expandedNodeIds: ['B', 'D']
    })
    // then: C appears through both branches
    expect(expanded.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D'])

    // when: B is collapsed but D remains expanded
    const collapsed = computeNeighborhood({
      nodes,
      edges,
      rootId: 'A',
      depth: 1,
      expandedNodeIds: ['D']
    })
    // then: C stays visible because it remains reachable through D
    expect(collapsed.nodes.map((n) => n.id)).toEqual(['A', 'B', 'C', 'D'])
  })

  it('should not mutate input arrays or node objects when computing a neighborhood', () => {
    // given: deep copies for comparison
    const nodesBefore = JSON.stringify(nodes)
    const edgesBefore = JSON.stringify(edges)
    // when: computing neighborhood with expansion
    computeNeighborhood({ nodes, edges, rootId: 'A', depth: 2, expandedNodeIds: ['B'] })
    // then: inputs stay untouched
    expect(JSON.stringify(nodes)).toBe(nodesBefore)
    expect(JSON.stringify(edges)).toBe(edgesBefore)
  })

  it('should exclude hidden endpoints and edges when type and depth filters are applied', () => {
    // given/when: filter out individuals and nodes deeper than 1
    const filtered = filterVisibleGraph(nodes, edges, { typeFilter: 'class', maxDepth: 1 })
    // then: E is removed and every remaining edge has visible endpoints
    expect(filtered.nodes.some((n) => n.id === 'E')).toBe(false)
    const ids = new Set(filtered.nodes.map((n) => n.id))
    for (const edge of filtered.edges) {
      expect(ids.has(edge.source)).toBe(true)
      expect(ids.has(edge.target)).toBe(true)
    }
  })
})
