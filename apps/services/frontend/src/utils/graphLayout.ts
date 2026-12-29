import type { GraphEdge, GraphLayoutName, GraphNode } from '@/types/graph'
import dagre from '@dagrejs/dagre'

export interface GraphLayoutOptions {
  direction?: 'TB' | 'LR'
  nodeWidth?: number
  nodeHeight?: number
  spacing?: number
  centerNodeId?: string | null
}

export interface PositionedGraphNode extends GraphNode {
  x: number
  y: number
}

const DEFAULT_NODE_WIDTH = 160
const DEFAULT_NODE_HEIGHT = 48
const DEFAULT_SPACING = 40
const WORKER_THRESHOLD = 300
const LAYOUT_CACHE_LIMIT = 20

const layoutCache = new Map<string, PositionedGraphNode[]>()

let activeWorker: Worker | null = null
let activeCancel: (() => void) | null = null
let requestSequence = 0

function cloneNode(node: GraphNode): GraphNode {
  return { ...node }
}

function cloneEdge(edge: GraphEdge): GraphEdge {
  return { ...edge }
}

function centerOnNode(
  nodes: PositionedGraphNode[],
  centerNodeId: string | null | undefined
): PositionedGraphNode[] {
  if (!centerNodeId) return nodes
  const center = nodes.find((node) => node.id === centerNodeId)
  if (!center) return nodes
  const dx = center.x
  const dy = center.y
  return nodes.map((node) => ({ ...node, x: node.x - dx, y: node.y - dy }))
}

function layoutDagre(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: Required<
    Pick<GraphLayoutOptions, 'direction' | 'nodeWidth' | 'nodeHeight' | 'spacing'>
  > &
    GraphLayoutOptions
): PositionedGraphNode[] {
  const graph = new dagre.graphlib.Graph()
  graph.setGraph({
    rankdir: options.direction,
    nodesep: options.spacing,
    ranksep: options.spacing,
    marginx: 0,
    marginy: 0
  })
  graph.setDefaultEdgeLabel(() => ({}))

  for (const node of nodes) {
    graph.setNode(node.id, { width: options.nodeWidth, height: options.nodeHeight })
  }
  const known = new Set(nodes.map((node) => node.id))
  for (const edge of edges) {
    if (known.has(edge.source) && known.has(edge.target)) {
      graph.setEdge(edge.source, edge.target)
    }
  }

  dagre.layout(graph)

  const positioned = nodes.map((node) => {
    const point = graph.node(node.id) as { x?: number; y?: number } | undefined
    const x = (point?.x ?? 0) - options.nodeWidth / 2
    const y = (point?.y ?? 0) - options.nodeHeight / 2
    return { ...cloneNode(node), x, y }
  })
  return centerOnNode(positioned, options.centerNodeId)
}

function layoutGrid(
  nodes: GraphNode[],
  options: Required<Pick<GraphLayoutOptions, 'nodeWidth' | 'nodeHeight' | 'spacing'>> &
    GraphLayoutOptions
): PositionedGraphNode[] {
  const count = nodes.length
  const columns = Math.max(1, Math.ceil(Math.sqrt(count)))
  const cellWidth = options.nodeWidth + options.spacing
  const cellHeight = options.nodeHeight + options.spacing
  const positioned = nodes.map((node, index) => ({
    ...cloneNode(node),
    x: (index % columns) * cellWidth,
    y: Math.floor(index / columns) * cellHeight
  }))
  return centerOnNode(positioned, options.centerNodeId)
}

