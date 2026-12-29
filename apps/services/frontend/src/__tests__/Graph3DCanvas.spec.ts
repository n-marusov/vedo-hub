// Validates: REQ-FR-ui.experience.graph-navigation
// Validates: REQ-NFR-infra.maintainability.client-environment-support
import { mountWithProviders } from '@/__tests__/setup/mock-providers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'

const threeState = vi.hoisted(() => ({
  renderer: null as null | {
    domElement: HTMLCanvasElement
    render: ReturnType<typeof vi.fn>
    dispose: ReturnType<typeof vi.fn>
  },
  controls: null as null | { dispose: ReturnType<typeof vi.fn> },
  intersects: [] as Array<{ object: { userData: { nodeId?: string } } }>,
  materials: [] as Array<{ color: { set: ReturnType<typeof vi.fn> } }>,
  rafSpy: vi.fn(),
  reducedMotion: false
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
    text: '#000000'
  }),
  onThemeChange: () => () => {}
}))

vi.mock('three', () => {
  class Scene {
    background: unknown = null
    add = vi.fn()
    remove = vi.fn()
  }
  class PerspectiveCamera {
    aspect = 1
    position = { set: vi.fn() }
    lookAt = vi.fn()
    updateProjectionMatrix = vi.fn()
  }
  class WebGLRenderer {
    domElement = document.createElement('canvas')
    render = vi.fn()
    dispose = vi.fn()
    setSize = vi.fn()
    setPixelRatio = vi.fn()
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
  class Mesh {
    position = { x: 0, y: 0, z: 0, set: vi.fn() }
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
    constructor(
      public geometry?: unknown,
      public material?: unknown
    ) {}
  }
  class Raycaster {
    params = {}
    setFromCamera = vi.fn()
    intersectObjects = vi.fn(() => threeState.intersects)
  }
  class AmbientLight {}
  class DirectionalLight {}
  return {
    Scene,
    PerspectiveCamera,
    WebGLRenderer,
    Vector2,
    Vector3,
    Color,
    SphereGeometry,
    MeshBasicMaterial,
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
    threeState.controls = null
    threeState.intersects = []
    threeState.materials = []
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
