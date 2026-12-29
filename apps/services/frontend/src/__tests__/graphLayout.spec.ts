// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-ui.usability.design-system-consistency
import type { GraphEdge, GraphNode } from '@/types/graph'
import { layoutGraph, layoutGraphAsync } from '@/utils/graphLayout'
import { describe, expect, it } from 'vitest'

const nodes: GraphNode[] = [
  { id: 'Parent', label: 'Parent', type: 'class', x: 0, y: 0 },
  { id: 'Child', label: 'Child', type: 'class', x: 0, y: 0 },
  { id: 'Leaf', label: 'Leaf', type: 'class', x: 0, y: 0 },
  { id: 'Other', label: 'Other', type: 'class', x: 0, y: 0 }
]

const edges: GraphEdge[] = [
  { source: 'Parent', target: 'Child', type: 'subclass_of' },
  { source: 'Child', target: 'Leaf', type: 'subclass_of' }
]

describe('graphLayout', () => {
  it('should place child below parent when Dagre TB layout runs', () => {
    // given/when: hierarchical Dagre layout
    const laidOut = layoutGraph(nodes, edges, 'dagre', { direction: 'TB' })
    // then: child sits below parent
    const parent = laidOut.find((n) => n.id === 'Parent')
    const child = laidOut.find((n) => n.id === 'Child')
    expect(parent?.y).toBeLessThan(child?.y ?? 0)
  })

  it('should produce deterministic non-overlapping grid cells when Grid layout runs', () => {
    // given/when: grid layout twice
    const first = layoutGraph(nodes, edges, 'grid')
    const second = layoutGraph(nodes, edges, 'grid')
    // then: positions repeat and no two nodes share a coordinate
    expect(second).toEqual(first)
    const keys = new Set(first.map((n) => `${n.x}:${n.y}`))
    expect(keys.size).toBe(nodes.length)
  })

  it('should distribute nodes on a ring when Circular layout runs', () => {
    // given/when: circular layout
    const laidOut = layoutGraph(nodes, edges, 'circular')
    // then: four points are equidistant from the ring center
    const cx = laidOut.reduce((sum, n) => sum + n.x, 0) / laidOut.length
    const cy = laidOut.reduce((sum, n) => sum + n.y, 0) / laidOut.length
    const radii = laidOut.map((n) => Math.hypot(n.x - cx, n.y - cy))
    const max = Math.max(...radii)
    const min = Math.min(...radii)
    expect(max - min).toBeLessThan(0.001)
  })

  it('should keep the selected root centered when centerNodeId is provided', () => {
    // given/when: all layouts centered on Child
    for (const layout of ['dagre', 'grid', 'circular', 'radial'] as const) {
      const laidOut = layoutGraph(nodes, edges, layout, { centerNodeId: 'Child' })
      const centered = laidOut.find((n) => n.id === 'Child')
      // then: the root node center is placed at layout origin
      const centerX = (centered?.x ?? 0) + (layout === 'radial' ? 80 : 0)
      const centerY = (centered?.y ?? 0) + (layout === 'radial' ? 24 : 0)
      expect(centerX).toBeCloseTo(0)
      expect(centerY).toBeCloseTo(0)
    }
  })

  it('should place nodes on concentric rays around the selected root with the radial layout', () => {
    // given/when: radial layout centered on Parent
    const laidOut = layoutGraph(nodes, edges, 'radial', { centerNodeId: 'Parent' })
    const root = laidOut.find((n) => n.id === 'Parent')
    const child = laidOut.find((n) => n.id === 'Child')
    const leaf = laidOut.find((n) => n.id === 'Leaf')
    const other = laidOut.find((n) => n.id === 'Other')
    // then: root center is at the origin, direct neighbors are closer than the next level
    expect((root?.x ?? 0) + 80).toBeCloseTo(0)
    expect((root?.y ?? 0) + 24).toBeCloseTo(0)
    const childRadius = Math.hypot((child?.x ?? 0) + 80, (child?.y ?? 0) + 24)
    const leafRadius = Math.hypot((leaf?.x ?? 0) + 80, (leaf?.y ?? 0) + 24)
    const otherRadius = Math.hypot((other?.x ?? 0) + 80, (other?.y ?? 0) + 24)
    expect(childRadius).toBeGreaterThan(0)
    expect(leafRadius).toBeGreaterThan(childRadius)
    expect(otherRadius).toBeGreaterThan(leafRadius)
  })

  it('should be deterministic and leave inputs untouched when the same graph is laid out twice', () => {
    // given: snapshots of input data
    const nodesBefore = JSON.stringify(nodes)
    const edgesBefore = JSON.stringify(edges)
    // when: layout runs twice
    const first = layoutGraph(nodes, edges, 'dagre')
    const second = layoutGraph(nodes, edges, 'dagre')
    // then: outputs match and inputs are unchanged
    expect(second).toEqual(first)
    expect(JSON.stringify(nodes)).toBe(nodesBefore)
    expect(JSON.stringify(edges)).toBe(edgesBefore)
  })

  it('should complete within the F3 layout budget when a representative graph is processed', async () => {
    // given: 200-node graph
    const manyNodes: GraphNode[] = Array.from({ length: 200 }, (_, i) => ({
      id: `C${i}`,
      label: `Class ${i}`,
      type: 'class',
      x: 0,
      y: 0
    }))
    const manyEdges: GraphEdge[] = Array.from({ length: 199 }, (_, i) => ({
      source: `C${i}`,
      target: `C${i + 1}`,
      type: 'subclass_of'
    }))
    // when: layout runs asynchronously
    const started = performance.now()
    const result = await layoutGraphAsync(manyNodes, manyEdges, 'dagre')
    const duration = performance.now() - started
    // then: all nodes are positioned well inside 1 second
    expect(result).toHaveLength(200)
    expect(duration).toBeLessThan(1000)
  })
})
