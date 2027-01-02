// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-infra.maintainability.client-environment-support
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const threeState = vi.hoisted(() => ({
  renderer: null as null | {
    domElement: HTMLCanvasElement
    render: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  },
  camera: null as null | {
    position: { x: number; y: number; z: number; set: Mock }
  },
  controls: null as null | { dispose: ReturnType<typeof vi.fn> },
  intersects: [] as Array<{ object: { userData: { nodeId?: string; edgeLabel?: string } } }>,
  materials: [] as Array<{
    color: { set: ReturnType<typeof vi.fn> }
    emissiveIntensity: number
  }>,
  rafSpy: vi.fn(),
  reducedMotion: false,
  sprites: [] as Array<{ position: { set: Mock }; userData: Record<string, unknown> }>,
  meshPositions: [] as Array<[number, number, number]>,
  coneGeometries: [] as unknown[],
  meshes: [] as Array<{
    geometry?: unknown
    material?: unknown
    userData: Record<string, unknown>
  }>,
  edgeMeshPositions: new Map<unknown, [number, number, number]>(),
  scene: null as null | { background: unknown; fog: { near: number; far: number } | null }
}))

vi.mock('@/utils/graphEnvironment', () => ({
  supportsWebGL: () => true,
  prefersReducedMotion: () => threeState.reducedMotion,
  onReducedMotionChange: () => () => {},
  getGraphThemeTokens: () => ({
    primary: '#111111',
    warning: '#222222',
    error: '#FF6B70',
    muted: '#333333',
    card: '#ffffff',
    surface: '#f5f5f5',
    text: '#000000'
  }),
  onThemeChange: () => () => {}
}))

vi.mock('three', () => {
  class Scene {
    background: unknown = null
    fog: { near: number; far: number } | null = null
    add = vi.fn()
    remove = vi.fn()
    updateMatrixWorld = vi.fn()
    constructor() {
      threeState.scene = this
    }
  }
  class Fog {
    color: Color
    near: number
    far: number
    constructor(color: string, near: number, far: number) {
      this.color = new Color(color)
      this.near = near
      this.far = far
    }
  }
  class PerspectiveCamera {
    aspect = 1
    position = {
      x: 0,
      y: 0,
      z: 0,
      set: vi.fn((x: number, y: number, z: number) => {
        this.position.x = x
        this.position.y = y
        this.position.z = z
      })
    }
    lookAt = vi.fn()
    updateProjectionMatrix = vi.fn()
    constructor() {
      threeState.camera = this
    }
  }
  class WebGLRenderer {
    domElement = document.createElement('canvas')
    render = vi.fn()
    dispose = vi.fn()
    setSize = vi.fn()
    setPixelRatio = vi.fn()
    setClearColor = vi.fn()
    constructor() {
      threeState.renderer = this
    }
  }
  class Vector2 {
    constructor(
      public x = 0,
      public y = 0
    ) {}
  }
  class Vector3 {
    set = vi.fn()
    constructor(
      public x = 0,
      public y = 0,
      public z = 0
    ) {}
  }
  class Color {
    constructor(public value?: string) {}
  }
  class CanvasTexture {
    dispose = vi.fn()
    constructor(public canvas?: unknown) {}
  }
  class SpriteMaterial {
    dispose = vi.fn()
    constructor(public options?: unknown) {}
  }
  class Sprite {
    position = { set: vi.fn() }
    scale = { set: vi.fn() }
    userData: Record<string, unknown> = {}
    constructor(public material?: unknown) {
      threeState.sprites.push(this)
    }
  }
  class SphereGeometry {
    dispose = vi.fn()
  }
  class ConeGeometry {
    dispose = vi.fn()
    rotateZ = vi.fn()
    translate = vi.fn()
    constructor() {
      threeState.coneGeometries.push(this)
    }
  }
  class MeshStandardMaterial {
    color = { set: vi.fn() }
    emissive = { set: vi.fn() }
    emissiveIntensity = 0
    dispose = vi.fn()
    constructor() {
      threeState.materials.push(this)
    }
  }
  class Mesh {
    userData: Record<string, unknown> = {}
    visible = true
    position = {
      x: 0,
      y: 0,
      z: 0,
      set: (...position: [number, number, number]) => {
        if (this.userData.edgeLabel) {
          threeState.edgeMeshPositions.set(this, position)
          return
        }
        threeState.meshPositions.push(position)
      }
    }
    scale = { set: vi.fn(), setScalar: vi.fn() }
    quaternion = { setFromUnitVectors: vi.fn(), copy: vi.fn() }
    rotation = { x: 0, y: 0, z: 0 }
    constructor(
      public geometry?: unknown,
      public material?: unknown
    ) {
      threeState.meshes.push(this)
    }
  }
  class Group {
    add = vi.fn()
    remove = vi.fn()
  }
  class BufferGeometry {
    setFromPoints = vi.fn().mockReturnThis()
    setAttribute = vi.fn()
    computeVertexNormals = vi.fn()
    rotateZ = vi.fn()
    translate = vi.fn()
    dispose = vi.fn()
  }
  class Float32BufferAttribute {
    dispose = vi.fn()
    constructor(
      public array?: unknown,
      public itemSize?: number
    ) {}
  }
  class Raycaster {
    params = { Line: { threshold: 0 } }
    setFromCamera = vi.fn()
    intersectObjects = vi.fn(() => threeState.intersects)
  }
  class AmbientLight {}
  class DirectionalLight {
    position = { set: vi.fn() }
  }
  return {
    Scene,
    Fog,
    PerspectiveCamera,
    WebGLRenderer,
    Vector2,
    Vector3,
    Color,
    CanvasTexture,
    SpriteMaterial,
    Sprite,
    SphereGeometry,
    ConeGeometry,
    MeshStandardMaterial,
    Mesh,
    Group,
    BufferGeometry,
    Float32BufferAttribute,
    Raycaster,
    AmbientLight,
    DirectionalLight,
    DoubleSide: 2
  }
})

