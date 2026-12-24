<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Dialog — Lattice modal with focus trap, aria-describedby, Esc close, focus return, logging -->
<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="dialog-overlay"
      @click.self="onOverlayClick"
      role="dialog"
      :aria-modal="modal"
      :aria-labelledby="titleId"
      :aria-describedby="description ? descriptionId : undefined"
    >
      <div ref="dialogRef" class="dialog" :class="`dialog--${size}`" tabindex="-1">
        <div class="dialog__header">
          <div class="dialog__heading">
            <h2 :id="titleId" class="dialog__title">{{ title }}</h2>
            <p v-if="description" :id="descriptionId" class="dialog__description">{{ description }}</p>
          </div>
          <button class="dialog__close" type="button" aria-label="Close dialog" @click="requestClose('close_button')">
            <X :size="16" aria-hidden="true" />
          </button>
        </div>
        <div class="dialog__body"><slot /></div>
        <div v-if="$slots.footer" class="dialog__footer"><slot name="footer" /></div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { logUiEvent } from '@/utils/structured-logger'
import { X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    size?: 'sm' | 'md' | 'form' | 'lg' | 'xl'
    modal?: boolean
    dialogName?: string
  }>(),
  { modal: false }
)

const emit = defineEmits<{ close: [] }>()
const titleId = computed(() => `dialog-title-${props.title.toLowerCase().replace(/\s+/g, '-')}`)
const descriptionId = computed(() => `${titleId.value}-description`)
const dialogRef = ref<HTMLElement | null>(null)
let previousFocus: HTMLElement | null = null

function logName(): string {
  return props.dialogName ?? props.title.toLowerCase().replace(/\s+/g, '-')
}

function requestClose(reason: string): void {
  logUiEvent('ui.dialog.close', { dialog: logName(), reason }, 'debug')
  emit('close')
}

function focusableElements(): HTMLElement[] {
  if (!dialogRef.value) return []
  return Array.from(
    dialogRef.value.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  )
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (!props.open) return
  if (event.key === 'Escape') {
    event.preventDefault()
    requestClose('escape')
    return
  }
  if (event.key !== 'Tab') return
  const focusable = focusableElements()
  if (focusable.length === 0) {
    event.preventDefault()
    dialogRef.value?.focus()
    return
  }
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  const active = document.activeElement
  if (event.shiftKey && (active === first || active === dialogRef.value)) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && active === last) {
    event.preventDefault()
    first.focus()
  }
}

function onOverlayClick() {
  if (props.modal) return
  requestClose('overlay')
}

watch(
  () => props.open,
  async (isOpen) => {
    if (isOpen) {
      previousFocus = document.activeElement as HTMLElement | null
      document.addEventListener('keydown', onDocumentKeydown)
      logUiEvent('ui.dialog.open', { dialog: logName() }, 'debug')
      await nextTick()
      const focusable = focusableElements()
      if (focusable.length > 0) focusable[0].focus()
      else dialogRef.value?.focus()
    } else {
      document.removeEventListener('keydown', onDocumentKeydown)
      previousFocus?.focus?.()
      previousFocus = null
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onDocumentKeydown)
})
</script>

<style scoped>
.dialog-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--background) 72%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  z-index: var(--z-modal);
}
.dialog {
  width: min(calc(100vw - 32px), 600px);
  background: var(--surface-overlay);
  color: var(--foreground);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl);
  max-height: 90vh;
  overflow: auto;
}
.dialog--sm { width: min(calc(100vw - 32px), 480px); }
.dialog--md { width: min(calc(100vw - 32px), 640px); }
.dialog--form { width: min(calc(100vw - 32px), 680px); }
.dialog--lg { width: min(calc(100vw - 32px), 800px); }
.dialog--xl { width: min(calc(100vw - 32px), 960px); }
.dialog__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
  border-bottom: 1px solid var(--border-default);
}
.dialog__heading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}
.dialog__title {
  margin: 0;
  color: var(--foreground);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
}
.dialog__description {
  margin: 0;
  white-space: pre-line;
  color: var(--muted-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
}
.dialog__close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}
.dialog__close:hover {
  background: var(--surface-hover);
  color: var(--foreground);
}
.dialog__close:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.dialog__body { padding: var(--space-6); }
.dialog__footer {
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--border-default);
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
