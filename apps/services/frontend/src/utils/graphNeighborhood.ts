import type { GraphEdge, GraphNode } from '@/types/graph'

export interface NeighborhoodInput {
  nodes: GraphNode[]
  edges: GraphEdge[]
  rootId?: string | null
  depth?: number
  expandedNodeIds?: Iterable<string>
}

export interface NeighborhoodResult {
  nodes: GraphNode[]
  edges: GraphEdge[]
  visibleIds: Set<string>
  distances: Map<string, number>
}

export interface GraphFilterOptions {
  typeFilter?: string
  maxDepth?: number
}

export interface FilteredGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

/**
 * Computes the selected class neighborhood: BFS from the root up to `depth`
 * hops, plus immediate neighbors of progressively expanded nodes.
 * Cycles terminate, inputs are never mutated, and output preserves input order.
 */
export function computeNeighborhood(input: NeighborhoodInput): NeighborhoodResult {
  const { nodes, edges, rootId, depth = 1 } = input
  const empty: NeighborhoodResult = {
    nodes: [],
    edges: [],
    visibleIds: new Set(),
    distances: new Map()
  }
  if (!rootId) return empty
  if (!nodes.some((node) => node.id === rootId)) return empty

  const adjacency = new Map<string, Set<string>>()
  for (const node of nodes) adjacency.set(node.id, new Set())
  for (const edge of edges) {
    if (!adjacency.has(edge.source) || !adjacency.has(edge.target)) continue
    adjacency.get(edge.source)?.add(edge.target)
    adjacency.get(edge.target)?.add(edge.source)
  }

  const visible = new Set<string>([rootId])

  // BFS up to the requested depth; Infinity means the whole graph.
  let frontier: string[] = [rootId]
  const distance = new Map<string, number>([[rootId, 0]])
  const fullGraph = depth === Number.POSITIVE_INFINITY
  const hopLimit = fullGraph ? Number.MAX_SAFE_INTEGER : Math.max(0, depth)
  for (let hop = 0; hop < hopLimit; hop += 1) {
    const next: string[] = []
    for (const current of frontier) {
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, hop + 1)
          if (!fullGraph) visible.add(neighbor)
          next.push(neighbor)
        }
      }
    }
    frontier = next
    if (frontier.length === 0) break
  }
  if (fullGraph) {
    for (const node of nodes) visible.add(node.id)
  }

  // Progressive expansion: immediate neighbors of explicitly expanded nodes.
  const expanded = input.expandedNodeIds ? new Set(input.expandedNodeIds) : new Set<string>()
  for (const expandedId of expanded) {
    if (!adjacency.has(expandedId)) continue
    for (const neighbor of adjacency.get(expandedId) ?? []) {
      visible.add(neighbor)
    }
  }

  const visibleNodes = nodes.filter((node) => visible.has(node.id))
  const visibleEdges = edges.filter((edge) => visible.has(edge.source) && visible.has(edge.target))
  return { nodes: visibleNodes, edges: visibleEdges, visibleIds: visible, distances: distance }
}

/**
 * Applies node type and depth filters and removes edges whose endpoints are
 * hidden by the filter.
 */
export function filterVisibleGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: GraphFilterOptions = {}
): FilteredGraph {
  const { typeFilter = 'all', maxDepth } = options
  const filteredNodes = nodes.filter((node) => {
    if (typeFilter !== 'all' && node.type !== typeFilter) return false
    if (maxDepth !== undefined && maxDepth < 10 && (node.depth ?? 0) > maxDepth) return false
    return true
  })
  const ids = new Set(filteredNodes.map((node) => node.id))
  const filteredEdges = edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target))
  return { nodes: filteredNodes, edges: filteredEdges }
}
