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
          <button class="dialog__close" type="button" :aria-label="t('common.close_dialog')" :data-tooltip="t('editor_tooltips.dialog_close')" @click="requestClose('close_button')">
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
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { logUiEvent } from '@/utils/structured-logger'
import { X } from '@lucide/vue'
import { computed, ref, useId, watch } from 'vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    size?: 'sm' | 'md' | 'form' | 'lg' | 'xl'
    modal?: boolean
    dialogName?: string
  }>(),
  { modal: true }
)

const emit = defineEmits<{ close: [] }>()
const instanceId = useId()
const titleId = computed(() => `dialog-title-${instanceId}`)
const descriptionId = computed(() => `${titleId.value}-description`)
const dialogRef = ref<HTMLElement | null>(null)

function logName(): string {
  return props.dialogName ?? props.title.toLowerCase().replace(/\s+/g, '-')
}

function requestClose(reason: string): void {
  logUiEvent('ui.dialog.close', { dialog: logName(), reason }, 'debug')
  emit('close')
}

function onOverlayClick() {
  if (props.modal) return
  requestClose('overlay')
}

useModalFocus(() => props.open, {
  container: dialogRef,
  modal: props.modal !== false,
  onClose: () => requestClose('escape')
})

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) logUiEvent('ui.dialog.open', { dialog: logName() }, 'debug')
  },
  { immediate: true }
)
</script>

<style scoped>
.dialog-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--background) 78%, transparent);
  backdrop-filter: blur(4px);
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
  font-size: calc(var(--font-size-lg) + 1px);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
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
  width: var(--control-height-md);
  height: var(--control-height-md);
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
@media (max-width: 1023px) {
  .dialog__close {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
.dialog__footer {
  padding: var(--space-4) var(--space-6);
  border-top: 1px solid var(--border-default);
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
