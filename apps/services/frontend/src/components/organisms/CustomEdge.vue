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

const props = defineProps<{
  id: string
  sourceX: number
  sourceY: number
  targetX: number
  targetY: number
  label?: string
  style?: Partial<CSSStyleDeclaration>
}>()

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

const edgePath = computed(() => {
  const dx = props.targetX - props.sourceX
  const cx = dx * 0.5
  return `M${props.sourceX},${props.sourceY} C${props.sourceX + cx},${props.sourceY} ${props.targetX - cx},${props.targetY} ${props.targetX},${props.targetY}`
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
