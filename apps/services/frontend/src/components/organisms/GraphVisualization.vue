<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism GraphVisualization component — interactive 2D/3D graph with neighborhood scope, real layout and legend -->
<template>
  <div
    :class="['graph-viz', { 'graph-viz--expanded': expanded }]"
    role="region"
    :aria-label="t('graph.region_label')"
  >
    <div
      v-if="viewMode !== 'table'"
      class="graph-viz__toolbar"
      role="toolbar"
      :aria-label="t('graph.toolbar_label')"
    >
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.zoom_in')"
        :title="t('graph.zoom_in')"
        :data-tooltip="t('editor_tooltips.graph_zoom_in')"
        @click="handleZoomIn"
      >
        <ZoomIn :size="16" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.zoom_out')"
        :title="t('graph.zoom_out')"
        :data-tooltip="t('editor_tooltips.graph_zoom_out')"
        @click="handleZoomOut"
      >
        <ZoomOut :size="16" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.fit_view')"
        :title="t('graph.fit_view')"
        :data-tooltip="t('editor_tooltips.graph_fit_view')"
        @click="handleFitView"
      >
        <Maximize :size="16" aria-hidden="true" />
      </IconButton>
      <IconButton
        ref="expandToggleRef"
        size="sm"
        class="graph-viz__tool graph-viz__tool--expand"
        data-testid="graph-expand-toggle"
        :label="expanded ? t('graph.collapse') : t('graph.expand')"
        :title="expanded ? t('graph.collapse') : t('graph.expand')"
        :data-tooltip="expanded ? t('editor_tooltips.graph_collapse') : t('editor_tooltips.graph_expand')"
        :pressed="expanded"
        @click="toggleExpand"
      >
        <Minimize2 v-if="expanded" :size="16" aria-hidden="true" />
        <Maximize2 v-else :size="16" aria-hidden="true" />
      </IconButton>

      <template v-if="!externalControls">
        <SegmentedControl
          class="graph-viz__segmented"
          data-testid="graph-kind-toggle"
          :model-value="currentGraphKind"
          :options="graphKindOptions"
          :label="t('graph.kind_label')"
          @update:model-value="onGraphKindChange"
        />
        <SegmentedControl
          class="graph-viz__segmented"
          data-testid="graph-view-toggle"
          :model-value="viewMode"
          :options="viewModeOptions"
          :label="t('graph.view_mode_label')"
          @update:model-value="onViewModeChange"
        />
        <div class="graph-viz__depth-label">
          <span aria-hidden="true">{{ t('graph.depth') }}</span>
          <Select
            :model-value="String(neighborhoodDepthValue)"
            class="graph-viz__depth"
            data-testid="graph-depth"
            hide-label
            :label="t('graph.depth_label')"
            :data-tooltip="t('editor_tooltips.graph_depth')"
            :options="depthOptions"
            @update:model-value="onNeighborhoodDepthChange"
          />
        </div>
        <div class="graph-viz__filter-label">
          <span aria-hidden="true">{{ t('graph.type') }}</span>
          <Select
            v-model="nodeTypeFilter"
            class="graph-viz__filter"
            hide-label
            :label="t('graph.type_label')"
            :data-tooltip="t('editor_tooltips.graph_type_filter')"
            :options="[
              { value: 'all', label: t('graph.all') },
              { value: 'class', label: t('graph.classes') },
              { value: 'property', label: t('graph.properties') },
              { value: 'individual', label: t('graph.individuals') }
            ]"
          />
        </div>
      </template>
      <IconButton
        size="sm"
        data-testid="graph-legend-toggle"
        :label="t('graph.legend_label')"
        :title="t('graph.legend_label')"
        :data-tooltip="t('editor_tooltips.graph_legend')"
        :pressed="legendOpen"
        @click="toggleLegend"
      >
        <Info :size="16" aria-hidden="true" />
      </IconButton>
    </div>

    <p
      v-if="!webglSupported"
      class="graph-viz__webgl-note"
      role="status"
      data-testid="graph-webgl-unavailable"
    >
      {{ t('graph.webgl_unavailable') }}
    </p>

    <div
      v-if="viewMode !== 'table' && legendOpen"
      class="graph-viz__legend"
      role="list"
      :aria-label="t('graph.legend_label')"
      data-testid="graph-legend"
    >
      <span class="graph-viz__legend-item" role="listitem">
        <span class="graph-viz__legend-line graph-viz__legend-line--subclass" aria-hidden="true"></span>
        {{ t('graph.legend_subclass') }}
      </span>
      <span class="graph-viz__legend-item" role="listitem">
        <span class="graph-viz__legend-line graph-viz__legend-line--object" aria-hidden="true"></span>
        {{ t('graph.legend_object_property') }}
      </span>
      <span class="graph-viz__legend-item" role="listitem">
        <span class="graph-viz__legend-line graph-viz__legend-line--datatype" aria-hidden="true"></span>
        {{ t('graph.legend_datatype_property') }}
      </span>
    </div>

    <div
      v-if="viewMode === 'table'"
      class="graph-viz__table-wrap"
      data-testid="graph-navigation-table"
    >
      <table class="graph-viz__table" :aria-label="t('graph.table_label')">
        <thead>
          <tr>
            <th scope="col">{{ t('graph.col_node') }}</th>
            <th scope="col">{{ t('graph.col_type') }}</th>
            <th scope="col">{{ t('graph.col_distance') }}</th>
            <th scope="col">{{ t('graph.col_connections') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="row in tableRows"
            :key="row.node.id"
            tabindex="0"
            :class="{ 'graph-viz__table-row--selected': row.selected }"
            :aria-current="row.selected ? 'true' : undefined"
            @click="onTableRowClick(row.node)"
            @keydown.enter.stop.prevent="onTableRowClick(row.node)"
            @keydown.space.stop.prevent="onTableRowClick(row.node)"
          >
            <td>{{ row.node.label }}</td>
            <td>{{ entityTypeLabel(row.node.type, t) }}</td>
            <td>{{ row.distance }}</td>
            <td>{{ row.connections }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-else class="graph-viz__canvas" ref="canvasRef">
      <Graph3DCanvas
        v-if="viewMode === '3d'"
        ref="graph3dRef"
        :nodes="positionedNodes"
        :edges="visibleEdges"
        :selected-node-id="selectedNodeId"
        @node-click="onNodeClick3D"
        @edge-hover="on3DEdgeHover"
        @edge-leave="onEdgeLeave"
        @context-lost="on3DContextLost"
      />
      <VueFlow
        v-else
        :nodes="flowNodes"
        :edges="flowEdges"
        @node-click="onNodeClick"
        :fit-view-on-init="true"
        :min-zoom="0.1"
        :max-zoom="3"
        :default-viewport="{ zoom: 1, x: 0, y: 0 }"
        :class="['graph-viz__flow', { 'graph-viz__flow--animated': hasLaidOut }]"
        :aria-label="t('graph.graph_label')"
      >
        <template #node-ontology-class="nodeProps">
          <div
            :class="[
              'graph-viz__flow-node',
              'graph-viz__flow-node--class',
              { 'graph-viz__flow-node--selected': nodeProps.data.selected }
            ]"
            :data-selected="nodeProps.data.selected ? 'true' : undefined"
            :aria-current="nodeProps.data.selected ? 'true' : undefined"
            tabindex="0"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
            @keydown.enter.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
            @keydown.space.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
          >
            <span class="graph-viz__flow-node-circle">
              <Shapes :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            </span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #node-ontology-property="nodeProps">
          <div
            :class="[
              'graph-viz__flow-node',
              'graph-viz__flow-node--property',
              { 'graph-viz__flow-node--selected': nodeProps.data.selected }
            ]"
            :data-selected="nodeProps.data.selected ? 'true' : undefined"
            :aria-current="nodeProps.data.selected ? 'true' : undefined"
            tabindex="0"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
            @keydown.enter.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
            @keydown.space.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
          >
            <span class="graph-viz__flow-node-circle">
              <Workflow :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            </span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #node-ontology-individual="nodeProps">
          <div
            :class="[
              'graph-viz__flow-node',
              'graph-viz__flow-node--individual',
              { 'graph-viz__flow-node--selected': nodeProps.data.selected }
            ]"
            :data-selected="nodeProps.data.selected ? 'true' : undefined"
            :aria-current="nodeProps.data.selected ? 'true' : undefined"
            tabindex="0"
            @mouseenter="onNodeHover($event, nodeProps.data.label)"
            @mousemove="onNodeHover($event, nodeProps.data.label)"
            @mouseleave="hideTooltip"
            @keydown.enter.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
            @keydown.space.stop.prevent="onNodeKeyActivate(nodeProps.data.id)"
          >
            <span class="graph-viz__flow-node-circle">
              <Circle :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            </span>
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
          </div>
        </template>
        <template #edge-custom="edgeProps">
          <CustomEdge
            :id="edgeProps.id"
            :source-x="edgeProps.data?.liveSourceX ?? nodeCenterX(edgeProps.source, edgeProps.sourceNode, edgeProps.sourceX, edgeProps.data?.nodeWidth)"
            :source-y="edgeProps.data?.liveSourceY ?? nodeCenterY(edgeProps.source, edgeProps.sourceNode, edgeProps.sourceY, 'source', edgeProps.data?.nodeHeight)"
            :target-x="edgeProps.data?.liveTargetX ?? nodeCenterX(edgeProps.target, edgeProps.targetNode, edgeProps.targetX, edgeProps.data?.nodeWidth)"
            :target-y="edgeProps.data?.liveTargetY ?? nodeCenterY(edgeProps.target, edgeProps.targetNode, edgeProps.targetY, 'target', edgeProps.data?.nodeHeight)"
            :source-width="edgeProps.data?.nodeWidth"
            :source-height="edgeProps.data?.nodeHeight"
            :target-width="edgeProps.data?.nodeWidth"
            :target-height="edgeProps.data?.nodeHeight"
            :source-radius="edgeProps.data?.nodeRadius"
            :target-radius="edgeProps.data?.nodeRadius"
            :label="edgeProps.data?.label"
            :style="getEdgeStyle(edgeProps.data?.type)"
            @hover="onEdgeHover"
            @leave="onEdgeLeave"
          />
        </template>

        <Background :gap="20" variant="dots" />
      </VueFlow>
      <div
        v-if="showNeighborhoodEmpty"
        class="graph-viz__empty"
        role="status"
        data-testid="graph-neighborhood-empty"
      >
        {{ t('graph.neighborhood_empty') }}
      </div>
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
      <span>{{ t('graph.nodes', { visible: String(visibleNodes.length), total: String(scopedNodes.length) }) }}</span>
      <span>{{ t('graph.edges', { visible: String(visibleEdges.length), total: String(scopedEdges.length) }) }}</span>
    </div>

  </div>
