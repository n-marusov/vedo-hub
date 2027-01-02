// @hlv:artifact code-frontend implements spec-gui-ow-001
// @ctx: Deterministic 3D BFS layout for Graph3DCanvas — spherical shells with variable radius and minimum node spacing

import type { GraphEdge, GraphNode } from '@/types/graph'
import type { Vec3 } from '@/utils/graph3dPrimitives'

const GOLDEN_ANGLE_RAD = Math.PI * (3 - Math.sqrt(5))
const LEVEL_RADIUS_SPREAD = 0.35
const RADIAL_FRACTION_SEED = 0.7548776662
const LEVEL_RADIAL_SHIFT = 0.37
const LEVEL_TWIST = 0.65
const LEVEL_ANGLE_SHIFT = 0.9
const SINGLE_NODE_ANGLE_SHIFT = 0.65
const LEVEL_FRACTION_SEED = 0.61803398875
const MIN_LAYER_RADIUS_FACTOR = 2.5
// Minimum center-to-center distance between nodes: 12 node radii (6 diameters).
const MIN_SPACING_RADIUS_FACTOR = 12
const SPACING_RELAXATION_ITERATIONS = 30
const SPACING_RELAXATION_MARGIN = 0.5
const MAX_RELAXED_NODES = 2000
const SPHERE_VOLUME_FACTOR = 3 / (4 * Math.PI)
const GOLDEN_ANGLE_FALLBACK_A = 2.399963229728653
const GOLDEN_ANGLE_FALLBACK_B = 1.61803398875

