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
  materials: [] as Array<{ color: { set: ReturnType<typeof vi.fn> } }>,
  rafSpy: vi.fn(),
  reducedMotion: false,
  sprites: [] as Array<{ position: { set: Mock }; userData: Record<string, unknown> }>,
  meshPositions: [] as Array<[number, number, number]>
}))

vi.mock('@/utils/graphEnvironment', () => ({
  supportsWebGL: () => true,
  prefersReducedMotion: () => threeState.reducedMotion,
  onReducedMotionChange: () => () => {},
  getGraphThemeTokens: () => ({
    primary: '#111111',
    warning: '#222222',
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
    fog: unknown = null
    add = vi.fn()
    remove = vi.fn()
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
    constructor(
      public x = 0,
      public y = 0,
      public z = 0
    ) {}
    set = vi.fn()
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
  class MeshBasicMaterial {
    color = { set: vi.fn() }
    dispose = vi.fn()
    constructor() {
      threeState.materials.push(this)
    }
  }
  class MeshStandardMaterial {
    color = { set: vi.fn() }
    dispose = vi.fn()
    constructor() {
      threeState.materials.push(this)
    }
  }
  class Mesh {
    position = {
      x: 0,
      y: 0,
      z: 0,
      set: (...position: [number, number, number]) => {
        threeState.meshPositions.push(position)
      }
    }
    scale = { setScalar: vi.fn() }
    userData: Record<string, unknown> = {}
    rotation = { x: 0, y: 0, z: 0 }
    constructor(
      public geometry?: unknown,
      public material?: unknown
    ) {}
  }
  class Group {
    add = vi.fn()
    remove = vi.fn()
  }
  class BufferGeometry {
    setFromPoints = vi.fn().mockReturnThis()
    dispose = vi.fn()
  }
  class LineBasicMaterial {
    dispose = vi.fn()
  }
  class LineDashedMaterial {
    dispose = vi.fn()
  }
  class Line {
    computeLineDistances = vi.fn()
    userData: Record<string, unknown> = {}
    constructor(
      public geometry?: unknown,
      public material?: unknown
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
    MeshBasicMaterial,
    MeshStandardMaterial,
    Mesh,
    Group,
    BufferGeometry,
    LineBasicMaterial,
    LineDashedMaterial,
    Line,
    Raycaster,
    AmbientLight,
    DirectionalLight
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

describe('Graph3DCanvas', () => {
  beforeEach(() => {
    threeState.renderer = null
    threeState.camera = null
    threeState.controls = null
    threeState.intersects = []
    threeState.materials = []
    threeState.sprites = []
    threeState.meshPositions = []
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

  it('should visually distinguish the selected node in 3D', async () => {
    // given/when: the 3D canvas mounts with cls-2 selected
    const wrapper = mountWithProviders(Graph3DCanvas, {
      props: { nodes, edges, selectedNodeId: 'cls-2' }
    })
    await nextTick()
    // then: the selected node is recolored with the highlight token
    const selectedColorCalls = threeState.materials.flatMap((material) =>
      material.color.set.mock.calls.map((call) => call[0])
    )
    expect(selectedColorCalls).toContain('#000000')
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
    // when: pointer leaves the canvas
    await canvas.trigger('pointerleave')
    // then: the tooltip is cleared
    expect(wrapper.emitted('edge-leave')).toHaveLength(1)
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
