<!-- @ctx: Editor-scoped accessible tooltip layer for every interactive control in OntologyWorkspace -->
<template>
  <Teleport to="body">
    <div
      v-if="visible"
      :id="tooltipId"
      ref="bubbleRef"
      class="editor-tooltip"
      role="tooltip"
      :style="tooltipStyle"
    >
      {{ text }}
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import {
  CONTROL_SELECTOR,
  hasExistingTooltip,
  isEditorControl,
  resolveControlTooltipText
} from '@/utils/controlTooltip'
import { nextTick, onBeforeUnmount, onMounted, ref, useId } from 'vue'

const HOVER_DELAY_MS = 300
const VIEWPORT_MARGIN = 8

const tooltipId = `editor-tooltip-${useId()}`
const bubbleRef = ref<HTMLElement | null>(null)
const visible = ref(false)
const text = ref('')
const tooltipStyle = ref<Record<string, string>>({})

let hoverControl: Element | null = null
let activeControl: Element | null = null
let showTimer: number | null = null
let frame: number | null = null
let pointerPosition: { x: number; y: number } | null = null
let pointerMode = false

const stashedTitles = new Map<Element, string>()
const stashedDescribedBy = new Map<Element, string | null>()

function cancelShowTimer(): void {
  if (showTimer === null) return
  window.clearTimeout(showTimer)
  showTimer = null
}

function restoreControlAttributes(control: Element): void {
  const title = stashedTitles.get(control)
  if (title !== undefined) {
    control.setAttribute('title', title)
    stashedTitles.delete(control)
  }
  if (stashedDescribedBy.has(control)) {
    const previous = stashedDescribedBy.get(control)
    if (previous === null || previous === undefined) {
      control.removeAttribute('aria-describedby')
    } else {
      control.setAttribute('aria-describedby', previous)
    }
    stashedDescribedBy.delete(control)
  }
}

function hideTooltip(): void {
  if (activeControl) restoreControlAttributes(activeControl)
  activeControl = null
  visible.value = false
  text.value = ''
}

function clearHover(): void {
  hoverControl = null
  cancelShowTimer()
  hideTooltip()
}

function updatePosition(): void {
  if (!activeControl || !visible.value) return
  const rect = activeControl.getBoundingClientRect()
  const bubble = bubbleRef.value
  const bubbleWidth = bubble?.offsetWidth ?? 0
  const bubbleHeight = bubble?.offsetHeight ?? 0
  const viewportWidth = window.innerWidth || 0
  const viewportHeight = window.innerHeight || 0
  const centeredLeft = rect.left + rect.width / 2 - bubbleWidth / 2
  const maxLeft = Math.max(VIEWPORT_MARGIN, viewportWidth - bubbleWidth - VIEWPORT_MARGIN)
  const left = Math.min(Math.max(centeredLeft, VIEWPORT_MARGIN), maxLeft)
  let top = rect.bottom + VIEWPORT_MARGIN
  if (
    viewportHeight > 0 &&
    top + bubbleHeight > viewportHeight - VIEWPORT_MARGIN &&
    rect.top - bubbleHeight - VIEWPORT_MARGIN >= VIEWPORT_MARGIN
  ) {
    top = rect.top - bubbleHeight - VIEWPORT_MARGIN
  }
  tooltipStyle.value = {
    left: `${Math.round(left)}px`,
    top: `${Math.round(top)}px`
  }
}

function showTooltip(control: Element): void {
  if (control === activeControl) {
    updatePosition()
    return
  }
  if (
    !control.matches(CONTROL_SELECTOR) ||
    !isEditorControl(control) ||
    hasExistingTooltip(control)
  ) {
    return
  }
  const resolved = resolveControlTooltipText(control)
  if (!resolved) return
  hideTooltip()

  if (control.hasAttribute('title')) {
    stashedTitles.set(control, control.getAttribute('title') ?? '')
    control.removeAttribute('title')
  }
  const describedBy = control.getAttribute('aria-describedby')
  stashedDescribedBy.set(control, describedBy)
  control.setAttribute('aria-describedby', describedBy ? `${describedBy} ${tooltipId}` : tooltipId)

  activeControl = control
  text.value = resolved
  tooltipStyle.value = { left: '-9999px', top: '0px' }
  visible.value = true
  void nextTick(updatePosition)
}

