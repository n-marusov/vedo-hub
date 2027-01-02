// @hlv:artifact code-frontend implements spec-gui-ow-001
// @ctx: Three.js primitives for Graph3DCanvas — crossed ribbon-arrow edge geometry and node label sprites

import * as THREE from 'three'
import type { GraphThemeTokens } from './graphEnvironment'

export type Vec3 = [number, number, number]

export interface EdgeVisual {
  material: THREE.MeshStandardMaterial
  ribbon: THREE.Mesh
  arrow: THREE.Mesh
  label: string
  baseColor: string
}

export interface EdgeGeometries {
  ribbon: THREE.BufferGeometry
  arrow: THREE.ConeGeometry
}

export interface LabelSprite {
  sprite: THREE.Sprite
  disposables: Array<{ dispose: () => void }>
}

export const LABEL_WORLD_HEIGHT = 32
const LABEL_FONT_SIZE = 28
const LABEL_FONT_FAMILY = 'Inter, sans-serif'
const LABEL_PADDING = 10
const LABEL_MIN_WIDTH = 48
const RIBBON_WIDTH = 5
const RIBBON_HALF_WIDTH = 0.5
const EDGE_ROUGHNESS = 0.4
const EDGE_METALNESS = 0.35
const ARROW_LENGTH = 16
const ARROW_RADIUS = 8
const ARROW_SEGMENTS = 16
const EDGE_GAP = 3

const X_AXIS = new THREE.Vector3(1, 0, 0)
const directionVector = new THREE.Vector3()

export function createLabelSprite(label: string, tokens: GraphThemeTokens): LabelSprite | null {
  try {
    const canvas = document.createElement('canvas')
    if (typeof canvas.getContext !== 'function') return null
    const context = canvas.getContext('2d')
    if (!context) return null
    context.font = `600 ${LABEL_FONT_SIZE}px ${LABEL_FONT_FAMILY}`
    const textWidth = Math.max(
      LABEL_MIN_WIDTH,
      Math.ceil(context.measureText(label).width) + LABEL_PADDING * 2
    )
    canvas.width = textWidth
    canvas.height = LABEL_FONT_SIZE + LABEL_PADDING * 2
    context.font = `600 ${LABEL_FONT_SIZE}px ${LABEL_FONT_FAMILY}`
    context.fillStyle = tokens.text
    context.textBaseline = 'middle'
    context.fillText(label, LABEL_PADDING, canvas.height / 2)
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

// Unit-length solid ribbon (X ∈ [0, 1]) built as two crossed strips so the band
// keeps a 3D volume from any camera angle.
function buildRibbonGeometry(): THREE.BufferGeometry {
  const hw = RIBBON_HALF_WIDTH
  const positions: number[] = [
    0,
    -hw,
    0,
    0,
    hw,
    0,
    1,
    hw,
    0,
    0,
    -hw,
    0,
    1,
    hw,
    0,
    1,
    -hw,
    0,
    0,
    0,
    -hw,
    0,
    0,
    hw,
    1,
    0,
    hw,
    0,
    0,
    -hw,
    1,
    0,
    hw,
    1,
    0,
    -hw
  ]
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(new Float32Array(positions), 3)
  )
  geometry.computeVertexNormals()
  return geometry
}

export function createEdgeMaterial(color: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness: EDGE_ROUGHNESS,
    metalness: EDGE_METALNESS,
    side: THREE.DoubleSide,
    fog: true
  })
}

export function createEdgeGeometries(): EdgeGeometries {
  const arrow = new THREE.ConeGeometry(ARROW_RADIUS, ARROW_LENGTH, ARROW_SEGMENTS)
  arrow.rotateZ(-Math.PI / 2)
  arrow.translate(ARROW_LENGTH / 2, 0, 0)
  return {
    ribbon: buildRibbonGeometry(),
    arrow
  }
}

export function disposeEdgeGeometries(geometries: EdgeGeometries): void {
  geometries.ribbon.dispose()
  geometries.arrow.dispose()
}

export function updateEdgeVisual(
  visual: EdgeVisual,
  source: Vec3,
  target: Vec3,
  nodeRadius: number
): void {
  const dx = target[0] - source[0]
  const dy = target[1] - source[1]
  const dz = target[2] - source[2]
  const length = Math.hypot(dx, dy, dz)
  if (length <= 1e-3) {
    visual.ribbon.visible = false
    visual.arrow.visible = false
    return
  }
  const dirX = dx / length
  const dirY = dy / length
  const dirZ = dz / length
  const offset = nodeRadius + EDGE_GAP
  const shaftLength = Math.max(1, length - offset * 2 - ARROW_LENGTH)
  const startX = source[0] + dirX * offset
  const startY = source[1] + dirY * offset
  const startZ = source[2] + dirZ * offset
  directionVector.set(dirX, dirY, dirZ)
  visual.ribbon.visible = true
  visual.ribbon.position.set(startX, startY, startZ)
  visual.ribbon.quaternion.setFromUnitVectors(X_AXIS, directionVector)
  visual.ribbon.scale.set(shaftLength, RIBBON_WIDTH, RIBBON_WIDTH)
  visual.arrow.visible = true
  visual.arrow.position.set(
    startX + dirX * shaftLength,
    startY + dirY * shaftLength,
    startZ + dirZ * shaftLength
  )
  visual.arrow.quaternion.setFromUnitVectors(X_AXIS, directionVector)
}
