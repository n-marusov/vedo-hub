<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: WorkspaceResizeHandle — accessible vertical splitter for editor panel widths -->
<template>
  <div
    ref="handleRef"
    class="workspace-resize-handle"
    :class="{ 'workspace-resize-handle--dragging': dragging }"
    role="separator"
    aria-orientation="vertical"
    :aria-label="label"
    :aria-valuemin="min"
    :aria-valuemax="max"
    :aria-valuenow="modelValue"
    tabindex="0"
    @pointerdown="onPointerDown"
    @keydown="onKeydown"
    @dblclick="onReset"
  >
    <span class="workspace-resize-handle__grip" aria-hidden="true"></span>
  </div>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: number
    min: number
    max: number
    label: string
    invert?: boolean
    disabled?: boolean
  }>(),
  { invert: false, disabled: false }
)

const emit = defineEmits<{
  'update:modelValue': [value: number]
  resize: [payload: { width: number; input: 'pointer' | 'keyboard' | 'reset' }]
  reset: []
}>()

const STEP = 16

const handleRef = ref<HTMLElement | null>(null)
const dragging = ref(false)

let pointerId: number | null = null
let startX = 0
let startValue = 0

function clamp(value: number): number {
  return Math.min(props.max, Math.max(props.min, Math.round(value)))
}

function applyWidth(next: number, input: 'pointer' | 'keyboard' | 'reset'): void {
  const clamped = clamp(next)
  emit('update:modelValue', clamped)
  emit('resize', { width: clamped, input })
}

function onPointerMove(event: PointerEvent): void {
  if (!dragging.value) return
  const delta = (props.invert ? -1 : 1) * (event.clientX - startX)
  applyWidth(startValue + delta, 'pointer')
}

function onPointerUp(event: PointerEvent): void {
  if (!dragging.value) return
  dragging.value = false
  if (pointerId !== null && handleRef.value?.releasePointerCapture) {
    try {
      handleRef.value.releasePointerCapture(event.pointerId)
    } catch {
      // pointer capture may already be released
    }
  }
  pointerId = null
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
}

function onPointerDown(event: PointerEvent): void {
  if (props.disabled) return
  event.preventDefault()
  dragging.value = true
  pointerId = event.pointerId
  startX = event.clientX
  startValue = props.modelValue
  if (handleRef.value?.setPointerCapture) {
    try {
      handleRef.value.setPointerCapture(event.pointerId)
    } catch {
      // pointer capture is best-effort in jsdom/older browsers
    }
  }
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
}

function onKeydown(event: KeyboardEvent): void {
  if (props.disabled) return
  let next: number | null = null
  if (event.key === 'ArrowLeft') next = props.modelValue - STEP
  else if (event.key === 'ArrowRight') next = props.modelValue + STEP
  else if (event.key === 'Home') next = props.min
  else if (event.key === 'End') next = props.max
  if (next === null) return
  event.preventDefault()
  applyWidth(next, 'keyboard')
}

function onReset(): void {
  if (props.disabled) return
  emit('reset')
}

onBeforeUnmount(() => {
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', onPointerUp)
  window.removeEventListener('pointercancel', onPointerUp)
})
</script>

<style scoped>
.workspace-resize-handle {
  flex: 0 0 8px;
  width: 8px;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-sunken);
  border-left: 1px solid var(--border-subtle);
  border-right: 1px solid var(--border-subtle);
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}

.workspace-resize-handle:hover,
.workspace-resize-handle--dragging {
  background: var(--surface-hover);
}

.workspace-resize-handle:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.workspace-resize-handle__grip {
  width: 2px;
  height: 24px;
  border-radius: var(--radius-full);
  background: var(--text-muted);
}

@media (max-width: 1280px) {
  .workspace-resize-handle {
    display: none;
  }
}
</style>
