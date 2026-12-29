<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism Graph3DCanvas — lazy-loaded Three.js 3D graph with raycast clicks and token colors -->
<template>
  <div
    ref="rootRef"
    class="graph-3d"
    data-testid="graph-3d-canvas"
    role="region"
    :aria-label="t('graph.region_label')"
  >
    <p v-if="unavailable" class="graph-3d__message" role="status">
      {{ t('graph.webgl_unavailable') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import type { GraphEdge, GraphNode } from '@/types/graph'
import {
  getGraphThemeTokens,
  onReducedMotionChange,
  onThemeChange,
  prefersReducedMotion
} from '@/utils/graphEnvironment'
import type { GraphThemeTokens } from '@/utils/graphEnvironment'
import { logUiEvent } from '@/utils/structured-logger'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  nodes: GraphNode[]
  edges: GraphEdge[]
  selectedNodeId?: string | null
}>()

const emit = defineEmits<{
  'node-click': [node: GraphNode]
  'context-lost': []
}>()

const { t } = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const unavailable = ref(false)

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.PerspectiveCamera | null = null
let controls: OrbitControls | null = null
let raycaster: THREE.Raycaster | null = null
let resizeObserver: ResizeObserver | null = null
let animationFrameId: number | null = null
let stopThemeListener: (() => void) | null = null
let stopReducedMotionListener: (() => void) | null = null
let reducedMotion = false
let staticDisposables: Array<{ dispose: () => void }> = []
const nodeMeshes: THREE.Mesh[] = []
const edgeLines: Array<{ line: THREE.Line; type: GraphEdge['type'] }> = []

function nodePosition(node: GraphNode, index: number): [number, number, number] {
  const z = typeof node.z === 'number' ? node.z : ((index % 5) - 2) * 30
  return [node.x, -node.y, z]
}

function edgeColor(type: GraphEdge['type'], tokens: GraphThemeTokens): string {
  if (type === 'subclass_of') return tokens.primary
  if (type === 'object_property') return tokens.warning
  return tokens.muted
}

function buildScene(): void {
  if (!scene) return
  const tokens = getGraphThemeTokens()
  const positions = new Map<string, [number, number, number]>()
  props.nodes.forEach((node, index) => {
    const position = nodePosition(node, index)
    positions.set(node.id, position)
    const geometry = new THREE.SphereGeometry(14, 16, 16)
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(tokens.primary) })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(...position)
    mesh.userData.nodeId = node.id
    nodeMeshes.push(mesh)
    staticDisposables.push(geometry, material)
    scene?.add(mesh)
  })

  for (const edge of props.edges) {
    const source = positions.get(edge.source)
    const target = positions.get(edge.target)
    if (!source || !target) continue
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(...source),
      new THREE.Vector3(...target)
    ])
    const color = new THREE.Color(edgeColor(edge.type, tokens))
    const material =
      edge.type === 'object_property'
        ? new THREE.LineDashedMaterial({ color, dashSize: 12, gapSize: 8 })
        : new THREE.LineBasicMaterial({ color })
    const line = new THREE.Line(geometry, material)
    if (edge.type === 'object_property') line.computeLineDistances()
    edgeLines.push({ line, type: edge.type })
    staticDisposables.push(geometry, material)
    scene?.add(line)
  }

  applySelection(tokens)
}

function applySelection(tokens: GraphThemeTokens = getGraphThemeTokens()): void {
  const selectedId = props.selectedNodeId
  for (const mesh of nodeMeshes) {
    const material = mesh.material as THREE.MeshBasicMaterial
    const isSelected = Boolean(selectedId) && mesh.userData.nodeId === selectedId
    material.color.set(isSelected ? tokens.text : tokens.primary)
    if (mesh.scale && typeof mesh.scale.setScalar === 'function') {
      mesh.scale.setScalar(isSelected ? 1.6 : 1)
    }
  }
}

function applyThemeColors(): void {
  const tokens = getGraphThemeTokens()
  applySelection(tokens)
  for (const { line, type } of edgeLines) {
    const material = line.material as THREE.LineBasicMaterial
    material.color.set(edgeColor(type, tokens))
  }
}

function renderFrame(): void {
  if (!renderer || !scene || !camera) return
  renderer.render(scene, camera)
}

function startAnimationLoop(): void {
  if (reducedMotion) return
  const tick = () => {
    controls?.update()
    renderFrame()
    animationFrameId = requestAnimationFrame(tick)
  }
  animationFrameId = requestAnimationFrame(tick)
}