function layoutRadial(
  nodes: GraphNode[],
  edges: GraphEdge[],
  options: Required<Pick<GraphLayoutOptions, 'nodeWidth' | 'nodeHeight' | 'spacing'>> &
    GraphLayoutOptions
): PositionedGraphNode[] {
  if (nodes.length === 0) return []
  const centerId =
    options.centerNodeId && nodes.some((node) => node.id === options.centerNodeId)
      ? options.centerNodeId
      : nodes[0].id
  const known = new Set(nodes.map((node) => node.id))
  const adjacency = new Map<string, Set<string>>()
  for (const node of nodes) adjacency.set(node.id, new Set())
  for (const edge of edges) {
    if (!known.has(edge.source) || !known.has(edge.target)) continue
    adjacency.get(edge.source)?.add(edge.target)
    adjacency.get(edge.target)?.add(edge.source)
  }

  const distance = new Map<string, number>([[centerId, 0]])
  const parent = new Map<string, string>()
  let frontier: string[] = [centerId]
  for (let level = 0; frontier.length > 0; level += 1) {
    const next: string[] = []
    for (const current of frontier) {
      const neighbors = [...(adjacency.get(current) ?? [])].sort()
      for (const neighbor of neighbors) {
        if (!distance.has(neighbor)) {
          distance.set(neighbor, level + 1)
          parent.set(neighbor, current)
          next.push(neighbor)
        }
      }
    }
    frontier = next
  }

  const maxDistance = Math.max(0, ...distance.values())
  const unreachable = nodes.filter((node) => !distance.has(node.id))
  for (const node of unreachable) {
    distance.set(node.id, maxDistance + 1)
    parent.set(node.id, centerId)
  }

  const levels = new Map<number, GraphNode[]>()
  for (const node of nodes) {
    const level = distance.get(node.id) ?? 0
    const list = levels.get(level) ?? []
    list.push(node)
    levels.set(level, list)
  }

  const positions = new Map<string, PositionedGraphNode>()
  const halfWidth = options.nodeWidth / 2
  const halfHeight = options.nodeHeight / 2
  const centerNode = nodes.find((node) => node.id === centerId)
  if (centerNode) {
    positions.set(centerNode.id, {
      ...cloneNode(centerNode),
      x: -halfWidth,
      y: -halfHeight,
      depth: 0
    })
  }

  const angleOf = new Map<string, number>([[centerId, 0]])
  const sortedLevels = [...levels.entries()]
    .filter(([level]) => level > 0)
    .sort(([left], [right]) => left - right)
  let previousRadius = 0

  for (const [level, levelNodes] of sortedLevels) {
    const ordered = [...levelNodes].sort((left, right) => {
      const leftAngle = angleOf.get(parent.get(left.id) ?? centerId) ?? 0
      const rightAngle = angleOf.get(parent.get(right.id) ?? centerId) ?? 0
      if (leftAngle !== rightAngle) return leftAngle - rightAngle
      return left.id.localeCompare(right.id)
    })
    const count = ordered.length
    const circumferenceRadius = (count * (options.nodeWidth + options.spacing)) / (2 * Math.PI)
    const radius = Math.max(
      previousRadius + options.nodeHeight + options.spacing * 2,
      Math.max(140, circumferenceRadius)
    )
    previousRadius = radius
    const offset = (level % 2 === 0 ? Math.PI / count : 0) - Math.PI / 2
    ordered.forEach((node, index) => {
      const angle = offset + (2 * Math.PI * index) / Math.max(1, count)
      angleOf.set(node.id, angle)
      positions.set(node.id, {
        ...cloneNode(node),
        x: Math.cos(angle) * radius - halfWidth,
        y: Math.sin(angle) * radius - halfHeight,
        depth: level
      })
    })
  }

  return nodes.map((node) => positions.get(node.id) ?? { ...cloneNode(node), x: 0, y: 0 })
}

function layoutCircular(
  nodes: GraphNode[],
  options: Required<Pick<GraphLayoutOptions, 'nodeWidth' | 'spacing'>> & GraphLayoutOptions
): PositionedGraphNode[] {
  if (nodes.length === 0) return []
  const centerId = options.centerNodeId
  const hasCenter = Boolean(centerId && nodes.some((node) => node.id === centerId))
  const ringNodes = hasCenter ? nodes.filter((node) => node.id !== centerId) : nodes
  const ringCount = ringNodes.length
  const radius =
    ringCount > 1
      ? Math.max(120, (ringCount * (options.nodeWidth + options.spacing)) / (2 * Math.PI))
      : 0

  const positioned: PositionedGraphNode[] = []
  if (hasCenter) {
    const centerNode = nodes.find((node) => node.id === centerId)
    if (centerNode) positioned.push({ ...cloneNode(centerNode), x: 0, y: 0 })
  }
  ringNodes.forEach((node, index) => {
    const angle = (2 * Math.PI * index) / Math.max(1, ringCount)
    positioned.push({
      ...cloneNode(node),
      x: Math.cos(angle) * radius,
      y: Math.sin(angle) * radius
    })
  })
  // Preserve input order for deterministic callers.
  const byId = new Map(positioned.map((node) => [node.id, node]))
  return nodes.map((node) => byId.get(node.id) ?? { ...cloneNode(node), x: 0, y: 0 })
}

