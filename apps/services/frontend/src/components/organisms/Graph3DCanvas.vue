<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism Graph3DCanvas — lazy-loaded Three.js 3D graph with raycast clicks, ribbon arrows, hover highlight and token colors -->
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
import { compute3DPositions } from '@/utils/graph3dLayout'
import {
  LABEL_WORLD_HEIGHT,
  createEdgeGeometries,
  createEdgeMaterial,
  createLabelSprite,
  disposeEdgeGeometries,
  updateEdgeVisual
} from '@/utils/graph3dPrimitives'
import type { EdgeGeometries, EdgeVisual, Vec3 } from '@/utils/graph3dPrimitives'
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
  'edge-hover': [payload: { clientX: number; clientY: number; label: string }]
  'edge-leave': []
  'context-lost': []
}>()

const { t } = useI18n()

const rootRef = ref<HTMLElement | null>(null)
const unavailable = ref(false)

const NODE_RADIUS = 16
const LAYER_SPACING = 170
const LABEL_Y_OFFSET = NODE_RADIUS + LABEL_WORLD_HEIGHT / 2
const TRANSITION_DURATION = 420
const SCENE_SWITCH_DELAY = 180
const SELECTED_NODE_SCALE = 1.6
const SELECTED_HOVER_NODE_SCALE = SELECTED_NODE_SCALE * 1.1
const SELECTED_EMISSIVE = 0.45
const HOVER_NODE_SCALE = 1.25
const HOVER_EMISSIVE = 0.8
const FOG_NEAR_FACTOR = 0.45
const FOG_FAR_FACTOR = 1.25
const FOG_MIN_NEAR = 10
const FOG_INITIAL_NEAR = 1
const FOG_INITIAL_FAR = 1000
const CAMERA_FIT_FACTOR = 2.4
const MIN_CAMERA_DISTANCE = 380

interface NodeVisual {
  id: string
  mesh: THREE.Mesh
  material: THREE.MeshStandardMaterial
}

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
let nodeVisuals: NodeVisual[] = []
let nodePickables: THREE.Mesh[] = []
let edgeVisuals: EdgeVisual[] = []
let edgePickables: THREE.Mesh[] = []
let edgeGeometries: EdgeGeometries | null = null
let edgeHovered = false
let hoveredNodeId: string | null = null
let hoveredEdge: EdgeVisual | null = null
let themeTokens: GraphThemeTokens = getGraphThemeTokens()
const pointerVector = new THREE.Vector2()
let hoverFrameId: number | null = null
let pendingPointerX = 0
let pendingPointerY = 0
let hasPendingPointer = false
let pointerInCanvas = false
let lastPointerX = 0
let lastPointerY = 0
const dynamicObjects: THREE.Object3D[] = []
const dynamicDisposables: Array<{ dispose: () => void }> = []
let sceneExtent = 100
let transitionFrameId: number | null = null
let sceneSwitchTimer: ReturnType<typeof setTimeout> | null = null
let currentPositions = new Map<string, [number, number, number]>()

