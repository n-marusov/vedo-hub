<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Select component — accessible Lattice select with error wiring and placeholder -->
<template>
  <div :class="['select-group', { 'select-group--error': error }]">
    <label v-if="!hideLabel" :for="selectId" class="select-group__label">{{ label }}</label>
    <select
      v-bind="$attrs"
      :id="selectId"
      :value="modelValue"
      :disabled="disabled"
      :aria-disabled="disabled"
      :aria-label="ariaLabel || (hideLabel ? label : undefined)"
      :aria-invalid="!!error"
      :aria-describedby="error ? errorId : undefined"
      :class="['select', `select--${size}`, { 'select--placeholder': isPlaceholder }]"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-if="placeholder" value="" disabled>{{ placeholder }}</option>
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <span v-if="error" :id="errorId" class="select-group__error" role="alert">{{ error }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    options: Array<{ value: string; label: string }>
    placeholder?: string
    disabled?: boolean
    error?: string
    size?: 'sm' | 'md' | 'lg'
    id?: string
    hideLabel?: boolean
    ariaLabel?: string
  }>(),
  { size: 'md' }
)

defineEmits<{
  'update:modelValue': [value: string]
}>()

const selectId = computed(
  () => props.id ?? `select-${props.label.toLowerCase().replace(/\s+/g, '-')}`
)
const errorId = computed(() => `${selectId.value}-error`)
const isPlaceholder = computed(
  () => Boolean(props.placeholder) && (props.modelValue === undefined || props.modelValue === '')
)
</script>

<style scoped>
.select-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.select-group__label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.select {
  width: 100%;
  min-width: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  cursor: pointer;
  max-width: 100%;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.select--placeholder {
  color: var(--text-muted);
}

.select option:disabled {
  color: var(--text-muted);
}

.select--sm { min-height: var(--control-height-sm); font-size: var(--font-size-sm); }
.select--md { min-height: var(--control-height-md); }
.select--lg { min-height: var(--control-height-lg); }

.select:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.select:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: var(--focus-ring);
}

.select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.select:disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  opacity: 1;
  cursor: not-allowed;
}

@media (max-width: 1023px) {
  .select--sm,
  .select--md {
    min-height: var(--touch-target);
  }
}
.select-group--error .select {
  border-color: var(--border-error);
}

.select-group__error {
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}
</style>