</template>

<script setup lang="ts">
import SegmentedControl from '@/components/layout/SegmentedControl.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import type { GraphEdge, GraphKind, GraphNode, GraphViewMode } from '@/types/graph'
import { prefersReducedMotion, supportsWebGL } from '@/utils/graphEnvironment'
import { layoutGraph, layoutGraphAsync } from '@/utils/graphLayout'
import { computeNeighborhood, filterVisibleGraph } from '@/utils/graphNeighborhood'
import { entityTypeLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import {
  Circle,
  Info,
  Maximize,
  Maximize2,
  Minimize2,
  Shapes,
  Workflow,
  ZoomIn,
  ZoomOut
} from '@lucide/vue'
import { Background } from '@vue-flow/background'
import { type Edge as FlowEdge, type Node, VueFlow, useVueFlow } from '@vue-flow/core'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch
} from 'vue'
import CustomEdge from './CustomEdge.vue'

import '@vue-flow/core/dist/style.css'
import '@vue-flow/core/dist/theme-default.css'

const Graph3DCanvas = defineAsyncComponent(() => import('./Graph3DCanvas.vue'))

const props = withDefaults(
  defineProps<{
    nodes: GraphNode[]
    edges: GraphEdge[]
    selectedNodeId?: string | null
    graphKind?: GraphKind
    neighborhoodDepth?: number | 'all'
    viewMode?: GraphViewMode
    externalControls?: boolean
  }>(),
  {
    selectedNodeId: null,
    graphKind: 'tbox',
    neighborhoodDepth: 1,
    externalControls: false
  }
)