function stopAnimationLoop(): void {
  if (animationFrameId !== null) {
    cancelAnimationFrame(animationFrameId)
    animationFrameId = null
  }
}

function onResize(): void {
  const container = rootRef.value
  if (!container || !renderer || !camera) return
  const width = Math.max(1, container.clientWidth)
  const height = Math.max(1, container.clientHeight)
  renderer.setSize(width, height)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  renderFrame()
}

function onCanvasClick(event: MouseEvent): void {
  if (!renderer || !camera || !raycaster) return
  const rect = renderer.domElement.getBoundingClientRect()
  const width = rect.width || 1
  const height = rect.height || 1
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / width) * 2 - 1,
    -((event.clientY - rect.top) / height) * 2 + 1
  )
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(nodeMeshes, false)
  const first = hits[0] as { object?: { userData?: { nodeId?: string } } } | undefined
  const nodeId = first?.object?.userData?.nodeId
  if (!nodeId) return
  const node = props.nodes.find((candidate) => candidate.id === nodeId)
  if (!node) return
  logUiEvent('graph.interaction', { action: 'node_click_3d', nodeKind: node.type }, 'debug')
  emit('node-click', node)
}

function onContextLost(event: Event): void {
  event.preventDefault()
  logUiEvent('graph.webgl.context_lost', {}, 'debug')
  stopAnimationLoop()
  emit('context-lost')
}

function dispose(): void {
  stopAnimationLoop()
  resizeObserver?.disconnect()
  resizeObserver = null
  stopThemeListener?.()
  stopThemeListener = null
  stopReducedMotionListener?.()
  stopReducedMotionListener = null
  controls?.dispose()
  controls = null
  if (renderer) {
    renderer.domElement.removeEventListener('click', onCanvasClick)
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
    renderer.domElement.remove()
    renderer.dispose()
    renderer = null
  }
  for (const disposable of staticDisposables) disposable.dispose()
  staticDisposables = []
  nodeMeshes.length = 0
  edgeLines.length = 0
  scene = null
  camera = null
  raycaster = null
}

function init(): void {
  const container = rootRef.value
  if (!container) return
  reducedMotion = prefersReducedMotion()
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true })
  } catch {
    unavailable.value = true
    emit('context-lost')
    return
  }

  const width = Math.max(1, container.clientWidth || 640)
  const height = Math.max(1, container.clientHeight || 400)
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.setSize(width, height)
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  renderer.domElement.style.display = 'block'
  renderer.domElement.addEventListener('click', onCanvasClick)
  renderer.domElement.addEventListener('webglcontextlost', onContextLost)
  container.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 5000)
  const maxExtent = props.nodes.reduce(
    (max, node) => Math.max(max, Math.abs(node.x), Math.abs(node.y)),
    100
  )
  camera.position.set(0, 0, Math.max(600, maxExtent * 1.8))
  camera.lookAt(0, 0, 0)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = !reducedMotion
  controls.dampingFactor = 0.08
  controls.target.set(0, 0, 0)
  controls.addEventListener('change', renderFrame)
  controls.update()

  scene.add(new THREE.AmbientLight(0xffffff, 0.9))
  scene.add(new THREE.DirectionalLight(0xffffff, 0.8))
  raycaster = new THREE.Raycaster()
  buildScene()

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(onResize)
    resizeObserver.observe(container)
  }
  stopThemeListener = onThemeChange(() => {
    applyThemeColors()
    renderFrame()
  })
  stopReducedMotionListener = onReducedMotionChange((reduced) => {
    reducedMotion = reduced
    if (controls) controls.enableDamping = !reduced
    if (reduced) stopAnimationLoop()
    else startAnimationLoop()
  })

  logUiEvent('graph.3d.init', { nodes: props.nodes.length, edges: props.edges.length }, 'debug')
  renderFrame()
  startAnimationLoop()
}

watch(
  () => props.selectedNodeId,
  () => {
    applySelection()
    renderFrame()
  }
)

onMounted(init)
onBeforeUnmount(dispose)
</script>

<style scoped>
.graph-3d {
  position: relative;
  width: 100%;
  height: 100%;
  min-height: 320px;
  overflow: hidden;
  background: var(--surface-secondary);
}

.graph-3d__message {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
  margin: 0;
  padding: var(--space-4);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  text-align: center;
}
</style>
