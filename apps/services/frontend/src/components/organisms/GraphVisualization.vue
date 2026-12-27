<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism GraphVisualization component — interactive 2D graph with Vue Flow -->
<template>
  <div class="graph-viz" role="region" :aria-label="t('graph.region_label')">
    <div class="graph-viz__toolbar" role="toolbar" :aria-label="t('graph.toolbar_label')">
      <button
        class="graph-viz__tool"
        type="button"
        :aria-label="t('graph.zoom_in')"
        :title="t('graph.zoom_in')"
        @click="zoomIn()"
      >
        <ZoomIn :size="16" aria-hidden="true" />
      </button>
      <button
        class="graph-viz__tool"
        type="button"
        :aria-label="t('graph.zoom_out')"
        :title="t('graph.zoom_out')"
        @click="zoomOut()"
      >
        <ZoomOut :size="16" aria-hidden="true" />
      </button>
      <button
        class="graph-viz__tool"
        type="button"
        :aria-label="t('graph.fit_view')"
        :title="t('graph.fit_view')"
        @click="fitView()"
      >
        <Maximize :size="16" aria-hidden="true" />
      </button>
      <div class="graph-viz__depth-label">
        <span aria-hidden="true">{{ t('graph.depth') }}</span>
        <Select
          :model-value="String(depth)"
          class="graph-viz__depth"
          hide-label
          :label="t('graph.depth_label')"
          :options="[
            { value: '1', label: '1' },
            { value: '2', label: '2' },
            { value: '3', label: '3' },
            { value: '5', label: '5' },
            { value: '10', label: '10' }
          ]"
          @update:model-value="depth = Number($event)"
        />
      </div>
      <div class="graph-viz__filter-label">
        <span aria-hidden="true">{{ t('graph.type') }}</span>
        <Select
          v-model="nodeTypeFilter"
          class="graph-viz__filter"
          hide-label
          :label="t('graph.type_label')"
          :options="[
            { value: 'all', label: t('graph.all') },
            { value: 'class', label: t('graph.classes') },
            { value: 'property', label: t('graph.properties') },
            { value: 'individual', label: t('graph.individuals') }
          ]"
        />
      </div>
      <Select
        v-model="layout"
        class="graph-viz__layout"
        hide-label
        :label="t('graph.layout_label')"
        :options="[
          { value: 'dagre', label: 'Dagre' },
          { value: 'grid', label: t('graph.layout_grid') },
          { value: 'circular', label: t('graph.layout_circular') }
        ]"
      />
      <button
        type="button"
        class="graph-viz__tool graph-viz__tool--table"
        :aria-pressed="tableFallbackOpen"
        @click="toggleTableFallback"
      >
        {{ t('graph.table') }}
      </button>
    </div>

    <div class="graph-viz__canvas" ref="canvasRef">
      <VueFlow
        :nodes="flowNodes"
        :edges="flowEdges"
        @node-click="onNodeClick"
        :fit-view-on-init="true"
        :min-zoom="0.1"
        :max-zoom="3"
        :default-viewport="{ zoom: 1, x: 0, y: 0 }"
        class="graph-viz__flow"
        :aria-label="t('graph.graph_label')"
      >
        <template #node-ontology-class="nodeProps">
          <div
            class="graph-viz__flow-node graph-viz__flow-node--class"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
          >
            <span class="graph-viz__flow-node-icon">◆</span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #node-ontology-property="nodeProps">
          <div
            class="graph-viz__flow-node graph-viz__flow-node--property"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
          >
            <span class="graph-viz__flow-node-icon">◇</span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #node-ontology-individual="nodeProps">
          <div
            class="graph-viz__flow-node graph-viz__flow-node--individual"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
          >
            <span class="graph-viz__flow-node-icon">○</span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #edge-custom="edgeProps">
          <CustomEdge
            :id="edgeProps.id"
            :source-x="edgeProps.sourceX"
            :source-y="edgeProps.sourceY"
            :target-x="edgeProps.targetX"
            :target-y="edgeProps.targetY"
            :label="edgeProps.data?.label"
            :style="getEdgeStyle(edgeProps.data?.type)"
            @hover="onEdgeHover"
            @leave="onEdgeLeave"
          />
        </template>

        <Background :gap="20" variant="dots" />
      </VueFlow>
      <div
        v-if="graphTooltip"
        class="graph-viz__tooltip"
        role="tooltip"
        :style="{ left: `${graphTooltip.x}px`, top: `${graphTooltip.y}px` }"
      >
        {{ graphTooltip.label }}
      </div>
    </div>

    <!-- Status bar -->
    <div class="graph-viz__status">
      <span>{{ t('graph.nodes', { visible: String(visibleNodes.length), total: String(nodes.length) }) }}</span>
      <span>{{ t('graph.edges', { visible: String(visibleEdges.length), total: String(edges.length) }) }}</span>
    </div>

    <!-- Table fallback for accessibility -->
    <table v-if="tableFallbackOpen" class="graph-viz__table" :aria-label="t('graph.table_label')">
      <thead>
        <tr>
          <th scope="col">{{ t('graph.col_node') }}</th>
          <th scope="col">{{ t('graph.col_type') }}</th>
          <th scope="col">{{ t('graph.col_connections') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="node in nodes" :key="node.id">
          <td>{{ node.label }}</td>
          <td>{{ entityTypeLabel(node.type, t) }}</td>
          <td>{{ getEdgeCount(node.id) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import { entityTypeLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { Maximize, ZoomIn, ZoomOut } from '@lucide/vue'
import { Background } from '@vue-flow/background'
import { type Edge as FlowEdge, type Node, VueFlow, useVueFlow } from '@vue-flow/core'
import { computed, ref, watch } from 'vue'
import CustomEdge from './CustomEdge.vue'

import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'

interface GraphNode {
  id: string
  label: string
  type: 'class' | 'property' | 'individual'
  x: number
  y: number
  depth?: number
}

interface GraphEdge {
  source: string
  target: string
  type: 'subclass_of' | 'object_property' | 'datatype_property'
  label?: string
}

const { t } = useI18n()

const props = defineProps<{
  nodes: GraphNode[]
  edges: GraphEdge[]
  showTableFallback?: boolean
  maxDepth?: number
}>()

const emit = defineEmits<{
  'node-click': [node: GraphNode]
  'update:maxDepth': [depth: number]
}>()

// ── UI State ────────────────────────────────────────────────────────────────

const layout = ref('dagre')
const depth = ref(props.maxDepth ?? 3)
const nodeTypeFilter = ref('all')
const tableFallbackOpen = ref(Boolean(props.showTableFallback))
const canvasRef = ref<HTMLElement | null>(null)
const graphTooltip = ref<{ label: string; x: number; y: number } | null>(null)

function toggleTableFallback(): void {
  tableFallbackOpen.value = !tableFallbackOpen.value
  logUiEvent(
    'graph.fallback.open',
    { reason: tableFallbackOpen.value ? 'user_toggle' : 'user_close' },
    'debug'
  )
}

const { fitView, zoomIn, zoomOut } = useVueFlow()

// ── Node type mapping to Vue Flow node types ──────────────────────────────

function mapType(type: GraphNode['type']): string {
  if (type === 'class') return 'ontology-class'
  if (type === 'property') return 'ontology-property'
  return 'ontology-individual'
}

// ── Edge styling ─────────────────────────────────────────────────────────

function getEdgeStyle(edgeType?: string): Partial<CSSStyleDeclaration> {
  switch (edgeType) {
    case 'subclass_of':
      return { stroke: 'var(--primary)', strokeWidth: '2px' }
    case 'object_property':
      return {
        stroke: 'var(--status-warning)',
        strokeWidth: '2px',
        strokeDasharray: '5,5'
      }
    case 'datatype_property':
      return {
        stroke: 'var(--text-muted)',
        strokeWidth: '1px',
        strokeDasharray: '2,2'
      }
    default:
      return { stroke: 'var(--border-default)', strokeWidth: '1px' }
  }
}

// ── Filtering ───────────────────────────────────────────────────────────────

const visibleNodes = computed(() => {
  return props.nodes.filter((n) => {
    if (nodeTypeFilter.value !== 'all' && n.type !== nodeTypeFilter.value) return false
    if (depth.value < 10 && (n.depth ?? 0) > depth.value) return false
    return true
  })
})

const visibleNodeIds = computed(() => new Set(visibleNodes.value.map((n) => n.id)))

const visibleEdges = computed(() => {
  return props.edges.filter(
    (e) => visibleNodeIds.value.has(e.source) && visibleNodeIds.value.has(e.target)
  )
})

// ── Vue Flow conversion ────────────────────────────────────────────────────

const flowNodes = computed<Node[]>(() => {
  return visibleNodes.value.map((n) => ({
    id: n.id,
    type: mapType(n.type),
    position: { x: n.x, y: n.y },
    data: {
      label: n.label,
      type: n.type,
      depth: n.depth
    }
  }))
})

const flowEdges = computed<FlowEdge[]>(() => {
  return visibleEdges.value.map((e) => ({
    id: `${e.source}-${e.target}`,
    source: e.source,
    target: e.target,
    type: 'custom',
    data: { type: e.type, label: e.label }
  }))
})

function showTooltip(event: MouseEvent, label: string) {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const rawX = event.clientX - rect.left
  const halfTooltip = Math.min(170, rect.width / 2)
  const x = Math.min(Math.max(rawX, halfTooltip), Math.max(halfTooltip, rect.width - halfTooltip))
  graphTooltip.value = {
    label,
    x,
    y: event.clientY - rect.top
  }
}

function hideTooltip() {
  graphTooltip.value = null
}

function onEdgeHover(payload: { event: MouseEvent; label: string }) {
  showTooltip(payload.event, payload.label)
}

function onEdgeLeave() {
  hideTooltip()
}

function onNodeHover(event: MouseEvent, label: string) {
  if (label) showTooltip(event, label)
}

// ── Helpers ─────────────────────────────────────────────────────────────────

function getEdgeCount(nodeId: string): number {
  return props.edges.filter((e) => e.source === nodeId || e.target === nodeId).length
}

function onNodeClick(nodeMouseEvent: { node: Node }) {
  const node = nodeMouseEvent.node
  const original = props.nodes.find((n) => n.id === node.id)
  if (original) {
    logUiEvent('graph.interaction', { action: 'node_click', nodeKind: original.type }, 'debug')
    emit('node-click', original)
  }
}

// ── Depth watcher ─────────────────────────────────────────────────────────

watch(depth, (val) => {
  emit('update:maxDepth', val)
})
</script>

<style scoped>
.graph-viz {
  display: flex;
  flex-direction: column;
  height: 100%;
  position: relative;
}

.graph-viz__toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  background: var(--surface-secondary);
  border-bottom: 1px solid var(--border-default);
  flex-wrap: wrap;
}

.graph-viz__tool {
  min-width: var(--control-height-sm);
  height: var(--control-height-sm);
  padding: 0 var(--space-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  white-space: nowrap;
  transition: background-color var(--transition-fast);
}

.graph-viz__tool:hover {
  background: var(--surface-hover);
}

.graph-viz__tool:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.graph-viz__depth-label,
.graph-viz__filter-label {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.graph-viz__depth,
.graph-viz__filter {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  background: var(--card);
  color: var(--text-primary);
}

.graph-viz__layout {
  margin-left: auto;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.graph-viz__canvas {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: var(--surface-secondary);
}

.graph-viz__flow {
  width: 100%;
  height: 100%;
}

.graph-viz__tooltip {
  position: absolute;
  z-index: 20;
  max-width: 340px;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-overlay);
  color: var(--text-primary);
  box-shadow: var(--shadow-md);
  font-size: var(--font-size-xs);
  line-height: 1.35;
  pointer-events: none;
  transform: translate(-50%, 12px);
}

/* Custom node styles for Vue Flow */
:deep(.graph-viz__flow-node) {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: var(--card);
  color: var(--text-primary);
  border: 2px solid var(--border-default);
  border-radius: var(--radius-lg);
  cursor: pointer;
  font-size: var(--font-size-sm);
  white-space: nowrap;
  user-select: none;
  transition: border-color 0.15s, box-shadow 0.15s;
  min-width: 80px;
  max-width: 200px;
}

:deep(.graph-viz__flow-node:hover) {
  border-color: var(--primary);
  box-shadow: var(--shadow-md);
  z-index: 10;
}

:deep(.graph-viz__flow-node--class) {
  border-left: 3px solid var(--primary);
}

:deep(.graph-viz__flow-node--property) {
  border-left: 3px solid var(--accent);
}

:deep(.graph-viz__flow-node--individual) {
  border-left: 3px solid var(--status-info);
}

:deep(.graph-viz__flow-node-icon) {
  font-size: var(--font-size-xs);
  flex-shrink: 0;
}

:deep(.graph-viz__flow-node--class .graph-viz__flow-node-icon) {
  color: var(--primary);
}

:deep(.graph-viz__flow-node--property .graph-viz__flow-node-icon) {
  color: var(--accent);
}

:deep(.graph-viz__flow-node--individual .graph-viz__flow-node-icon) {
  color: var(--status-info);
}

:deep(.graph-viz__flow-node-label) {
  overflow: hidden;
  text-overflow: ellipsis;
}

.graph-viz__status {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  padding: var(--space-1) var(--space-3);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  background: var(--card);
  border-top: 1px solid var(--border-default);
}

@media (max-width: 640px) {
  .graph-viz__toolbar {
    gap: var(--space-1);
    padding: var(--space-1);
  }

  .graph-viz__layout {
    margin-left: 0;
  }
}

.graph-viz__table {
  margin-top: var(--space-4);
  font-size: var(--font-size-sm);
}
</style>