function lerpVec3(start: Vec3, end: Vec3, t: number): Vec3 {
  return [
    start[0] + (end[0] - start[0]) * t,
    start[1] + (end[1] - start[1]) * t,
    start[2] + (end[2] - start[2]) * t
  ]
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

function stopTransition(): void {
  if (transitionFrameId !== null) {
    cancelAnimationFrame(transitionFrameId)
    transitionFrameId = null
  }
}

function cancelSceneSwitch(): void {
  if (sceneSwitchTimer !== null) {
    clearTimeout(sceneSwitchTimer)
    sceneSwitchTimer = null
  }
}

function scheduleSceneSwitch(): void {
  cancelSceneSwitch()
  sceneSwitchTimer = setTimeout(() => {
    sceneSwitchTimer = null
    buildScene(true)
    renderFrame()
  }, SCENE_SWITCH_DELAY)
}

function edgeColor(type: GraphEdge['type'], tokens: GraphThemeTokens): string {
  if (type === 'subclass_of') return tokens.primary
  if (type === 'object_property') return tokens.warning
  return tokens.muted
}

function ensureEdgeGeometries(): EdgeGeometries {
  if (!edgeGeometries) edgeGeometries = createEdgeGeometries()
  return edgeGeometries
}

function nodeHighlightScale(isSelected: boolean, isHovered: boolean): number {
  if (isSelected) return isHovered ? SELECTED_HOVER_NODE_SCALE : SELECTED_NODE_SCALE
  return isHovered ? HOVER_NODE_SCALE : 1
}

function nodeEmissiveIntensity(isSelected: boolean, isHovered: boolean): number {
  if (isHovered) return HOVER_EMISSIVE
  return isSelected ? SELECTED_EMISSIVE : 0
}

function refreshNodeVisuals(tokens: GraphThemeTokens = themeTokens): void {
  const selectedId = props.selectedNodeId
  for (const visual of nodeVisuals) {
    const isSelected = Boolean(selectedId) && visual.id === selectedId
    const isHovered = hoveredNodeId === visual.id
    const color = isSelected ? tokens.error : isHovered ? tokens.warning : tokens.primary
    visual.material.color.set(color)
    if (isSelected || isHovered) visual.material.emissive.set(color)
    visual.material.emissiveIntensity = nodeEmissiveIntensity(isSelected, isHovered)
    visual.mesh.scale.setScalar(nodeHighlightScale(isSelected, isHovered))
  }
}

function refreshEdgeVisuals(tokens: GraphThemeTokens = themeTokens): void {
  for (const visual of edgeVisuals) {
    const isHovered = hoveredEdge === visual
    visual.material.color.set(isHovered ? tokens.text : visual.baseColor)
    if (isHovered) visual.material.emissive.set(tokens.text)
    visual.material.emissiveIntensity = isHovered ? HOVER_EMISSIVE : 0
  }
}

function setHoveredNode(nextId: string | null): boolean {
  if (hoveredNodeId === nextId) return false
  hoveredNodeId = nextId
  refreshNodeVisuals()
  return true
}

function setHoveredEdge(next: EdgeVisual | null): boolean {
  if (hoveredEdge === next) return false
  hoveredEdge = next
  refreshEdgeVisuals()
  return true
}

function clearSceneGraph(): void {
  cancelSceneSwitch()
  stopTransition()
  if (edgeHovered) {
    edgeHovered = false
    emit('edge-leave')
  }
  hoveredNodeId = null
  hoveredEdge = null
  for (const object of dynamicObjects) scene?.remove(object)
  for (const disposable of dynamicDisposables) disposable.dispose()
  dynamicObjects.length = 0
  dynamicDisposables.length = 0
  nodeVisuals = []
  nodePickables = []
  edgeVisuals = []
  edgePickables = []
}

function buildScene(animate = false): void {
  if (!scene) return
  cancelSceneSwitch()
  const tokens = getGraphThemeTokens()
  themeTokens = tokens
  const targetPositions = compute3DPositions(
    props.nodes,
    props.edges,
    props.selectedNodeId,
    NODE_RADIUS,
    LAYER_SPACING
  )
  const previousPositions = animate ? new Map(currentPositions) : new Map<string, Vec3>()
  sceneExtent = [...targetPositions.values()].reduce(
    (max, [x, y, z]) => Math.max(max, Math.hypot(x, y, z)),
    100
  )
  scene.background = new THREE.Color(tokens.surface)
  scene.fog = new THREE.Fog(tokens.surface, FOG_INITIAL_NEAR, FOG_INITIAL_FAR)
  clearSceneGraph()

  type NodeTrack = {
    id: string
    mesh: THREE.Mesh
    sprite: THREE.Sprite | null
    start: Vec3
    target: Vec3
  }
  type EdgeTrack = {
    visual: EdgeVisual
    startSource: Vec3
    startTarget: Vec3
    targetSource: Vec3
    targetTarget: Vec3
  }
  const nodeTracks: NodeTrack[] = []
  const edgeTracks: EdgeTrack[] = []
  const renderedPositions = new Map<string, Vec3>()

  const startPositionFor = (id: string): Vec3 =>
    previousPositions.get(id) ?? targetPositions.get(id) ?? [0, 0, 0]

  for (const node of props.nodes) {
    const target = targetPositions.get(node.id) ?? [0, 0, 0]
    const start = startPositionFor(node.id)
    renderedPositions.set(node.id, start)
    const geometry = new THREE.SphereGeometry(NODE_RADIUS, 24, 24)
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(tokens.primary),
      roughness: 0.38,
      metalness: 0.12,
      fog: true
    })
    const mesh = new THREE.Mesh(geometry, material)
    mesh.userData.nodeId = node.id
    mesh.position.set(...start)
    dynamicObjects.push(mesh)
    dynamicDisposables.push(geometry, material)
    scene?.add(mesh)

    const label = createLabelSprite(node.label, tokens)
    let sprite: THREE.Sprite | null = null
    if (label) {
      label.sprite.position.set(start[0], start[1] + LABEL_Y_OFFSET, start[2])
      label.sprite.userData = { nodeId: node.id, label: true }
      sprite = label.sprite
      dynamicObjects.push(label.sprite)
      dynamicDisposables.push(...label.disposables)
      scene?.add(label.sprite)
    }
    nodeVisuals.push({ id: node.id, mesh, material })
    nodePickables.push(mesh)
    nodeTracks.push({ id: node.id, mesh, sprite, start, target })
  }

  const geometries = ensureEdgeGeometries()
  const nodeLabels = new Map(props.nodes.map((node) => [node.id, node.label]))
  for (const edge of props.edges) {
    const targetSource = targetPositions.get(edge.source)
    const targetTarget = targetPositions.get(edge.target)
    if (!targetSource || !targetTarget) continue
    const startSource = startPositionFor(edge.source)
    const startTarget = startPositionFor(edge.target)
    const baseColor = edgeColor(edge.type, tokens)
    const material = createEdgeMaterial(baseColor)
    const ribbon = new THREE.Mesh(geometries.ribbon, material)
    const arrow = new THREE.Mesh(geometries.arrow, material)
    const predicate =
      edge.type === 'subclass_of'
        ? 'subClassOf'
        : edge.type === 'object_property'
          ? 'objectProperty'
          : 'datatypeProperty'
    const label =
      edge.label ??
      `${nodeLabels.get(edge.source) ?? edge.source} — ${predicate} — ${nodeLabels.get(edge.target) ?? edge.target}`
    const edgeIndex = edgeVisuals.length
    ribbon.userData = { edgeLabel: label, edgeIndex }
    arrow.userData = { edgeLabel: label, edgeIndex }
    const visual: EdgeVisual = { material, ribbon, arrow, label, baseColor }
    edgeVisuals.push(visual)
    edgePickables.push(ribbon, arrow)
    dynamicObjects.push(ribbon, arrow)
    dynamicDisposables.push(material)
    scene?.add(ribbon)
    scene?.add(arrow)
    edgeTracks.push({ visual, startSource, startTarget, targetSource, targetTarget })
    updateEdgeVisual(visual, startSource, startTarget, NODE_RADIUS)
  }

  refreshNodeVisuals(tokens)
  refreshEdgeVisuals(tokens)
  currentPositions = renderedPositions

  const applyFrame = (eased: number): void => {
    for (const track of nodeTracks) {
      const position = lerpVec3(track.start, track.target, eased)
      track.mesh.position.set(...position)
      track.sprite?.position.set(position[0], position[1] + LABEL_Y_OFFSET, position[2])
      currentPositions.set(track.id, position)
    }
    for (const track of edgeTracks) {
      const source = lerpVec3(track.startSource, track.targetSource, eased)
      const target = lerpVec3(track.startTarget, track.targetTarget, eased)
      updateEdgeVisual(track.visual, source, target, NODE_RADIUS)
    }
  }

  const shouldAnimate =
    animate && !reducedMotion && nodeTracks.some((track) => track.start !== track.target)
  if (!shouldAnimate) {
    applyFrame(1)
    for (const [id, position] of targetPositions) currentPositions.set(id, position)
    renderFrame()
    refreshHoverAfterRebuild()
    return
  }

  const startedAt = performance.now()
  const tick = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / TRANSITION_DURATION)
    applyFrame(easeInOutCubic(progress))
    renderFrame()
    if (progress < 1) {
      const frameId = requestAnimationFrame(tick)
      transitionFrameId = typeof frameId === 'number' ? frameId : null
    } else {
      transitionFrameId = null
      currentPositions = new Map(targetPositions)
    }
  }
  const firstFrame = requestAnimationFrame(tick)
  if (typeof firstFrame === 'number') {
    transitionFrameId = firstFrame
  } else {
    applyFrame(1)
    currentPositions = new Map(targetPositions)
    renderFrame()
  }
  refreshHoverAfterRebuild()
}