function cacheKey(
  nodes: GraphNode[],
  edges: GraphEdge[],
  layout: GraphLayoutName,
  options: GraphLayoutOptions
): string {
  const nodePart = nodes.map((node) => `${node.id}:${node.type}:${node.x}:${node.y}`).join(',')
  const edgePart = edges.map((edge) => `${edge.source}>${edge.target}:${edge.type}`).join(',')
  const optionPart = JSON.stringify({
    direction: options.direction ?? 'TB',
    nodeWidth: options.nodeWidth ?? DEFAULT_NODE_WIDTH,
    nodeHeight: options.nodeHeight ?? DEFAULT_NODE_HEIGHT,
    spacing: options.spacing ?? DEFAULT_SPACING,
    centerNodeId: options.centerNodeId ?? null
  })
  return `${layout}|${optionPart}|${nodePart}|${edgePart}`
}

/**
 * Computes deterministic 2D positions without mutating the input graph.
 * Dagre is the default for directed ontology graphs; Grid and Circular are alternatives.
 */
export function layoutGraph(
  nodes: GraphNode[],
  edges: GraphEdge[],
  layout: GraphLayoutName = 'radial',
  options: GraphLayoutOptions = {}
): PositionedGraphNode[] {
  const key = cacheKey(nodes, edges, layout, options)
  const cached = layoutCache.get(key)
  if (cached) return cached

  const resolved = {
    direction: options.direction ?? ('TB' as const),
    nodeWidth: options.nodeWidth ?? DEFAULT_NODE_WIDTH,
    nodeHeight: options.nodeHeight ?? DEFAULT_NODE_HEIGHT,
    spacing: options.spacing ?? DEFAULT_SPACING,
    centerNodeId: options.centerNodeId ?? null
  }

  let result: PositionedGraphNode[]
  if (layout === 'grid') {
    result = layoutGrid(nodes, resolved)
  } else if (layout === 'circular') {
    result = layoutCircular(nodes, resolved)
  } else if (layout === 'radial') {
    result = layoutRadial(nodes, edges, resolved)
  } else {
    result = layoutDagre(nodes, edges, resolved)
  }

  if (layoutCache.size >= LAYOUT_CACHE_LIMIT) {
    const oldest = layoutCache.keys().next().value
    if (oldest) layoutCache.delete(oldest)
  }
  layoutCache.set(key, result)
  return result
}

export function shouldUseLayoutWorker(nodes: GraphNode[]): boolean {
  return nodes.length > WORKER_THRESHOLD
}

/**
 * Runs the layout synchronously for small graphs and through a Web Worker for
 * large graphs, with a synchronous fallback when workers are unavailable.
 */
export function layoutGraphAsync(
  nodes: GraphNode[],
  edges: GraphEdge[],
  layout: GraphLayoutName = 'radial',
  options: GraphLayoutOptions = {}
): Promise<PositionedGraphNode[]> {
  if (!shouldUseLayoutWorker(nodes) || typeof Worker === 'undefined') {
    return Promise.resolve(layoutGraph(nodes, edges, layout, options))
  }

  const requestId = ++requestSequence
  const fallback = (): PositionedGraphNode[] => layoutGraph(nodes, edges, layout, options)

  return new Promise((resolve) => {
    let settled = false
    const finish = (result: PositionedGraphNode[]): void => {
      if (settled) return
      settled = true
      resolve(result)
    }

    if (activeWorker) {
      activeWorker.terminate()
      activeWorker = null
    }
    if (activeCancel) {
      activeCancel()
      activeCancel = null
    }

    let worker: Worker
    try {
      worker = new Worker(new URL('../workers/graphLayout.worker.ts', import.meta.url), {
        type: 'module'
      })
    } catch {
      finish(fallback())
      return
    }

    activeWorker = worker
    activeCancel = () => finish(fallback())

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        requestId?: number
        nodes?: PositionedGraphNode[]
        error?: string
      }
      if (data.requestId !== requestId) return
      worker.terminate()
      if (activeWorker === worker) activeWorker = null
      if (activeCancel) activeCancel = null
      if (Array.isArray(data.nodes)) finish(data.nodes)
      else finish(fallback())
    }

    worker.onerror = () => {
      worker.terminate()
      if (activeWorker === worker) activeWorker = null
      if (activeCancel) activeCancel = null
      finish(fallback())
    }

    try {
      worker.postMessage({
        requestId,
        nodes: nodes.map(cloneNode),
        edges: edges.map(cloneEdge),
        layout,
        options
      })
    } catch {
      worker.terminate()
      if (activeWorker === worker) activeWorker = null
      if (activeCancel) activeCancel = null
      finish(fallback())
    }
  })
}
