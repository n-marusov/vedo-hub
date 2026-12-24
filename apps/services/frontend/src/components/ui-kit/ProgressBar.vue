<!-- @ctx: UI-Kit ProgressBar component — determinate progress indicator -->
<template>
  <div
    class="progress"
    role="progressbar"
    :aria-valuenow="clampedValue"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-label="label || t('common.progress')"
  >
    <div class="progress__track">
      <div
        class="progress__fill"
        :class="[`progress__fill--${variant}`]"
        :style="{ width: `${clampedValue}%` }"
      ></div>
    </div>
    <span v-if="showLabel" class="progress__label">{{ clampedValue }}%</span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    value: number
    variant?: 'primary' | 'success' | 'warning' | 'error'
    showLabel?: boolean
    label?: string
  }>(),
  { variant: 'primary', showLabel: false }
)

const clampedValue = computed(() => Math.max(0, Math.min(100, props.value)))
</script>

<style scoped>
.progress {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
}

.progress__track {
  flex: 1;
  height: 6px;
  background: var(--surface-tertiary);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.progress__fill {
  height: 100%;
  border-radius: var(--radius-full);
  transition: width var(--transition-normal);
}

.progress__fill--primary { background: var(--primary); }
.progress__fill--success { background: var(--success); }
.progress__fill--warning { background: var(--warning); }
.progress__fill--error { background: var(--status-error); }

.progress__label {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  min-width: 32px;
  text-align: right;
}
</style>