const NODE_WIDTH = 160
const NODE_HEIGHT = 72
const NODE_CIRCLE_RADIUS = 20

const emit = defineEmits<{
  'node-click': [node: GraphNode]
  'update:graphKind': [kind: GraphKind]
  'update:neighborhoodDepth': [depth: number | 'all']
  'update:viewMode': [mode: GraphViewMode]
}>()

const { t } = useI18n()

// ── UI State ────────────────────────────────────────────────────────────────

const nodeTypeFilter = ref('all')
const canvasRef = ref<HTMLElement | null>(null)
const graphTooltip = ref<{ label: string; x: number; y: number } | null>(null)
const liveNodePositions = ref<Record<string, { x: number; y: number }>>({})
const hasLaidOut = ref(false)
const legendOpen = ref(true)
const expanded = ref(false)
const expandToggleRef = ref<{ focus: () => void } | null>(null)

const webglSupported = ref(supportsWebGL())
const viewMode = ref<GraphViewMode>('2d')
const currentGraphKind = ref<GraphKind>(props.graphKind)
const neighborhoodDepthValue = ref<number | 'all'>(props.neighborhoodDepth ?? 1)

const depthOptions = computed(() => [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '5', label: '5' },
  { value: '10', label: '10' },
  { value: 'all', label: t('graph.depth_all') }
])

