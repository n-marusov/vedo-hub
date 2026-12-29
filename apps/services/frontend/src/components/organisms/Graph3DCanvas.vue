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
  'edge-hover': [payload: { clientX: number; clientY: number; label: string }]
  'edge-leave': []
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
const edgeLines: Array<{ line: THREE.Line; type: GraphEdge['type']; label: string }> = []
let edgeHovered = false
const dynamicObjects: THREE.Object3D[] = []
const dynamicDisposables: Array<{ dispose: () => void }> = []
const NODE_RADIUS = 16
const LAYER_SPACING = 170
const LABEL_WORLD_HEIGHT = 32
const LABEL_Y_OFFSET = NODE_RADIUS + LABEL_WORLD_HEIGHT / 2
const TRANSITION_DURATION = 420
let sceneExtent = 100
let transitionFrameId: number | null = null
let currentPositions = new Map<string, [number, number, number]>()

type Vec3 = [number, number, number]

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

function edgeColor(type: GraphEdge['type'], tokens: GraphThemeTokens): string {
  if (type === 'subclass_of') return tokens.primary
  if (type === 'object_property') return tokens.warning
  return tokens.muted
}

function compute3DPositions(): Map<string, [number, number, number]> {
  const positions = new Map<string, [number, number, number]>()
  const nodes = props.nodes
  if (nodes.length === 0) return positions
  const known = new Set(nodes.map((node) => node.id))
  const rootId =
    props.selectedNodeId && known.has(props.selectedNodeId) ? props.selectedNodeId : nodes[0].id
  const adjacency = new Map<string, Set<string>>()
  for (const node of nodes) adjacency.set(node.id, new Set())
  for (const edge of props.edges) {
    if (!known.has(edge.source) || !known.has(edge.target)) continue
    adjacency.get(edge.source)?.add(edge.target)
    adjacency.get(edge.target)?.add(edge.source)
  }

  const distance = new Map<string, number>([[rootId, 0]])
  let frontier: string[] = [rootId]
  for (let level = 0; frontier.length > 0; level += 1) {
    const next: string[] = []
    for (const current of frontier) {
      for (const neighbor of [...(adjacency.get(current) ?? [])].sort()) {
        if (distance.has(neighbor)) continue
        distance.set(neighbor, level + 1)
        next.push(neighbor)
      }
    }
    frontier = next
  }
  const maxDistance = Math.max(0, ...distance.values())
  for (const node of nodes) {
    if (!distance.has(node.id)) distance.set(node.id, maxDistance + 1)
  }

  const levels = new Map<number, GraphNode[]>()
  for (const node of nodes) {
    const level = distance.get(node.id) ?? 0
    const list = levels.get(level) ?? []
    list.push(node)
    levels.set(level, list)
  }

  const goldenAngle = Math.PI * (3 - Math.sqrt(5))
  const sortedLevels = [...levels.entries()].sort(([left], [right]) => left - right)
  for (const [level, levelNodes] of sortedLevels) {
    const ordered = [...levelNodes].sort((left, right) => left.id.localeCompare(right.id))
    if (level === 0) {
      positions.set(ordered[0].id, [0, 0, 0])
      continue
    }
    const count = ordered.length
    const minRadius = Math.max(NODE_RADIUS * 2.5, (level - 0.35) * LAYER_SPACING)
    const maxRadius = (level + 0.35) * LAYER_SPACING
    const minCube = minRadius ** 3
    const maxCube = maxRadius ** 3
    const twist = level * 0.65
    ordered.forEach((node, index) => {
      const levelFraction = (level * 0.61803398875) % 1
      const radialFraction = ((index + 0.5) * 0.7548776662 + level * 0.37) % 1
      const radius = Math.cbrt(minCube + radialFraction * (maxCube - minCube))
      const yUnit = count === 1 ? 1 - 2 * levelFraction : 1 - (2 * index + 1) / count
      const ringRadius = Math.sqrt(Math.max(0, 1 - yUnit * yUnit))
      const angle =
        count === 1 ? level * goldenAngle + 0.65 : goldenAngle * index + twist + level * 0.9
      positions.set(node.id, [
        Math.cos(angle) * ringRadius * radius,
        yUnit * radius,
        Math.sin(angle) * ringRadius * radius
      ])
    })
  }
  return positions
}

function createLabelSprite(
  label: string,
  tokens: GraphThemeTokens
): { sprite: THREE.Sprite; disposables: Array<{ dispose: () => void }> } | null {
  try {
    const canvas = document.createElement('canvas')
    if (typeof canvas.getContext !== 'function') return null
    const context = canvas.getContext('2d')
    if (!context) return null
    const fontSize = 28
    const padding = 10
    context.font = `600 ${fontSize}px Inter, sans-serif`
    const textWidth = Math.max(48, Math.ceil(context.measureText(label).width) + padding * 2)
    canvas.width = textWidth
    canvas.height = fontSize + padding * 2
    context.font = `600 ${fontSize}px Inter, sans-serif`
    context.fillStyle = tokens.text
    context.textBaseline = 'middle'
    context.fillText(label, padding, canvas.height / 2)
    const texture = new THREE.CanvasTexture(canvas)
    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      fog: true
    })
    const sprite = new THREE.Sprite(material)
    sprite.scale.set((textWidth / canvas.height) * LABEL_WORLD_HEIGHT, LABEL_WORLD_HEIGHT, 1)
    sprite.renderOrder = 10
    return { sprite, disposables: [texture, material] }
  } catch {
    return null
  }
}

function clearSceneGraph(): void {
  stopTransition()
  if (edgeHovered) {
    edgeHovered = false
    emit('edge-leave')
  }
  for (const object of dynamicObjects) scene?.remove(object)
  for (const disposable of dynamicDisposables) disposable.dispose()
  dynamicObjects.length = 0
  dynamicDisposables.length = 0
  nodeMeshes.length = 0
  edgeLines.length = 0
}