function zoom3D(factor: number): void {
  if (!camera || !controls) return
  const current = Math.hypot(camera.position.x, camera.position.y, camera.position.z) || 1
  const next = Math.min(4000, Math.max(120, current * factor))
  const scale = next / current
  camera.position.set(
    camera.position.x * scale,
    camera.position.y * scale,
    camera.position.z * scale
  )
  controls.update()
  renderFrame()
}

function zoomIn(): void {
  zoom3D(0.8)
}

function zoomOut(): void {
  zoom3D(1.25)
}

function fitView(): void {
  if (!camera || !controls) return
  const distance = Math.max(MIN_CAMERA_DISTANCE, sceneExtent * CAMERA_FIT_FACTOR)
  camera.position.set(0, 0, distance)
  controls.target.set(0, 0, 0)
  controls.update()
  renderFrame()
}

defineExpose({
  zoomIn,
  zoomOut,
  fitView
})

function applyThemeColors(): void {
  buildScene()
  renderFrame()
}

function renderFrame(): void {
  if (!renderer || !scene || !camera) return
  if (scene.fog instanceof THREE.Fog) {
    const distance = Math.hypot(camera.position.x, camera.position.y, camera.position.z)
    scene.fog.near = Math.max(FOG_MIN_NEAR, distance - sceneExtent * FOG_NEAR_FACTOR)
    scene.fog.far = distance + sceneExtent * FOG_FAR_FACTOR
  }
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

function pointerToNdc(clientX: number, clientY: number): THREE.Vector2 {
  const rect = renderer?.domElement.getBoundingClientRect()
  const width = rect?.width || 1
  const height = rect?.height || 1
  pointerVector.x = ((clientX - (rect?.left ?? 0)) / width) * 2 - 1
  pointerVector.y = -((clientY - (rect?.top ?? 0)) / height) * 2 + 1
  return pointerVector
}

function onCanvasClick(event: MouseEvent): void {
  if (!renderer || !camera || !raycaster) return
  raycaster.setFromCamera(pointerToNdc(event.clientX, event.clientY), camera)
  const hits = raycaster.intersectObjects(nodePickables, false)
  const first = hits[0] as { object?: { userData?: { nodeId?: string } } } | undefined
  const nodeId = first?.object?.userData?.nodeId
  if (!nodeId) return
  const node = props.nodes.find((candidate) => candidate.id === nodeId)
  if (!node) return
  logUiEvent('graph.interaction', { action: 'node_click_3d', nodeKind: node.type }, 'debug')
  emit('node-click', node)
}

function updateHoverAt(clientX: number, clientY: number): void {
  if (!renderer || !camera || !raycaster) return
  raycaster.setFromCamera(pointerToNdc(clientX, clientY), camera)
  const nodeHits = raycaster.intersectObjects(nodePickables, false)
  const firstNode = nodeHits[0] as { object?: { userData?: { nodeId?: string } } } | undefined
  const nodeId = firstNode?.object?.userData?.nodeId
  if (nodeId) {
    let changed = setHoveredNode(nodeId)
    changed = setHoveredEdge(null) || changed
    if (edgeHovered) {
      edgeHovered = false
      emit('edge-leave')
    }
    if (changed) renderFrame()
    return
  }
  if (setHoveredNode(null)) renderFrame()

  const edgeHits = raycaster.intersectObjects(edgePickables, false)
  const firstEdge = edgeHits[0] as
    | { object?: { userData?: { edgeLabel?: string; edgeIndex?: number } } }
    | undefined
  const hitObject = firstEdge?.object
  const label = hitObject?.userData?.edgeLabel
  if (!label) {
    const changed = setHoveredEdge(null)
    if (edgeHovered) {
      edgeHovered = false
      emit('edge-leave')
    }
    if (changed) renderFrame()
    return
  }
  const edgeIndex = hitObject?.userData?.edgeIndex
  const visual =
    typeof edgeIndex === 'number'
      ? (edgeVisuals[edgeIndex] ?? null)
      : (edgeVisuals.find((candidate) => candidate.label === label) ?? null)
  const changed = setHoveredEdge(visual)
  if (changed) renderFrame()
  edgeHovered = true
  emit('edge-hover', { clientX, clientY, label })
}

function flushHoverPointer(): void {
  hoverFrameId = null
  if (!hasPendingPointer) return
  hasPendingPointer = false
  updateHoverAt(pendingPointerX, pendingPointerY)
}

function onCanvasPointerMove(event: PointerEvent): void {
  pointerInCanvas = true
  lastPointerX = event.clientX
  lastPointerY = event.clientY
  pendingPointerX = event.clientX
  pendingPointerY = event.clientY
  hasPendingPointer = true
  if (hoverFrameId !== null) return
  // Leading edge keeps hover instant; moves inside the same frame coalesce
  // into one trailing raycast on the next animation frame.
  flushHoverPointer()
  const frameId = requestAnimationFrame(flushHoverPointer)
  hoverFrameId = typeof frameId === 'number' ? frameId : null
}

function refreshHoverAfterRebuild(): void {
  if (!pointerInCanvas || !scene) return
  if (typeof scene.updateMatrixWorld === 'function') {
    scene.updateMatrixWorld()
    updateHoverAt(lastPointerX, lastPointerY)
  }
}

function onCanvasPointerLeave(): void {
  pointerInCanvas = false
  hasPendingPointer = false
  if (hoverFrameId !== null) {
    cancelAnimationFrame(hoverFrameId)
    hoverFrameId = null
  }
  let changed = setHoveredNode(null)
  changed = setHoveredEdge(null) || changed
  if (edgeHovered) {
    edgeHovered = false
    emit('edge-leave')
  }
  if (changed) renderFrame()
}

function onContextLost(event: Event): void {
  event.preventDefault()
  logUiEvent('graph.webgl.context_lost', {}, 'debug')
  stopAnimationLoop()
  emit('context-lost')
}

function dispose(): void {
  stopAnimationLoop()
  stopTransition()
  cancelSceneSwitch()
  if (hoverFrameId !== null) {
    cancelAnimationFrame(hoverFrameId)
    hoverFrameId = null
  }
  hasPendingPointer = false
  pointerInCanvas = false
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
    renderer.domElement.removeEventListener('pointermove', onCanvasPointerMove)
    renderer.domElement.removeEventListener('pointerleave', onCanvasPointerLeave)
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost)
    renderer.domElement.remove()
    renderer.dispose()
    renderer = null
  }
  clearSceneGraph()
  if (edgeGeometries) disposeEdgeGeometries(edgeGeometries)
  edgeGeometries = null
  for (const disposable of staticDisposables) disposable.dispose()
  staticDisposables = []
  scene = null
  camera = null
  raycaster = null
}

