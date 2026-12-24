<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Status badge — status conveyed by icon + text + color (never color alone) -->
<template>
  <span :class="['status-badge', `status-badge--${tone}`]" :aria-label="label">
    <component :is="iconComponent" :size="12" class="status-badge__icon" aria-hidden="true" />
    <span class="status-badge__text">{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { AlertTriangle, CheckCircle2, Circle, Info, XCircle } from '@lucide/vue'
import { computed } from 'vue'

const props = defineProps<{
  label: string
  tone?: 'neutral' | 'info' | 'success' | 'warning' | 'error'
}>()

const tone = computed(() => props.tone ?? 'neutral')

const iconComponent = computed(() => {
  switch (tone.value) {
    case 'success':
      return CheckCircle2
    case 'warning':
      return AlertTriangle
    case 'error':
      return XCircle
    case 'info':
      return Info
    default:
      return Circle
  }
})
</script>

<style scoped>
.status-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  line-height: 1;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  white-space: nowrap;
}
.status-badge__icon {
  flex-shrink: 0;
}
.status-badge--neutral {
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  border-color: var(--border-default);
}
.status-badge--info {
  background: var(--status-info-bg);
  color: var(--status-info);
  border-color: color-mix(in srgb, var(--status-info) 30%, transparent);
}
.status-badge--success {
  background: var(--status-success-bg);
  color: var(--status-success);
  border-color: color-mix(in srgb, var(--status-success) 30%, transparent);
}
.status-badge--warning {
  background: var(--status-warning-bg);
  color: var(--status-warning);
  border-color: color-mix(in srgb, var(--status-warning) 30%, transparent);
}
.status-badge--error {
  background: var(--status-error-bg);
  color: var(--status-error);
  border-color: color-mix(in srgb, var(--status-error) 30%, transparent);
}
</style>
