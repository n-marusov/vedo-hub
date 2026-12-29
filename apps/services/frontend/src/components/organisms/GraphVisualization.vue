<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism GraphVisualization component — interactive 2D/3D graph with neighborhood scope, real layout and legend -->
<template>
  <div
    :class="['graph-viz', { 'graph-viz--expanded': expanded }]"
    role="region"
    :aria-label="t('graph.region_label')"
  >
    <div class="graph-viz__toolbar" role="toolbar" :aria-label="t('graph.toolbar_label')">
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.zoom_in')"
        :title="t('graph.zoom_in')"
        @click="zoomIn()"
      >
        <ZoomIn :size="16" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.zoom_out')"
        :title="t('graph.zoom_out')"
        @click="zoomOut()"
      >
        <ZoomOut :size="16" aria-hidden="true" />
      </IconButton>
      <IconButton
        size="sm"
        class="graph-viz__tool"
        :label="t('graph.fit_view')"
        :title="t('graph.fit_view')"
        @click="fitView()"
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
        <SegmentedControl
          v-if="viewMode === '2d'"
          class="graph-viz__segmented"
          data-testid="graph-scope-toggle"
          :model-value="currentScope"
          :options="scopeOptions"
          :label="t('graph.scope_label')"
          @update:model-value="onScopeChange"
        />
      </template>

      <div
        v-if="!externalControls && viewMode === '2d' && currentScope === 'neighborhood'"
        class="graph-viz__depth-label"
      >
        <span aria-hidden="true">{{ t('graph.neighborhood_depth') }}</span>
        <Select
          :model-value="String(neighborhoodDepthValue)"
          class="graph-viz__depth"
          data-testid="graph-neighborhood-depth"
          hide-label
          :label="t('graph.neighborhood_depth')"
          :options="depthOptions"
          @update:model-value="onNeighborhoodDepthChange"
        />
      </div>
      <div class="graph-viz__depth-label">
        <span aria-hidden="true">{{ t('graph.depth') }}</span>
        <Select
          :model-value="String(currentDepthValue)"
          class="graph-viz__depth"
          data-testid="graph-depth"
          hide-label
          :label="t('graph.depth_label')"
          :options="depthOptions"
          @update:model-value="onDepthChange"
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
        data-testid="graph-layout-select"
        hide-label
        :label="t('graph.layout_label')"
        :options="[
          { value: 'dagre', label: t('graph.layout_dagre') },
          { value: 'grid', label: t('graph.layout_grid') },
          { value: 'circular', label: t('graph.layout_circular') }
        ]"
      />
      <GhostButton
        size="sm"
        class="graph-viz__tool graph-viz__tool--table"
        :aria-pressed="tableFallbackOpen"
        @click="toggleTableFallback"
      >
        {{ t('graph.table') }}
      </GhostButton>
      <IconButton
        size="sm"
        data-testid="graph-legend-toggle"
        :label="t('graph.legend_label')"
        :title="t('graph.legend_label')"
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
      v-if="legendOpen"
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

    <div class="graph-viz__canvas" ref="canvasRef">
      <Graph3DCanvas
        v-if="viewMode === '3d'"
        :nodes="positionedNodes"
        :edges="visibleEdges"
        :selected-node-id="selectedNodeId"
        @node-click="onNodeClick3D"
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
        class="graph-viz__flow"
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
            <Shapes :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
            <button
              v-if="currentScope === 'neighborhood'"
              type="button"
              class="graph-viz__node-toggle"
              :data-testid="`graph-node-toggle-${nodeProps.data.id}`"
              :aria-expanded="expandedNodeIds.has(nodeProps.data.id)"
              :aria-label="
                expandedNodeIds.has(nodeProps.data.id)
                  ? t('graph.node_collapse')
                  : t('graph.node_expand')
              "
              @click.stop="toggleNodeExpansion(nodeProps.data.id)"
            >
              <ChevronDown v-if="expandedNodeIds.has(nodeProps.data.id)" :size="12" aria-hidden="true" />
              <ChevronRight v-else :size="12" aria-hidden="true" />
            </button>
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
            <Workflow :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
            <button
              v-if="currentScope === 'neighborhood'"
              type="button"
              class="graph-viz__node-toggle"
              :data-testid="`graph-node-toggle-${nodeProps.data.id}`"
              :aria-expanded="expandedNodeIds.has(nodeProps.data.id)"
              :aria-label="
                expandedNodeIds.has(nodeProps.data.id)
                  ? t('graph.node_collapse')
                  : t('graph.node_expand')
              "
              @click.stop="toggleNodeExpansion(nodeProps.data.id)"
            >
              <ChevronDown v-if="expandedNodeIds.has(nodeProps.data.id)" :size="12" aria-hidden="true" />
              <ChevronRight v-else :size="12" aria-hidden="true" />
            </button>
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
            <Circle :size="14" class="graph-viz__flow-node-icon" aria-hidden="true" />
            <span class="graph-viz__flow-node-label">{{ nodeProps.data.label }}</span>
            <button
              v-if="currentScope === 'neighborhood'"
              type="button"
              class="graph-viz__node-toggle"
              :data-testid="`graph-node-toggle-${nodeProps.data.id}`"
              :aria-expanded="expandedNodeIds.has(nodeProps.data.id)"
              :aria-label="
                expandedNodeIds.has(nodeProps.data.id)
                  ? t('graph.node_collapse')
                  : t('graph.node_expand')
              "
              @click.stop="toggleNodeExpansion(nodeProps.data.id)"
            >
              <ChevronDown v-if="expandedNodeIds.has(nodeProps.data.id)" :size="12" aria-hidden="true" />
              <ChevronRight v-else :size="12" aria-hidden="true" />
            </button>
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
        <tr v-for="node in visibleNodes" :key="node.id">
          <td>{{ node.label }}</td>
          <td>{{ entityTypeLabel(node.type, t) }}</td>
          <td>{{ getEdgeCount(node.id) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import SegmentedControl from '@/components/layout/SegmentedControl.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import type {
  GraphEdge,
  GraphKind,
  GraphLayoutName,
  GraphNode,
  GraphScope,
  GraphViewMode
} from '@/types/graph'
import { prefersReducedMotion, supportsWebGL } from '@/utils/graphEnvironment'
import { layoutGraph, layoutGraphAsync } from '@/utils/graphLayout'
import { computeNeighborhood, filterVisibleGraph } from '@/utils/graphNeighborhood'
import { entityTypeLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import {
  ChevronDown,
  ChevronRight,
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
    showTableFallback?: boolean
    maxDepth?: number
    selectedNodeId?: string | null
    graphKind?: GraphKind
    scope?: GraphScope
    neighborhoodDepth?: number
    viewMode?: GraphViewMode
    externalControls?: boolean
  }>(),
  {
    showTableFallback: false,
    maxDepth: 3,
    selectedNodeId: null,
    graphKind: 'tbox',
    neighborhoodDepth: 3,
    externalControls: false
  }
)

const emit = defineEmits<{
  'node-click': [node: GraphNode]
  'update:maxDepth': [depth: number]
  'update:graphKind': [kind: GraphKind]
  'update:scope': [scope: GraphScope]
  'update:neighborhoodDepth': [depth: number]
  'update:viewMode': [mode: GraphViewMode]
}>()

const { t } = useI18n()

// ── UI State ────────────────────────────────────────────────────────────────

const layout = ref<GraphLayoutName>('dagre')
const depth = ref(props.maxDepth ?? 3)
const nodeTypeFilter = ref('all')
const tableFallbackOpen = ref(Boolean(props.showTableFallback))
const canvasRef = ref<HTMLElement | null>(null)
const graphTooltip = ref<{ label: string; x: number; y: number } | null>(null)
const legendOpen = ref(true)
const expanded = ref(false)
const expandToggleRef = ref<{ focus: () => void } | null>(null)

const webglSupported = ref(supportsWebGL())
const viewMode = ref<GraphViewMode>('2d')
const currentGraphKind = ref<GraphKind>(props.graphKind)
const currentScope = ref<GraphScope>(
  props.scope ?? (props.selectedNodeId ? 'neighborhood' : 'full')
)
const neighborhoodDepthValue = ref(props.neighborhoodDepth ?? 3)
const expandedNodeIds = ref<Set<string>>(new Set())

const depthOptions = [
  { value: '1', label: '1' },
  { value: '2', label: '2' },
  { value: '3', label: '3' },
  { value: '5', label: '5' },
  { value: '10', label: '10' }
]

const currentDepthValue = computed(() =>
  currentScope.value === 'neighborhood' ? neighborhoodDepthValue.value : depth.value
)

const graphKindOptions = computed(() => [
  { value: 'tbox', label: t('graph.kind_tbox') },
  { value: 'abox', label: t('graph.kind_abox') }
])

const viewModeOptions = computed(() => [
  { value: '2d', label: t('graph.view_2d') },
  { value: '3d', label: t('graph.view_3d'), disabled: !webglSupported.value }
])

const scopeOptions = computed(() => [
  { value: 'full', label: t('graph.scope_full') },
  { value: 'neighborhood', label: t('graph.scope_neighborhood') }
])

function readStoredViewMode(): GraphViewMode {
  try {
    const stored = localStorage.getItem('vedo.graph.viewMode')
    if (stored === '2d' || stored === '3d') return stored
  } catch {
    // ignore storage failures
  }
  return '2d'
}

function readStoredScope(): GraphScope | null {
  try {
    const stored = localStorage.getItem('vedo.graph.scope')
    if (stored === 'full' || stored === 'neighborhood') return stored
  } catch {
    // ignore storage failures
  }
  return null
}

if (!props.scope) {
  const storedScope = readStoredScope()
  if (storedScope) currentScope.value = storedScope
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
  () => props.scope,
  (scope) => {
    if (scope && scope !== currentScope.value) currentScope.value = scope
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

watch(
  () => props.maxDepth,
  (value) => {
    if (typeof value === 'number') depth.value = value
  }
)

watch(
  () => [props.selectedNodeId, currentScope.value, neighborhoodDepthValue.value],
  () => {
    expandedNodeIds.value = new Set()
  }
)

watch(viewMode, (mode) => {
  try {
    localStorage.setItem('vedo.graph.viewMode', mode)
  } catch {
    // ignore storage failures
  }
})

const { fitView, zoomIn, zoomOut } = useVueFlow()

// ── Neighborhood scope and filtering ──────────────────────────────────────

const scopedGraph = computed(() => {
  if (currentScope.value !== 'neighborhood') {
    return { nodes: props.nodes, edges: props.edges }
  }
  return computeNeighborhood({
    nodes: props.nodes,
    edges: props.edges,
    rootId: props.selectedNodeId,
    depth: neighborhoodDepthValue.value,
    expandedNodeIds: expandedNodeIds.value
  })
})

const scopedNodes = computed(() => scopedGraph.value.nodes)
const scopedEdges = computed(() => scopedGraph.value.edges)

const neighborhoodHasRoot = computed(
  () =>
    Boolean(props.selectedNodeId) && props.nodes.some((node) => node.id === props.selectedNodeId)
)
const showNeighborhoodEmpty = computed(
  () => currentScope.value === 'neighborhood' && !neighborhoodHasRoot.value
)

const filteredGraph = computed(() =>
  filterVisibleGraph(scopedNodes.value, scopedEdges.value, {
    typeFilter: nodeTypeFilter.value,
    maxDepth: depth.value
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
  const centerNodeId = currentScope.value === 'neighborhood' ? (props.selectedNodeId ?? null) : null
  const options = {
    direction: currentGraphKind.value === 'tbox' ? ('TB' as const) : ('LR' as const),
    centerNodeId
  }
  let result: GraphNode[]
  if (visibleNodes.value.length > 300) {
    result = await layoutGraphAsync(visibleNodes.value, visibleEdges.value, layout.value, options)
  } else {
    result = layoutGraph(visibleNodes.value, visibleEdges.value, layout.value, options)
  }
  if (token !== layoutToken) return
  positionedNodes.value = result
  logUiEvent(
    'graph.layout.change',
    {
      layout: layout.value,
      nodes: visibleNodes.value.length,
      edges: visibleEdges.value.length,
      durationMs: Math.round(performance.now() - started)
    },
    'debug'
  )
  await nextTick()
  fitView({ padding: 0.2, duration: prefersReducedMotion() ? 0 : 200 })
}

watch(
  [
    visibleNodes,
    visibleEdges,
    layout,
    currentScope,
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
  const mode: GraphViewMode = value === '3d' ? '3d' : '2d'
  if (mode === '3d' && !webglSupported.value) {
    logUiEvent('graph.view_mode.change', { mode: '2d', source: 'fallback' }, 'debug')
    return
  }
  viewMode.value = mode
  emit('update:viewMode', mode)
  logUiEvent('graph.view_mode.change', { mode, source: 'toolbar' }, 'debug')
}

function onScopeChange(value: string): void {
  const scope: GraphScope = value === 'neighborhood' ? 'neighborhood' : 'full'
  currentScope.value = scope
  emit('update:scope', scope)
  try {
    localStorage.setItem('vedo.graph.scope', scope)
  } catch {
    // ignore storage failures
  }
  logUiEvent('graph.scope.change', { scope, graphKind: currentGraphKind.value }, 'debug')
}

function onNeighborhoodDepthChange(value: string): void {
  const next = Number(value) || 3
  neighborhoodDepthValue.value = next
  emit('update:neighborhoodDepth', next)
}

function onDepthChange(value: string): void {
  const next = Number(value) || 3
  depth.value = next
  emit('update:maxDepth', next)
  if (currentScope.value === 'neighborhood') {
    neighborhoodDepthValue.value = next
    emit('update:neighborhoodDepth', next)
  }
}

function toggleNodeExpansion(nodeId: string): void {
  if (currentScope.value !== 'neighborhood') return
  const next = new Set(expandedNodeIds.value)
  const willExpand = !next.has(nodeId)
  if (willExpand) next.add(nodeId)
  else next.delete(nodeId)
  expandedNodeIds.value = next
  logUiEvent(
    'graph.neighborhood.toggle',
    {
      nodeId,
      expanded: willExpand,
      depth: neighborhoodDepthValue.value,
      visibleNodes: visibleNodes.value.length,
      visibleEdges: visibleEdges.value.length
    },
    'debug'
  )
}

function onNodeKeyActivate(nodeId: string): void {
  if (currentScope.value === 'neighborhood') {
    toggleNodeExpansion(nodeId)
    return
  }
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
    fitView({ padding: 0.2, duration: prefersReducedMotion() ? 0 : 200 })
  })
}

function handleDocumentKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || !expanded.value) return
  expanded.value = false
  logUiEvent('graph.expand.toggle', { expanded: false, input: 'escape' }, 'debug')
  void nextTick(() => expandToggleRef.value?.focus())
}

function toggleTableFallback(): void {
  tableFallbackOpen.value = !tableFallbackOpen.value
  logUiEvent(
    'graph.fallback.open',
    { reason: tableFallbackOpen.value ? 'user_toggle' : 'user_close' },
    'debug'
  )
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
        selected: props.selectedNodeId === n.id
      }
    }
  })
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
  return visibleEdges.value.filter((e) => e.source === nodeId || e.target === nodeId).length
}