function init(): void {
  const container = rootRef.value
  if (!container) return
  reducedMotion = prefersReducedMotion()
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setClearColor(0x000000, 0)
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
  renderer.domElement.addEventListener('pointermove', onCanvasPointerMove)
  renderer.domElement.addEventListener('pointerleave', onCanvasPointerLeave)
  renderer.domElement.addEventListener('webglcontextlost', onContextLost)
  container.appendChild(renderer.domElement)

  scene = new THREE.Scene()
  camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 5000)
  const positions = compute3DPositions(
    props.nodes,
    props.edges,
    props.selectedNodeId,
    NODE_RADIUS,
    LAYER_SPACING
  )
  const maxExtent = [...positions.values()].reduce(
    (max, [x, y, z]) => Math.max(max, Math.hypot(x, y, z)),
    100
  )
  camera.position.set(0, 0, Math.max(MIN_CAMERA_DISTANCE, maxExtent * CAMERA_FIT_FACTOR))
  camera.lookAt(0, 0, 0)

  controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = !reducedMotion
  controls.dampingFactor = 0.08
  controls.target.set(0, 0, 0)
  controls.addEventListener('change', renderFrame)
  controls.update()

  scene.add(new THREE.AmbientLight(0xffffff, 0.65))
  const keyLight = new THREE.DirectionalLight(0xffffff, 1.5)
  keyLight.position.set(120, 180, 260)
  scene.add(keyLight)
  const fillLight = new THREE.DirectionalLight(0xffffff, 0.55)
  fillLight.position.set(-200, -60, 140)
  scene.add(fillLight)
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
  [() => props.nodes, () => props.edges, () => props.selectedNodeId],
  ([nextNodes, nextEdges, nextSelected], [prevNodes, prevEdges, prevSelected]) => {
    if (!scene) return
    const graphChanged = nextNodes !== prevNodes || nextEdges !== prevEdges
    const selectionChanged = nextSelected !== prevSelected
    if (!graphChanged && !selectionChanged) return
    const selectionInScene =
      Boolean(nextSelected) && nodeVisuals.some((visual) => visual.id === nextSelected)
    if (selectionChanged && selectionInScene) {
      // 1) recolor the new node red in the current scene without relayout
      refreshNodeVisuals()
      renderFrame()
      // 2) after the highlight is visible, animate to the new centered layout
      scheduleSceneSwitch()
      return
    }
    if (selectionChanged) {
      refreshNodeVisuals()
      renderFrame()
    }
    if (graphChanged) {
      buildScene(true)
      renderFrame()
    }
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