export function compute3DPositions(
  nodes: GraphNode[],
  edges: GraphEdge[],
  selectedNodeId: string | null | undefined,
  nodeRadius: number,
  layerSpacing: number
): Map<string, Vec3> {
  const positions = new Map<string, Vec3>()
  if (nodes.length === 0) return positions
  const known = new Set(nodes.map((node) => node.id))
  const rootId = selectedNodeId && known.has(selectedNodeId) ? selectedNodeId : nodes[0].id
  const adjacency = new Map<string, Set<string>>()
  for (const node of nodes) adjacency.set(node.id, new Set())
  for (const edge of edges) {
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

  const minDistance = nodeRadius * MIN_SPACING_RADIUS_FACTOR
  const sortedLevels = [...levels.entries()].sort(([left], [right]) => left - right)
  for (const [level, levelNodes] of sortedLevels) {
    const ordered = [...levelNodes].sort((left, right) => left.id.localeCompare(right.id))
    if (level === 0) {
      positions.set(ordered[0].id, [0, 0, 0])
      continue
    }
    const count = ordered.length
    const minRadius = Math.max(
      nodeRadius * MIN_LAYER_RADIUS_FACTOR,
      (level - LEVEL_RADIUS_SPREAD) * layerSpacing
    )
    const minCube = minRadius ** 3
    // Shell volume must fit `count` nodes spaced by `minDistance`.
    const requiredMaxRadius = Math.cbrt(minCube + count * minDistance ** 3 * SPHERE_VOLUME_FACTOR)
    const maxRadius = Math.max((level + LEVEL_RADIUS_SPREAD) * layerSpacing, requiredMaxRadius)
    const maxCube = maxRadius ** 3
    const twist = level * LEVEL_TWIST
    ordered.forEach((node, index) => {
      const levelFraction = (level * LEVEL_FRACTION_SEED) % 1
      const radialFraction = ((index + 0.5) * RADIAL_FRACTION_SEED + level * LEVEL_RADIAL_SHIFT) % 1
      const radius = Math.cbrt(minCube + radialFraction * (maxCube - minCube))
      const yUnit = count === 1 ? 1 - 2 * levelFraction : 1 - (2 * index + 1) / count
      const ringRadius = Math.sqrt(Math.max(0, 1 - yUnit * yUnit))
      const angle =
        count === 1
          ? level * GOLDEN_ANGLE_RAD + SINGLE_NODE_ANGLE_SHIFT
          : GOLDEN_ANGLE_RAD * index + twist + level * LEVEL_ANGLE_SHIFT
      positions.set(node.id, [
        Math.cos(angle) * ringRadius * radius,
        yUnit * radius,
        Math.sin(angle) * ringRadius * radius
      ])
    })
  }

  enforceMinimumSpacing(positions, rootId, minDistance)
  return positions
}

function cellKey(x: number, y: number, z: number): string {
  return `${x},${y},${z}`
}

// Deterministic pairwise relaxation: the selected root stays at the origin,
// every other pair closer than `minDistance` is pushed apart. Uses a uniform
// grid so the pass stays O(n) per iteration on large neighborhoods.
function enforceMinimumSpacing(
  positions: Map<string, Vec3>,
  rootId: string,
  minDistance: number
): void {
  const ids = [...positions.keys()].sort()
  if (ids.length < 2 || ids.length > MAX_RELAXED_NODES) return
  const minDistanceSquared = minDistance * minDistance
  const cellSize = minDistance
  for (let iteration = 0; iteration < SPACING_RELAXATION_ITERATIONS; iteration += 1) {
    const grid = new Map<string, number[]>()
    for (let index = 0; index < ids.length; index += 1) {
      const position = positions.get(ids[index])
      if (!position) continue
      const key = cellKey(
        Math.floor(position[0] / cellSize),
        Math.floor(position[1] / cellSize),
        Math.floor(position[2] / cellSize)
      )
      const bucket = grid.get(key)
      if (bucket) bucket.push(index)
      else grid.set(key, [index])
    }
    let moved = false
    for (let firstIndex = 0; firstIndex < ids.length; firstIndex += 1) {
      const firstId = ids[firstIndex]
      const first = positions.get(firstId)
      if (!first) continue
      const cellX = Math.floor(first[0] / cellSize)
      const cellY = Math.floor(first[1] / cellSize)
      const cellZ = Math.floor(first[2] / cellSize)
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
          for (let offsetZ = -1; offsetZ <= 1; offsetZ += 1) {
            const bucket = grid.get(cellKey(cellX + offsetX, cellY + offsetY, cellZ + offsetZ))
            if (!bucket) continue
            for (const secondIndex of bucket) {
              if (secondIndex <= firstIndex) continue
              const secondId = ids[secondIndex]
              const second = positions.get(secondId)
              if (!second) continue
              let dx = second[0] - first[0]
              let dy = second[1] - first[1]
              let dz = second[2] - first[2]
              const distanceSquared = dx * dx + dy * dy + dz * dz
              if (distanceSquared >= minDistanceSquared) continue
              let distance = Math.sqrt(distanceSquared)
              if (distance < 1e-6) {
                const angle =
                  (firstIndex + 1) * GOLDEN_ANGLE_FALLBACK_A +
                  (secondIndex + 1) * GOLDEN_ANGLE_FALLBACK_B
                dx = Math.cos(angle)
                dy = 0
                dz = Math.sin(angle)
                distance = 1
              }
              const unitX = dx / distance
              const unitY = dy / distance
              const unitZ = dz / distance
              const overlap = minDistance - distance + SPACING_RELAXATION_MARGIN
              const firstPinned = firstId === rootId
              const secondPinned = secondId === rootId
              if (firstPinned && secondPinned) continue
              if (firstPinned) {
                second[0] += unitX * overlap
                second[1] += unitY * overlap
                second[2] += unitZ * overlap
              } else if (secondPinned) {
                first[0] -= unitX * overlap
                first[1] -= unitY * overlap
                first[2] -= unitZ * overlap
              } else {
                const half = overlap / 2
                first[0] -= unitX * half
                first[1] -= unitY * half
                first[2] -= unitZ * half
                second[0] += unitX * half
                second[1] += unitY * half
                second[2] += unitZ * half
              }
              moved = true
            }
          }
        }
      }
    }
    if (!moved) break
  }
}