const graphKindOptions = computed(() => [
  { value: 'tbox', label: t('graph.kind_tbox') },
  { value: 'abox', label: t('graph.kind_abox') }
])

const viewModeOptions = computed(() => [
  { value: '2d', label: t('graph.view_2d') },
  { value: '3d', label: t('graph.view_3d'), disabled: !webglSupported.value },
  { value: 'table', label: t('graph.view_table') }
])

function readStoredViewMode(): GraphViewMode {
  try {
    const stored = localStorage.getItem('vedo.graph.viewMode')
    if (stored === '2d' || stored === '3d' || stored === 'table') return stored
  } catch {
    // ignore storage failures
  }
  return '2d'
}

const requestedViewMode = props.viewMode ?? readStoredViewMode()
if (requestedViewMode === '3d' && !webglSupported.value) {
  viewMode.value = '2d'
  logUiEvent('graph.view_mode.change', { mode: '2d', source: 'fallback' }, 'debug')
} else {
  viewMode.value = requestedViewMode
}

watch(
  () => props.viewMode,
  (mode) => {
    if (!mode) return
    if (mode === '3d' && !webglSupported.value) {
      viewMode.value = '2d'
      emit('update:viewMode', '2d')
      logUiEvent('graph.view_mode.change', { mode: '2d', source: 'fallback' }, 'debug')
      return
    }
    viewMode.value = mode
  }
)

watch(
  () => props.graphKind,
  (kind) => {
    currentGraphKind.value = kind
  }
)

watch(
  () => props.neighborhoodDepth,
  (value) => {
    neighborhoodDepthValue.value = value
  }
)

