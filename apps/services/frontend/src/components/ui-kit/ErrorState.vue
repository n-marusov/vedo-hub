<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared error state primitive with retry action -->
<template>
  <div
    class="error-state"
    :class="{ 'error-state--offline': offline }"
    role="alert"
    data-testid="ui-kit-error-state"
    :data-state="offline ? 'offline' : 'error'"
  >
    <WifiOff v-if="offline" :size="24" class="error-state__icon" aria-hidden="true" />
    <AlertCircle v-else :size="24" class="error-state__icon" aria-hidden="true" />
    <p class="error-state__title">{{ title }}</p>
    <p v-if="message" class="error-state__message">{{ message }}</p>
    <button
      v-if="retryLabel"
      type="button"
      class="error-state__retry"
      :data-testid="retryTestid"
      :data-tooltip="t('ui_tooltips.retry')"
      @click="$emit('retry')"
    >
      {{ retryLabel }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { AlertCircle, WifiOff } from '@lucide/vue'

const { t } = useI18n()

withDefaults(
  defineProps<{
    title: string
    message?: string
    retryLabel?: string
    retryTestid?: string
    offline?: boolean
  }>(),
  { retryLabel: '', retryTestid: 'ui-kit-error-state-retry', offline: false }
)

defineEmits<{ retry: [] }>()
</script>

<style scoped>
.error-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-8) var(--space-4);
  text-align: center;
  color: var(--text-secondary);
}
.error-state__icon {
  color: var(--status-error);
}
.error-state__title {
  margin: 0;
  color: var(--text-primary);
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-base);
}
.error-state__message {
  margin: 0;
  max-width: 52ch;
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}
.error-state__retry {
  min-height: var(--control-height-md);
  margin-top: var(--space-2);
  padding: 0 var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--primary-foreground);
  background: var(--primary);
  border-radius: var(--radius-md);
  transition: background-color var(--transition-fast);
}
.error-state__retry:hover {
  background: var(--primary-hover);
}
.error-state__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
@media (max-width: 1023px) {
  .error-state__retry {
    min-height: var(--touch-target);
  }
}
</style>