function buildScene(animate = false): void {
  if (!scene) return
  const tokens = getGraphThemeTokens()
  const targetPositions = compute3DPositions()
  const previousPositions = animate ? new Map(currentPositions) : new Map<string, Vec3>()
  sceneExtent = [...targetPositions.values()].reduce(
    (max, [x, y, z]) => Math.max(max, Math.hypot(x, y, z)),
    100
  )
  scene.background = new THREE.Color(tokens.surface)
  scene.fog = new THREE.Fog(tokens.surface, 1, 1000)
  clearSceneGraph()

  type NodeTrack = {
    id: string
    mesh: THREE.Mesh
    sprite: THREE.Sprite | null
    start: Vec3
    target: Vec3
  }
  type EdgeTrack = {
    line: THREE.Line
    startSource: Vec3
    startTarget: Vec3
    targetSource: Vec3
    targetTarget: Vec3
    dashed: boolean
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
    mesh.position.set(...start)
    mesh.userData.nodeId = node.id
    nodeMeshes.push(mesh)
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
    nodeTracks.push({ id: node.id, mesh, sprite, start, target })
  }

  const nodeLabels = new Map(props.nodes.map((node) => [node.id, node.label]))
  for (const edge of props.edges) {
    const targetSource = targetPositions.get(edge.source)
    const targetTarget = targetPositions.get(edge.target)
    if (!targetSource || !targetTarget) continue
    const startSource = startPositionFor(edge.source)
    const startTarget = startPositionFor(edge.target)
    const geometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(...startSource),
      new THREE.Vector3(...startTarget)
    ])
    const color = new THREE.Color(edgeColor(edge.type, tokens))
    const material =
      edge.type === 'object_property'
        ? new THREE.LineDashedMaterial({ color, dashSize: 12, gapSize: 8, fog: true })
        : new THREE.LineBasicMaterial({ color, fog: true })
    const line = new THREE.Line(geometry, material)
    const dashed = edge.type === 'object_property'
    if (dashed) line.computeLineDistances()
    const predicate =
      edge.type === 'subclass_of'
        ? 'subClassOf'
        : edge.type === 'object_property'
          ? 'objectProperty'
          : 'datatypeProperty'
    const label =
      edge.label ??
      `${nodeLabels.get(edge.source) ?? edge.source} — ${predicate} — ${nodeLabels.get(edge.target) ?? edge.target}`
    line.userData = { edgeLabel: label }
    edgeLines.push({ line, type: edge.type, label })
    dynamicObjects.push(line)
    dynamicDisposables.push(geometry, material)
    scene?.add(line)
    edgeTracks.push({
      line,
      startSource,
      startTarget,
      targetSource,
      targetTarget,
      dashed
    })
  }

  applySelection(tokens)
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
      track.line.geometry.setFromPoints([
        new THREE.Vector3(...source),
        new THREE.Vector3(...target)
      ])
      if (track.dashed) track.line.computeLineDistances()
    }
  }

  const shouldAnimate =
    animate && !reducedMotion && nodeTracks.some((track) => track.start !== track.target)
  if (!shouldAnimate) {
    applyFrame(1)
    for (const [id, position] of targetPositions) currentPositions.set(id, position)
    renderFrame()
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
}

function applySelection(tokens: GraphThemeTokens = getGraphThemeTokens()): void {
  const selectedId = props.selectedNodeId
  for (const mesh of nodeMeshes) {
    const material = mesh.material as THREE.MeshStandardMaterial
    const isSelected = Boolean(selectedId) && mesh.userData.nodeId === selectedId
    material.color.set(isSelected ? tokens.text : tokens.primary)
    if (mesh.scale && typeof mesh.scale.setScalar === 'function') {
      mesh.scale.setScalar(isSelected ? 1.6 : 1)
    }
  }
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
  const distance = Math.max(380, sceneExtent * 1.9)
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
    scene.fog.near = Math.max(10, distance - sceneExtent * 0.2)
    scene.fog.far = distance + sceneExtent * 2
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

function onCanvasPointerMove(event: PointerEvent): void {
  if (!renderer || !camera || !raycaster) return
  const rect = renderer.domElement.getBoundingClientRect()
  const width = rect.width || 1
  const height = rect.height || 1
  const pointer = new THREE.Vector2(
    ((event.clientX - rect.left) / width) * 2 - 1,
    -((event.clientY - rect.top) / height) * 2 + 1
  )
  raycaster.setFromCamera(pointer, camera)
  const hits = raycaster.intersectObjects(
    edgeLines.map((entry) => entry.line),
    false
  )
  const first = hits[0] as { object?: { userData?: { edgeLabel?: string } } } | undefined
  const label = first?.object?.userData?.edgeLabel
  if (!label) {
    if (edgeHovered) {
      edgeHovered = false
      emit('edge-leave')
    }
    return
  }
  edgeHovered = true
  emit('edge-hover', { clientX: event.clientX, clientY: event.clientY, label })
}

function onCanvasPointerLeave(): void {
  if (!edgeHovered) return
  edgeHovered = false
  emit('edge-leave')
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
  const positions = compute3DPositions()
  const maxExtent = [...positions.values()].reduce(
    (max, [x, y, z]) => Math.max(max, Math.hypot(x, y, z)),
    100
  )
  camera.position.set(0, 0, Math.max(380, maxExtent * 1.9))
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
  raycaster.params.Line.threshold = 12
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

watch([() => props.nodes, () => props.edges, () => props.selectedNodeId], () => {
  buildScene(true)
  renderFrame()
})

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