watch(viewMode, (mode) => {
  try {
    localStorage.setItem('vedo.graph.viewMode', mode)
  } catch {
    // ignore storage failures
  }
})

const { fitView, zoomIn, zoomOut, onNodesChange } = useVueFlow()
const graph3dRef = ref<{
  zoomIn: () => void
  zoomOut: () => void
  fitView: () => void
} | null>(null)

function handleZoomIn(): void {
  if (viewMode.value === '3d') graph3dRef.value?.zoomIn()
  else zoomIn()
}

function handleZoomOut(): void {
  if (viewMode.value === '3d') graph3dRef.value?.zoomOut()
  else zoomOut()
}

function handleFitView(): void {
  if (viewMode.value === '3d') {
    graph3dRef.value?.fitView()
    return
  }
  fitView({ padding: 0.15, maxZoom: 1.1, duration: prefersReducedMotion() ? 0 : 320 })
}

onNodesChange((changes) => {
  let next: Record<string, { x: number; y: number }> | null = null
  for (const change of changes) {
    if (change.type !== 'position' || !change.id) continue
    if (change.dragging && change.position) {
      next ??= { ...liveNodePositions.value }
      next[change.id] = { x: change.position.x, y: change.position.y }
    } else if (change.dragging === false && liveNodePositions.value[change.id]) {
      const id = change.id
      void nextTick(() => {
        if (!liveNodePositions.value[id]) return
        const updated = { ...liveNodePositions.value }
        delete updated[id]
        liveNodePositions.value = updated
      })
    }
  }
  if (next) liveNodePositions.value = next
})

// ── Selected-entity neighborhood and filtering ────────────────────────────

const scopedGraph = computed(() =>
  computeNeighborhood({
    nodes: props.nodes,
    edges: props.edges,
    rootId: props.selectedNodeId,
    depth:
      neighborhoodDepthValue.value === 'all'
        ? Number.POSITIVE_INFINITY
        : neighborhoodDepthValue.value
  })
)

const scopedNodes = computed(() => scopedGraph.value.nodes)
const scopedEdges = computed(() => scopedGraph.value.edges)

const neighborhoodHasRoot = computed(
  () =>
    Boolean(props.selectedNodeId) && props.nodes.some((node) => node.id === props.selectedNodeId)
)
const showNeighborhoodEmpty = computed(() => !neighborhoodHasRoot.value)

const filteredGraph = computed(() =>
  filterVisibleGraph(scopedNodes.value, scopedEdges.value, {
    typeFilter: nodeTypeFilter.value
  })
)
const visibleNodes = computed(() => filteredGraph.value.nodes)
const visibleEdges = computed(() => filteredGraph.value.edges)

// ── Real deterministic layout ──────────────────────────────────────────────

const positionedNodes = ref<GraphNode[]>([])
let layoutToken = 0

async function recomputeLayout(): Promise<void> {
  const token = ++layoutToken
  const started = performance.now()
  const options = {
    direction: currentGraphKind.value === 'tbox' ? ('TB' as const) : ('LR' as const),
    centerNodeId: props.selectedNodeId ?? null
  }
  let result: GraphNode[]
  if (visibleNodes.value.length > 300) {
    result = await layoutGraphAsync(visibleNodes.value, visibleEdges.value, 'radial', options)
  } else {
    result = layoutGraph(visibleNodes.value, visibleEdges.value, 'radial', options)
  }
  if (token !== layoutToken) return
  const firstLayout = !hasLaidOut.value
  positionedNodes.value = result
  if (firstLayout) {
    await nextTick()
    hasLaidOut.value = true
  }
  logUiEvent(
    'graph.layout.change',
    {
      layout: 'radial',
      nodes: visibleNodes.value.length,
      edges: visibleEdges.value.length,
      durationMs: Math.round(performance.now() - started)
    },
    'debug'
  )
  await nextTick()
  fitView({ padding: 0.15, maxZoom: 1.1, duration: prefersReducedMotion() ? 0 : 320 })
}