function setHoverControl(control: Element | null): void {
  if (control === hoverControl) {
    if (visible.value) updatePosition()
    return
  }
  cancelShowTimer()
  if (activeControl && activeControl !== control) hideTooltip()
  hoverControl = control
  if (!control) return
  showTimer = window.setTimeout(() => {
    showTimer = null
    if (hoverControl === control) showTooltip(control)
  }, HOVER_DELAY_MS)
}

function resolvePointerControl(target: EventTarget | null): Element | null {
  if (!(target instanceof Element)) return null
  const control = target.closest(CONTROL_SELECTOR)
  return control && isEditorControl(control) ? control : null
}

function onPointerOver(event: PointerEvent): void {
  pointerMode = true
  // Real browsers use elementFromPoint (handles disabled controls); jsdom falls back to the event target.
  if (typeof document.elementFromPoint === 'function') return
  setHoverControl(resolvePointerControl(event.target))
}

function onPointerMove(event: PointerEvent): void {
  pointerMode = true
  pointerPosition = { x: event.clientX, y: event.clientY }
  if (frame !== null) return
  frame = window.requestAnimationFrame(() => {
    frame = null
    if (!pointerPosition) return
    const raw =
      typeof document.elementFromPoint === 'function'
        ? document.elementFromPoint(pointerPosition.x, pointerPosition.y)
        : null
    if (!raw) return
    const control = resolvePointerControl(raw)
    setHoverControl(control)
  })
}

function onPointerDown(): void {
  pointerMode = true
  clearHover()
}

function onKeyDown(event: KeyboardEvent): void {
  pointerMode = false
  if (event.key === 'Escape') clearHover()
}

function onFocusIn(event: FocusEvent): void {
  if (pointerMode) return
  const control = resolvePointerControl(event.target)
  if (!control) return
  cancelShowTimer()
  hoverControl = null
  showTooltip(control)
}

function onFocusOut(event: FocusEvent): void {
  if (!activeControl) return
  const next = event.relatedTarget
  if (next instanceof Node && activeControl.contains(next)) return
  if (event.target === activeControl || activeControl.contains(event.target as Node)) {
    hideTooltip()
  }
}

function onInput(): void {
  if (!activeControl) return
  if (activeControl.matches('input, textarea, select')) hideTooltip()
}

function onViewportChange(): void {
  clearHover()
}

function onDocumentClick(): void {
  clearHover()
}

onMounted(() => {
  document.addEventListener('pointerover', onPointerOver, true)
  document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
  document.addEventListener('pointerdown', onPointerDown, true)
  document.addEventListener('keydown', onKeyDown, true)
  document.addEventListener('focusin', onFocusIn, true)
  document.addEventListener('focusout', onFocusOut, true)
  document.addEventListener('input', onInput, true)
  document.addEventListener('click', onDocumentClick, true)
  window.addEventListener('scroll', onViewportChange, true)
  window.addEventListener('resize', onViewportChange)
})

onBeforeUnmount(() => {
  cancelShowTimer()
  if (frame !== null) window.cancelAnimationFrame(frame)
  frame = null
  clearHover()
  for (const control of Array.from(stashedTitles.keys())) restoreControlAttributes(control)
  for (const control of Array.from(stashedDescribedBy.keys())) restoreControlAttributes(control)
  document.removeEventListener('pointerover', onPointerOver, true)
  document.removeEventListener('pointermove', onPointerMove, true)
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKeyDown, true)
  document.removeEventListener('focusin', onFocusIn, true)
  document.removeEventListener('focusout', onFocusOut, true)
  document.removeEventListener('input', onInput, true)
  document.removeEventListener('click', onDocumentClick, true)
  window.removeEventListener('scroll', onViewportChange, true)
  window.removeEventListener('resize', onViewportChange)
})
</script>

<style scoped>
.editor-tooltip {
  position: fixed;
  z-index: var(--z-toast);
  max-width: 280px;
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--surface-overlay);
  color: var(--text-primary);
  box-shadow: var(--shadow-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: 1.35;
  overflow-wrap: anywhere;
  pointer-events: none;
  animation: editor-tooltip-in 120ms ease-out;
}

@keyframes editor-tooltip-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .editor-tooltip {
    animation: none;
  }
}
</style>
