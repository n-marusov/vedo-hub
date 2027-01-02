<!-- @ctx: Query result graph adapter — maps SPARQL/CYPHER rows to GraphVisualization with a test-safe SVG fallback -->
<template>
  <div class="query-result-graph" data-testid="query-results-graph">
    <GraphVisualization
      v-if="canUseVueFlow"
      :nodes="nodes"
      :edges="edges"
      graph-kind="tbox"
      external-controls
      view-mode="2d"
    />
    <div v-else class="query-result-graph__fallback" role="img" aria-label="Query result graph">
      <svg viewBox="0 0 720 360" class="query-result-graph__svg">
        <line
          v-for="(edge, index) in fallbackEdges"
          :key="`e-${index}`"
          :x1="edge.x1"
          :y1="edge.y1"
          :x2="edge.x2"
          :y2="edge.y2"
          class="query-result-graph__edge"
        />
        <g v-for="node in fallbackNodes" :key="node.id">
          <circle :cx="node.x" :cy="node.y" r="18" class="query-result-graph__node" />
          <text :x="node.x" :y="node.y + 34" text-anchor="middle" class="query-result-graph__label">
            {{ node.label }}
          </text>
          <title>{{ node.label }}</title>
        </g>
      </svg>
    </div>
  </div>
</template>

<script setup lang="ts">
import GraphVisualization from '@/components/organisms/GraphVisualization.vue'
import type { GraphEdge, GraphNode } from '@/types/graph'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    columns?: string[]
    rows?: unknown[][]
  }>(),
  { columns: () => [], rows: () => [] }
)

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function firstScalar(record: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim() !== '') return value
    if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  }
  return undefined
}

// Neo4j node/relationship values arrive from the gateway as property maps
// (e.g. {id, label, ontology_id} or {property_id, edge_id}), not scalar labels.
function cellText(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (isRecord(value)) {
    return (
      firstScalar(value, ['id', 'label', 'name', 'property_id', 'type', 'edge_id', 'value']) ?? ''
    )
  }
  return String(value)
}

function nodeLabel(value: unknown, fallback: string): string {
  if (isRecord(value)) {
    return firstScalar(value, ['label', 'id', 'name']) ?? fallback
  }
  return fallback
}

function edgeLabel(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined
  if (isRecord(value)) {
    return firstScalar(value, ['property_id', 'type', 'label', 'edge_id', 'id'])
  }
  const label = String(value)
  return label || undefined
}

const canUseVueFlow =
  typeof window !== 'undefined' &&
  typeof ResizeObserver !== 'undefined' &&
  typeof HTMLCanvasElement !== 'undefined' &&
  typeof HTMLCanvasElement.prototype.getContext === 'function' &&
  !navigator.userAgent.includes('jsdom')

const graphData = computed(() => {
  const columns = props.columns.map((column) => column.toLowerCase())
  const subjectIndex = columns.findIndex(
    (column) => column === 's' || column === 'subject' || column === 'n' || column === 'node'
  )
  const predicateIndex = columns.findIndex(
    (column) =>
      column === 'p' ||
      column === 'predicate' ||
      column === 'r' ||
      column === 'relationship' ||
      column === 'rel'
  )
  const objectIndex = columns.findIndex(
    (column) => column === 'o' || column === 'object' || column === 'm' || column === 'target'
  )
  if (subjectIndex < 0 || objectIndex < 0)
    return { nodes: [] as GraphNode[], edges: [] as GraphEdge[] }
  const nodeMap = new Map<string, GraphNode>()
  const edges: GraphEdge[] = []
  for (const row of props.rows) {
    const sourceCell = row[subjectIndex]
    const targetCell = row[objectIndex]
    const source = cellText(sourceCell)
    const target = cellText(targetCell)
    if (!source || !target) continue
    if (!nodeMap.has(source)) {
      nodeMap.set(source, {
        id: source,
        label: nodeLabel(sourceCell, source),
        type: 'class',
        x: (nodeMap.size % 4) * 180,
        y: Math.floor(nodeMap.size / 4) * 120
      })
    }
    if (!nodeMap.has(target)) {
      nodeMap.set(target, {
        id: target,
        label: nodeLabel(targetCell, target),
        type: 'class',
        x: (nodeMap.size % 4) * 180,
        y: Math.floor(nodeMap.size / 4) * 120
      })
    }
    edges.push({
      source,
      target,
      type: 'object_property',
      label: predicateIndex >= 0 ? edgeLabel(row[predicateIndex]) : undefined
    })
  }
  return { nodes: [...nodeMap.values()], edges }
})

const nodes = computed(() => graphData.value.nodes)
const edges = computed(() => graphData.value.edges)
const fallbackNodes = computed(() => {
  const list = nodes.value
  const width = 720
  const height = 360
  return list.map((node, index) => {
    const angle = (index / Math.max(list.length, 1)) * Math.PI * 2
    return {
      ...node,
      x: width / 2 + Math.cos(angle) * 220,
      y: height / 2 + Math.sin(angle) * 110
    }
  })
})
const fallbackEdges = computed(() => {
  const byId = new Map(fallbackNodes.value.map((node) => [node.id, node]))
  return edges.value
    .map((edge) => {
      const source = byId.get(edge.source)
      const target = byId.get(edge.target)
      return source && target ? { x1: source.x, y1: source.y, x2: target.x, y2: target.y } : null
    })
    .filter((edge): edge is { x1: number; y1: number; x2: number; y2: number } => edge !== null)
})
</script>

<style scoped>
.query-result-graph {
  min-height: 280px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.query-result-graph__svg {
  width: 100%;
  height: 100%;
  min-height: 280px;
}

.query-result-graph__edge {
  stroke: var(--border-default);
  stroke-width: 2;
}

.query-result-graph__node {
  fill: var(--primary);
  stroke: var(--primary-border);
  stroke-width: 2;
}

.query-result-graph__label {
  fill: var(--text-primary);
  font-size: 12px;
  font-family: var(--font-family-sans);
}
</style>