watch(
  [
    visibleNodes,
    visibleEdges,
    () => props.selectedNodeId,
    neighborhoodDepthValue,
    currentGraphKind
  ],
  () => {
    void recomputeLayout()
  },
  { immediate: true }
)

// ── Controls ───────────────────────────────────────────────────────────────

function onGraphKindChange(value: string): void {
  const kind: GraphKind = value === 'abox' ? 'abox' : 'tbox'
  currentGraphKind.value = kind
  emit('update:graphKind', kind)
  logUiEvent('graph.kind.change', { kind }, 'debug')
}

function onViewModeChange(value: string): void {
  const mode: GraphViewMode = value === '3d' ? '3d' : value === 'table' ? 'table' : '2d'
  if (mode === '3d' && !webglSupported.value) {
    logUiEvent('graph.view_mode.change', { mode: '2d', source: 'fallback' }, 'debug')
    return
  }
  viewMode.value = mode
  emit('update:viewMode', mode)
  logUiEvent('graph.view_mode.change', { mode, source: 'toolbar' }, 'debug')
}

function onNeighborhoodDepthChange(value: string): void {
  const next: number | 'all' = value === 'all' ? 'all' : Number(value) || 1
  neighborhoodDepthValue.value = next
  emit('update:neighborhoodDepth', next)
}

function onNodeKeyActivate(nodeId: string): void {
  const original = props.nodes.find((node) => node.id === nodeId)
  if (original) {
    logUiEvent('graph.interaction', { action: 'node_click', nodeKind: original.type }, 'debug')
    emit('node-click', original)
  }
}

function toggleLegend(): void {
  legendOpen.value = !legendOpen.value
  logUiEvent('graph.legend.toggle', { open: legendOpen.value }, 'debug')
}

function toggleExpand(): void {
  expanded.value = !expanded.value
  logUiEvent('graph.expand.toggle', { expanded: expanded.value }, 'debug')
  void nextTick(() => {
    handleFitView()
  })
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !expanded.value) return
  expanded.value = false
  logUiEvent('graph.expand.toggle', { expanded: false, input: 'escape' }, 'debug')
  void nextTick(() => expandToggleRef.value?.focus())
}

function on3DContextLost(): void {
  webglSupported.value = false
  viewMode.value = '2d'
  logUiEvent('graph.view_mode.change', { mode: '2d', source: 'fallback' }, 'debug')
}

onMounted(() => {
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleDocumentKeydown)
})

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

// ── Vue Flow conversion ────────────────────────────────────────────────────

const flowNodes = computed<Node[]>(() => {
  const positioned = new Map(positionedNodes.value.map((node) => [node.id, node]))
  return visibleNodes.value.map((n) => {
    const pos = positioned.get(n.id) ?? n
    return {
      id: n.id,
      type: mapType(n.type),
      position: { x: pos.x, y: pos.y },
      data: {
        id: n.id,
        label: n.label,
        type: n.type,
        depth: n.depth,
        width: NODE_WIDTH,
        height: NODE_HEIGHT,
        selected: props.selectedNodeId === n.id
      }
    }
  })
})

type FlowNodePosition = {
  computedPosition?: { x: number; y: number }
  position?: { x: number; y: number }
}

function nodeCenterX(
  id: string | undefined,
  node: FlowNodePosition | undefined,
  fallbackX: number,
  width = NODE_WIDTH
): number {
  const live = id ? liveNodePositions.value[id] : undefined
  const x = live?.x ?? node?.computedPosition?.x ?? node?.position?.x
  return typeof x === 'number' ? x + width / 2 : fallbackX
}

