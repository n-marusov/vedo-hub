<!-- @ctx: UI-Kit Toast — Lattice feedback toast with live region and safe placement -->
<template>
  <Teleport to="body">
    <Transition
      enter-active-class="toast-enter-active"
      leave-active-class="toast-leave-active"
      enter-from-class="toast-enter-from"
      leave-to-class="toast-leave-to"
    >
      <div
        v-if="toastVisible"
        :role="toastType === 'error' ? 'alert' : 'status'"
        :aria-live="toastType === 'error' ? 'assertive' : 'polite'"
        class="toast"
        :class="`toast--${toastType}`"
      >
        <div class="toast-body">
          <component
            :is="toastType === 'success' ? CircleCheck : AlertCircle"
            :size="16"
            class="toast-icon"
            aria-hidden="true"
          />
          <span class="toast-message">{{ toastMessage }}</span>
        </div>
        <button
          class="toast-close"
          type="button"
          :aria-label="t('toast.close')"
          @click="dismissToast"
        >
          <X :size="14" aria-hidden="true" />
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { logUiEvent } from '@/utils/structured-logger'
import { AlertCircle, CircleCheck, X } from '@lucide/vue'
import { watch } from 'vue'

const { t } = useI18n()
const { toastMessage, toastType, toastVisible, dismissToast } = useToast()

watch(toastVisible, (visible) => {
  if (visible) {
    logUiEvent('ui.toast.show', { tone: toastType.value }, 'debug')
  }
})
</script>

<style scoped>
.toast {
  position: fixed;
  bottom: calc(var(--space-6) + env(safe-area-inset-bottom, 0px));
  right: var(--space-6);
  z-index: var(--z-toast);

  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);

  min-width: 280px;
  max-width: min(480px, calc(100vw - 32px));
  padding: var(--space-2) var(--space-3);

  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-overlay);
  color: var(--foreground);
  box-shadow: var(--shadow-lg);
}

.toast--success {
  border-left: 3px solid var(--status-success);
}

.toast--error {
  border-left: 3px solid var(--status-error);
}

.toast--success .toast-icon {
  color: var(--status-success);
}

.toast--error .toast-icon {
  color: var(--status-error);
}

.toast-body {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex: 1;
}

.toast-icon {
  flex-shrink: 0;
}

.toast-message {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  word-break: break-word;
}

.toast-close {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

@media (max-width: 1023px) {
  .toast-close {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
.toast-close:hover {
  background-color: var(--surface-hover);
  color: var(--foreground);
}

.toast-close:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
}

.toast-enter-active {
  transition: opacity var(--transition-normal), transform var(--transition-normal);
}

.toast-leave-active {
  transition: opacity var(--transition-fast), transform var(--transition-fast);
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(8px);
}
</style>