function onNodeClick(nodeMouseEvent: { node: Node }) {
  const node = nodeMouseEvent.node
  const original = props.nodes.find((n) => n.id === node.id)
  if (!original) return
  logUiEvent('graph.interaction', { action: 'node_click', nodeKind: original.type }, 'debug')
  if (currentScope.value === 'neighborhood') {
    toggleNodeExpansion(original.id)
    logUiEvent('graph.neighborhood.select', { nodeId: original.id }, 'debug')
  }
  emit('node-click', original)
}

function onNodeClick3D(node: GraphNode): void {
  logUiEvent(
    'graph.interaction',
    { action: 'node_click', nodeKind: node.type, mode: '3d' },
    'debug'
  )
  if (currentScope.value === 'neighborhood') {
    toggleNodeExpansion(node.id)
    logUiEvent('graph.neighborhood.select', { nodeId: node.id }, 'debug')
  }
  emit('node-click', node)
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
  max-width: 220px;
}

:deep(.graph-viz__flow-node:hover),
:deep(.graph-viz__flow-node:focus-visible) {
  border-color: var(--primary);
  box-shadow: var(--shadow-md);
  z-index: 10;
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

:deep(.graph-viz__flow-node--selected) {
  border-color: var(--primary);
  background: var(--primary-muted);
  box-shadow: var(--focus-ring), var(--shadow-md);
  font-weight: var(--font-weight-semibold);
  z-index: 11;
  outline: 3px solid var(--primary);
  outline-offset: 2px;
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

:deep(.graph-viz__node-toggle) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--target-min-size);
  height: var(--target-min-size);
  margin-left: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  color: var(--text-secondary);
  cursor: pointer;
}

:deep(.graph-viz__node-toggle:hover) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

:deep(.graph-viz__node-toggle:focus-visible) {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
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