function nodeCenterY(
  id: string | undefined,
  node: FlowNodePosition | undefined,
  fallbackY: number,
  role: 'source' | 'target',
  height = NODE_HEIGHT
): number {
  const live = id ? liveNodePositions.value[id] : undefined
  const y = live?.y ?? node?.computedPosition?.y ?? node?.position?.y
  if (typeof y === 'number') return y + height / 2
  return role === 'source' ? fallbackY - height / 2 : fallbackY + height / 2
}

const flowEdges = computed<FlowEdge[]>(() => {
  const live = liveNodePositions.value
  return visibleEdges.value.map((e) => {
    const sourceLive = live[e.source]
    const targetLive = live[e.target]
    return {
      id: `${e.source}-${e.target}`,
      source: e.source,
      target: e.target,
      type: 'custom',
      data: {
        type: e.type,
        label: e.label,
        nodeWidth: NODE_WIDTH,
        nodeHeight: NODE_HEIGHT,
        nodeRadius: NODE_CIRCLE_RADIUS,
        liveSourceX: sourceLive ? sourceLive.x + NODE_WIDTH / 2 : undefined,
        liveSourceY: sourceLive ? sourceLive.y + NODE_HEIGHT / 2 : undefined,
        liveTargetX: targetLive ? targetLive.x + NODE_WIDTH / 2 : undefined,
        liveTargetY: targetLive ? targetLive.y + NODE_HEIGHT / 2 : undefined
      }
    }
  })
})

const tableRows = computed(() => {
  const distances = scopedGraph.value.distances
  return visibleNodes.value
    .map((node) => ({
      node,
      selected: props.selectedNodeId === node.id,
      distance: distances.has(node.id) ? String(distances.get(node.id)) : '—',
      connections: getEdgeCount(node.id)
    }))
    .sort((left, right) => {
      if (left.selected !== right.selected) return left.selected ? -1 : 1
      const leftDistance = Number(left.distance)
      const rightDistance = Number(right.distance)
      if (
        !Number.isNaN(leftDistance) &&
        !Number.isNaN(rightDistance) &&
        leftDistance !== rightDistance
      ) {
        return leftDistance - rightDistance
      }
      return left.node.label.localeCompare(right.node.label)
    })
})

function showTooltipAt(clientX: number, clientY: number, label: string) {
  const canvas = canvasRef.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  const rawX = clientX - rect.left
  const halfTooltip = Math.min(170, rect.width / 2)
  const x = Math.min(Math.max(rawX, halfTooltip), Math.max(halfTooltip, rect.width - halfTooltip))
  graphTooltip.value = {
    label,
    x,
    y: clientY - rect.top
  }
}

function showTooltip(event: MouseEvent, label: string) {
  showTooltipAt(event.clientX, event.clientY, label)
}

function on3DEdgeHover(payload: { clientX: number; clientY: number; label: string }) {
  showTooltipAt(payload.clientX, payload.clientY, payload.label)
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
  return visibleEdges.value.filter((e) => e.source === nodeId || e.target === nodeId).length
}

function onNodeClick(nodeMouseEvent: { node: Node }) {
  const node = nodeMouseEvent.node
  const original = props.nodes.find((n) => n.id === node.id)
  if (!original) return
  logUiEvent('graph.interaction', { action: 'node_click', nodeKind: original.type }, 'debug')
  emit('node-click', original)
}

function onNodeClick3D(node: GraphNode): void {
  logUiEvent(
    'graph.interaction',
    { action: 'node_click', nodeKind: node.type, mode: '3d' },
    'debug'
  )
  emit('node-click', node)
}

function onTableRowClick(node: GraphNode): void {
  logUiEvent(
    'graph.interaction',
    { action: 'node_click', nodeKind: node.type, mode: 'table' },
    'debug'
  )
  emit('node-click', node)
}
</script>

<style scoped>
.graph-viz {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  position: relative;
}

.graph-viz--expanded {
  position: fixed;
  inset: var(--space-4);
  z-index: var(--z-modal);
  background: var(--background);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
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
  flex: 0 0 auto;
}

