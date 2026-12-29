<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule CustomEdge — Vue Flow custom edge with styled path -->
<template>
  <g
    class="custom-edge__group"
    :aria-label="label"
    @mouseenter="onHover"
    @mousemove="onHover"
    @mouseleave="onLeave"
  >
    <path
      class="custom-edge__hit"
      :d="edgePath"
      fill="none"
      stroke="transparent"
      stroke-width="16"
    />
    <path
      :d="edgePath"
      class="custom-edge"
      :style="computedStyle"
      fill="none"
    />
  </g>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    id: string
    sourceX: number
    sourceY: number
    targetX: number
    targetY: number
    sourceWidth?: number
    sourceHeight?: number
    sourceRadius?: number
    targetWidth?: number
    targetHeight?: number
    targetRadius?: number
    label?: string
    style?: Partial<CSSStyleDeclaration>
  }>(),
  {
    sourceWidth: 0,
    sourceHeight: 0,
    sourceRadius: 0,
    targetWidth: 0,
    targetHeight: 0,
    targetRadius: 0
  }
)

const emit = defineEmits<{
  hover: [payload: { event: MouseEvent; label: string }]
  leave: []
}>()

function onHover(event: MouseEvent) {
  if (props.label) {
    emit('hover', { event, label: props.label })
  }
}

function onLeave() {
  emit('leave')
}

function boundaryPoint(
  centerX: number,
  centerY: number,
  width: number,
  height: number,
  towardX: number,
  towardY: number
): { x: number; y: number } {
  const dx = towardX - centerX
  const dy = towardY - centerY
  if (dx === 0 && dy === 0) return { x: centerX, y: centerY }
  if (width <= 0 || height <= 0) return { x: centerX, y: centerY }
  const halfWidth = width / 2
  const halfHeight = height / 2
  const scaleX = dx === 0 ? Number.POSITIVE_INFINITY : halfWidth / Math.abs(dx)
  const scaleY = dy === 0 ? Number.POSITIVE_INFINITY : halfHeight / Math.abs(dy)
  const scale = Math.min(scaleX, scaleY)
  return { x: centerX + dx * scale, y: centerY + dy * scale }
}

function circleBoundaryPoint(
  centerX: number,
  centerY: number,
  radius: number,
  towardX: number,
  towardY: number
): { x: number; y: number } {
  const dx = towardX - centerX
  const dy = towardY - centerY
  const length = Math.hypot(dx, dy)
  if (length === 0 || radius <= 0) return { x: centerX, y: centerY }
  return { x: centerX + (dx / length) * radius, y: centerY + (dy / length) * radius }
}

const edgePath = computed(() => {
  const source =
    props.sourceRadius > 0
      ? circleBoundaryPoint(
          props.sourceX,
          props.sourceY,
          props.sourceRadius,
          props.targetX,
          props.targetY
        )
      : boundaryPoint(
          props.sourceX,
          props.sourceY,
          props.sourceWidth,
          props.sourceHeight,
          props.targetX,
          props.targetY
        )
  const target =
    props.targetRadius > 0
      ? circleBoundaryPoint(
          props.targetX,
          props.targetY,
          props.targetRadius,
          props.sourceX,
          props.sourceY
        )
      : boundaryPoint(
          props.targetX,
          props.targetY,
          props.targetWidth,
          props.targetHeight,
          props.sourceX,
          props.sourceY
        )
  return `M${source.x},${source.y} L${target.x},${target.y}`
})

const computedStyle = computed(() => ({
  stroke: (props.style as Record<string, string>)?.stroke ?? 'var(--border-default)',
  strokeWidth: (props.style as Record<string, string>)?.strokeWidth ?? '1px',
  strokeDasharray: (props.style as Record<string, string>)?.strokeDasharray ?? 'none'
}))
</script>

<style scoped>
.custom-edge {
  pointer-events: none;
}

.custom-edge__hit {
  pointer-events: stroke;
  cursor: help;
}
</style>