vi.mock('three/examples/jsm/controls/OrbitControls.js', () => {
  class OrbitControls {
    target = { set: vi.fn() }
    enableDamping = false
    dampingFactor = 0.08
    update = vi.fn()
    dispose = vi.fn()
    addEventListener = vi.fn()
    constructor() {
      threeState.controls = this
    }
  }
  return { OrbitControls }
})

import Graph3DCanvas from '@/components/organisms/Graph3DCanvas.vue'

const nodes = [
  { id: 'cls-1', label: 'Employee', type: 'class' as const, x: 0, y: 0 },
  { id: 'cls-2', label: 'Person', type: 'class' as const, x: 100, y: 0 }
]
const edges = [{ source: 'cls-1', target: 'cls-2', type: 'subclass_of' as const }]

function lastColorCall(material: { color: { set: Mock } }): unknown {
  const calls = material.color.set.mock.calls
  return calls[calls.length - 1]?.[0]
}

function lastScaleCall(mesh: { scale: { setScalar: Mock } }): unknown {
  const calls = mesh.scale.setScalar.mock.calls
  return calls[calls.length - 1]?.[0]
}

describe('Graph3DCanvas', () => {
  beforeEach(() => {
    threeState.renderer = null
    threeState.camera = null
    threeState.controls = null
    threeState.intersects = []
    threeState.materials = []
    threeState.sprites = []
    threeState.meshPositions = []
    threeState.coneGeometries = []
    threeState.meshes = []
    threeState.edgeMeshPositions = new Map()
    threeState.scene = null
    threeState.reducedMotion = false
    vi.stubGlobal('requestAnimationFrame', threeState.rafSpy)
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn()
        disconnect = vi.fn()
      }
    )
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  it('should initialize WebGL renderer, emit node-click on raycast, and dispose on unmount', async () => {
    // given/when: 3D canvas mounts
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges },
      attachTo: document.body
    })
    await nextTick()
    // then: renderer and controls are initialized and canvas is attached
    expect(threeState.renderer).not.toBeNull()
    expect(threeState.controls).not.toBeNull()
    expect(wrapper.find('[data-testid="graph-3d-canvas"]').exists()).toBe(true)
    expect(threeState.renderer?.render).toHaveBeenCalled()

    // when: a click hits a node mesh
    threeState.intersects = [{ object: { userData: { nodeId: 'cls-2' } } }]
    threeState.renderer?.domElement.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    // then: node-click is emitted with the original node
    expect(wrapper.emitted('node-click')?.[0]?.[0]).toMatchObject({ id: 'cls-2' })

    // when: component unmounts
    wrapper.unmount()
    // then: renderer, controls, geometry and materials are disposed
    expect(threeState.renderer?.dispose).toHaveBeenCalled()
    expect(threeState.controls?.dispose).toHaveBeenCalled()
  })

  it('should emit context-lost and fall back when WebGL context is lost', async () => {
    // given: canvas mounted
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    // when: WebGL context is lost
    const event = new Event('webglcontextlost', { cancelable: true })
    threeState.renderer?.domElement.dispatchEvent(event)
    await nextTick()
    // then: context-lost is emitted and the event is cancelled
    expect(wrapper.emitted('context-lost')).toBeTruthy()
    expect(event.defaultPrevented).toBe(true)
    wrapper.unmount()
  })

  it('should visually distinguish the selected node in 3D as a red sphere', async () => {
    // given/when: the 3D canvas mounts with cls-2 selected
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-2' }
    })
    await nextTick()
    // then: the selected node is recolored red
    const selectedColorCalls = threeState.materials.flatMap((material) =>
      material.color.set.mock.calls.map((call) => call[0])
    )
    expect(selectedColorCalls).toContain('#FF6B70')
    wrapper.unmount()
  })

  it('should render directed edges as ribbon arrows pointing at the target', async () => {
    // given: two classes joined by a subclass edge
    // when: the 3D scene builds
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    // then: every edge renders a ribbon shaft plus an oriented cone arrow head
    const edgeMeshes = threeState.meshes.filter(
      (mesh) => mesh.userData.edgeLabel === 'Employee — subClassOf — Person'
    )
    expect(edgeMeshes).toHaveLength(2)
    const cone = threeState.coneGeometries[0]
    const arrowMesh = edgeMeshes.find((mesh) => mesh.geometry === cone)
    const ribbonMesh = edgeMeshes.find((mesh) => mesh.geometry !== cone)
    expect(arrowMesh).toBeDefined()
    expect(ribbonMesh).toBeDefined()
    const arrow = arrowMesh as unknown as {
      quaternion: { setFromUnitVectors: Mock }
      material?: { emissive?: unknown }
    }
    expect(arrow.quaternion.setFromUnitVectors).toHaveBeenCalled()
    expect(arrow.material?.emissive).toBeDefined()
    // and: the arrow head sits at the target end, closer to the target than the ribbon start
    const [sourcePos, targetPos] = threeState.meshPositions.slice(-nodes.length)
    const arrowPos = threeState.edgeMeshPositions.get(arrowMesh)
    const ribbonPos = threeState.edgeMeshPositions.get(ribbonMesh)
    expect(arrowPos).toBeDefined()
    expect(ribbonPos).toBeDefined()
    if (!arrowPos || !ribbonPos) throw new Error('edge mesh positions not recorded')
    const arrowToTarget = Math.hypot(
      arrowPos[0] - targetPos[0],
      arrowPos[1] - targetPos[1],
      arrowPos[2] - targetPos[2]
    )
    const arrowToSource = Math.hypot(
      arrowPos[0] - sourcePos[0],
      arrowPos[1] - sourcePos[1],
      arrowPos[2] - sourcePos[2]
    )
    const ribbonToTarget = Math.hypot(
      ribbonPos[0] - targetPos[0],
      ribbonPos[1] - targetPos[1],
      ribbonPos[2] - targetPos[2]
    )
    expect(arrowToTarget).toBeLessThan(arrowToSource)
    expect(arrowToTarget).toBeLessThan(ribbonToTarget)
    wrapper.unmount()
  })

  it('should draw every 3D edge as the same solid ribbon regardless of edge type', async () => {
    // given: a subclass edge and an object property edge between the same nodes
    const mixedEdges = [
      ...edges,
      { source: 'cls-2', target: 'cls-1', type: 'object_property' as const }
    ]
    // when: the 3D scene builds
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges: mixedEdges } })
    await nextTick()
    // then: both edges share one solid ribbon geometry (no dashed variant) and the cone arrow
    const cone = threeState.coneGeometries[0]
    const ribbons = threeState.meshes.filter(
      (mesh) => mesh.userData.edgeLabel && mesh.geometry !== cone
    )
    expect(ribbons).toHaveLength(2)
    expect(ribbons[0]?.geometry).toBeDefined()
    expect(ribbons[0]?.geometry).toBe(ribbons[1]?.geometry)
    wrapper.unmount()
  })

  it('should highlight the newly selected node red before animating the scene switch', async () => {
    // given: a mounted 3D canvas with cls-1 selected
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-1' }
    })
    await nextTick()
    const initialMeshCount = threeState.meshes.length
    const initialMaterialCount = threeState.materials.length
    threeState.rafSpy.mockClear()
    // when: the selection moves to cls-2
    await wrapper.setProps({ selectedNodeId: 'cls-2' })
    await nextTick()
    // then: cls-2 turns red in the current scene with no relayout yet
    const node2Material = threeState.materials[1]
    expect(lastColorCall(node2Material)).toBe('#FF6B70')
    expect(threeState.meshes.length).toBe(initialMeshCount)
    expect(threeState.materials.length).toBe(initialMaterialCount)
    // when: the highlight beat elapses
    vi.advanceTimersByTime(180)
    // then: the scene rebuilds with fresh meshes and starts the animated transition
    expect(threeState.meshes.length).toBeGreaterThan(initialMeshCount)
    expect(threeState.materials.length).toBeGreaterThan(initialMaterialCount)
    expect(threeState.rafSpy).toHaveBeenCalled()
    wrapper.unmount()
  })

  it('should strengthen the hover highlight on the selected node', async () => {
    // given: cls-2 is selected and the pointer hits it
    threeState.intersects = [{ object: { userData: { nodeId: 'cls-2' } } }]
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-2' }
    })
    await nextTick()
    const node2Material = threeState.materials[1]
    const node2Mesh = threeState.meshes[1] as unknown as { scale: { setScalar: Mock } }
    expect(node2Material.emissiveIntensity).toBe(0.45)
    expect(lastScaleCall(node2Mesh)).toBe(1.6)
    // when: the pointer moves over the selected node
    await wrapper.get('canvas').trigger('pointermove', { clientX: 40, clientY: 30 })
    // then: the selected node keeps its red color but gains stronger glow and size
    expect(lastColorCall(node2Material)).toBe('#FF6B70')
    expect(node2Material.emissiveIntensity).toBe(0.8)
    expect(lastScaleCall(node2Mesh)).toBeCloseTo(1.76)
    // when: the pointer leaves
    await wrapper.get('canvas').trigger('pointerleave')
    // then: the selected state returns to its base glow and size
    expect(node2Material.emissiveIntensity).toBe(0.45)
    expect(lastScaleCall(node2Mesh)).toBe(1.6)
    wrapper.unmount()
  })

  it('should keep the hover highlight after the scene is rebuilt', async () => {
    // given: the pointer hovers unselected cls-2
    threeState.intersects = [{ object: { userData: { nodeId: 'cls-2' } } }]
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-1' }
    })
    await nextTick()
    await wrapper.get('canvas').trigger('pointermove', { clientX: 40, clientY: 30 })
    const materialsBefore = threeState.materials.length
    // when: the graph props change and the scene is rebuilt
    await wrapper.setProps({ nodes: nodes.map((node) => ({ ...node })) })
    await nextTick()
    // then: the rebuilt scene re-applies the hover highlight under the cursor
    const rebuiltMaterials = threeState.materials.slice(materialsBefore)
    expect(rebuiltMaterials.length).toBeGreaterThan(0)
    expect(
      rebuiltMaterials.filter((material) => lastColorCall(material) === '#222222')
    ).toHaveLength(1)
    wrapper.unmount()
  })

  it('should highlight a hovered node and restore its color on pointer leave', async () => {
    // given: pointer raycast hits node cls-2
    threeState.intersects = [{ object: { userData: { nodeId: 'cls-2' } } }]
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    const canvas = wrapper.get('canvas')
    // when: pointer moves over the node
    await canvas.trigger('pointermove', { clientX: 40, clientY: 30 })
    // then: the hovered node is recolored with the hover token
    const node2Material = threeState.materials[1]
    expect(lastColorCall(node2Material)).toBe('#222222')
    // when: pointer leaves the canvas
    await canvas.trigger('pointerleave')
    // then: the node returns to the base token color
    expect(lastColorCall(node2Material)).toBe('#111111')
    wrapper.unmount()
  })

  it('should place the selected node in the center, use the third axis, and create node labels', async () => {
    // given: a 2D context is available for label sprites
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      font: '',
      fillStyle: '',
      textBaseline: 'middle',
      measureText: () => ({ width: 80 }),
      fillText: vi.fn()
    } as unknown as CanvasRenderingContext2D)
    // when: the 3D canvas mounts with cls-2 selected
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-2' }
    })
    await nextTick()
    // then: every node has a text label sprite and the layout uses z
    expect(threeState.sprites.length).toBe(nodes.length)
    const zCoordinates = threeState.sprites
      .map((sprite) => sprite.position.set.mock.calls[0]?.[2])
      .filter((value): value is number => typeof value === 'number')
    expect(zCoordinates.some((value) => Math.abs(value) > 0.001)).toBe(true)
    wrapper.unmount()
    vi.restoreAllMocks()
  })

  it('should zoom the 3D camera with exposed zoom controls and reset on fitView', async () => {
    // given: a mounted 3D canvas
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    const controls = wrapper.vm as unknown as {
      zoomIn: () => void
      zoomOut: () => void
      fitView: () => void
    }
    const initialZ = threeState.camera?.position.z ?? 0
    // when: zoom in, zoom out and fit view are invoked
    controls.zoomIn()
    const zoomedInZ = threeState.camera?.position.z ?? 0
    controls.zoomOut()
    const zoomedOutZ = threeState.camera?.position.z ?? 0
    controls.fitView()
    const fittedZ = threeState.camera?.position.z ?? 0
    // then: the camera moves closer, farther, and resets to the fitted distance
    expect(zoomedInZ).toBeLessThan(initialZ)
    expect(zoomedOutZ).toBeGreaterThan(zoomedInZ)
    expect(fittedZ).toBeGreaterThan(0)
    wrapper.unmount()
  })

  it('should keep a minimum spacing between 3D nodes in a dense neighborhood', async () => {
    // given: a selected root with fourteen direct neighbors on the same BFS level
    const starNodes = [
      { id: 'root', label: 'Root', type: 'class' as const, x: 0, y: 0 },
      ...Array.from({ length: 14 }, (_, index) => ({
        id: `child-${index}`,
        label: `Child ${index}`,
        type: 'class' as const,
        x: 0,
        y: 0
      }))
    ]
    const starEdges = starNodes.slice(1).map((node) => ({
      source: 'root',
      target: node.id,
      type: 'subclass_of' as const
    }))
    // when: the 3D scene builds
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes: starNodes, edges: starEdges, selectedNodeId: 'root' }
    })
    await nextTick()
    const finalPositions = threeState.meshPositions.slice(-starNodes.length)
    // then: every pair of nodes is at least 12 node radii apart and the root stays centered
    let minPairDistance = Number.POSITIVE_INFINITY
    for (let i = 0; i < finalPositions.length; i += 1) {
      for (let j = i + 1; j < finalPositions.length; j += 1) {
        const a = finalPositions[i]
        const b = finalPositions[j]
        minPairDistance = Math.min(
          minPairDistance,
          Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        )
      }
    }
    expect(minPairDistance).toBeGreaterThanOrEqual(191)
    expect(finalPositions[0]).toEqual([0, 0, 0])
    wrapper.unmount()
  })

  it('should vary radii within a dense BFS shell instead of placing every node on one sphere surface', async () => {
    // given: root with twelve direct children on the same BFS level
    const denseNodes = [
      { id: 'root', label: 'Root', type: 'class' as const, x: 0, y: 0 },
      ...Array.from({ length: 12 }, (_, index) => ({
        id: `child-${index}`,
        label: `Child ${index}`,
        type: 'class' as const,
        x: 0,
        y: 0
      }))
    ]
    const denseEdges = denseNodes.slice(1).map((node) => ({
      source: 'root',
      target: node.id,
      type: 'subclass_of' as const
    }))
    // when: the 3D scene builds the dense level
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes: denseNodes, edges: denseEdges, selectedNodeId: 'root' }
    })
    await nextTick()
    const finalPositions = threeState.meshPositions.slice(-denseNodes.length)
    const radii = finalPositions.map(([x, y, z]) => Math.hypot(x, y, z)).slice(1)
    // then: children occupy a shell volume with distinct radii rather than one sphere
    const spread = Math.max(...radii) - Math.min(...radii)
    expect(spread).toBeGreaterThan(30)
    expect(new Set(radii.map((radius) => radius.toFixed(1))).size).toBeGreaterThan(1)
    wrapper.unmount()
  })

  it('should emit edge-hover with a concise triple label and edge-leave on pointer leave', async () => {
    // given: raycast hits an edge line with a subject-predicate-object label
    threeState.intersects = [
      { object: { userData: { edgeLabel: 'Employee — subClassOf — Person' } } }
    ]
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    const canvas = wrapper.get('canvas')
    // when: pointer moves over the edge
    await canvas.trigger('pointermove', { clientX: 40, clientY: 30 })
    // then: the hover event carries the concise triple label
    expect(wrapper.emitted('edge-hover')?.[0]?.[0]).toMatchObject({
      label: 'Employee — subClassOf — Person'
    })
    // and: the hovered edge is highlighted with the highlight token
    const edgeMaterial = threeState.materials[2]
    expect(lastColorCall(edgeMaterial)).toBe('#000000')
    // when: pointer leaves the canvas
    await canvas.trigger('pointerleave')
    // then: the tooltip is cleared and the edge returns to its semantic color
    expect(wrapper.emitted('edge-leave')).toHaveLength(1)
    expect(lastColorCall(edgeMaterial)).toBe('#111111')
    wrapper.unmount()
  })

  it('should not start continuous animation when reduced motion is preferred', async () => {
    // given: reduced motion is enabled
    threeState.reducedMotion = true
    threeState.rafSpy.mockClear()
    // when: canvas mounts
    const wrapper = mountWithProviders(Graph3DCanvas, { props: { nodes, edges } })
    await nextTick()
    // then: no animation loop is scheduled
    expect(threeState.rafSpy).not.toHaveBeenCalled()
    expect(threeState.renderer?.render).toHaveBeenCalled()
    wrapper.unmount()
  })
})