.graph-viz__segmented {
  flex: 0 0 auto;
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
  min-width: 64px;
}

.graph-viz__layout {
  margin-left: auto;
  min-width: 110px;
}

.graph-viz__webgl-note {
  margin: 0;
  padding: var(--space-1) var(--space-3);
  background: var(--status-warning-bg);
  color: var(--warning);
  font-size: var(--font-size-xs);
}

.graph-viz__legend {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  background: var(--card);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.graph-viz__legend-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.graph-viz__legend-line {
  display: inline-block;
  width: 22px;
  height: 0;
  border-top: 2px solid var(--primary);
}

.graph-viz__legend-line--object {
  border-top-style: dashed;
  border-top-color: var(--status-warning);
}

.graph-viz__legend-line--datatype {
  border-top-style: dotted;
  border-top-color: var(--text-muted);
}

.graph-viz__canvas {
  flex: 1;
  min-height: 0;
  position: relative;
  overflow: hidden;
  background: var(--surface-secondary);
}

.graph-viz__flow {
  width: 100%;
  height: 100%;
}

.graph-viz__empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  text-align: center;
  pointer-events: none;
}

.graph-viz__tooltip {
  position: absolute;
  z-index: 20;
  max-width: 420px;
  white-space: nowrap;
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

@media (prefers-reduced-motion: no-preference) {
  :deep(.graph-viz__flow--animated .vue-flow__node) {
    transition: transform 360ms cubic-bezier(0.22, 1, 0.36, 1);
  }
}

/* Custom node styles for Vue Flow: circular node + floating label */
:deep(.graph-viz__flow-node) {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 160px;
  height: 72px;
  color: var(--text-primary);
  cursor: pointer;
  font-size: var(--font-size-xs);
  white-space: nowrap;
  user-select: none;
}

:deep(.graph-viz__flow-node-circle) {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 40px;
  height: 40px;
  border: 2px solid var(--border-default);
  border-radius: 50%;
  background: var(--card);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.15s, background-color 0.15s, box-shadow 0.15s;
}

:deep(.graph-viz__flow-node:hover .graph-viz__flow-node-circle),
:deep(.graph-viz__flow-node:focus-visible .graph-viz__flow-node-circle) {
  border-color: var(--primary);
  box-shadow: var(--shadow-md);
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

:deep(.graph-viz__flow-node:hover) {
  z-index: 10;
}

:deep(.graph-viz__flow-node:focus-visible) {
  outline: none;
}

:deep(.graph-viz__flow-node--selected) {
  z-index: 11;
}

:deep(.graph-viz__flow-node--selected .graph-viz__flow-node-circle) {
  border-color: var(--primary);
  background: var(--primary-muted);
  box-shadow: var(--focus-ring), var(--shadow-md);
  outline: 3px solid var(--primary);
  outline-offset: 2px;
}

:deep(.graph-viz__flow-node--selected .graph-viz__flow-node-label) {
  border-color: var(--primary);
  color: var(--primary-text);
  font-weight: var(--font-weight-semibold);
}

:deep(.graph-viz__flow-node-icon) {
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
  position: absolute;
  top: calc(50% + 24px);
  left: 50%;
  max-width: 220px;
  padding: 1px 6px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--text-primary);
  font-size: var(--font-size-xs);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
  transform: translateX(-50%);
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

.graph-viz__table-wrap {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--space-3);
  background: var(--surface-secondary);
}

.graph-viz__table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--font-size-sm);
}

.graph-viz__table th,
.graph-viz__table td {
  padding: var(--space-2) var(--space-3);
  text-align: left;
  border-bottom: 1px solid var(--border-default);
}

.graph-viz__table tbody tr {
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.graph-viz__table tbody tr:hover {
  background: var(--surface-hover);
}

.graph-viz__table tbody tr:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.graph-viz__table-row--selected {
  background: var(--primary-muted);
  font-weight: var(--font-weight-semibold);
}
</style>
