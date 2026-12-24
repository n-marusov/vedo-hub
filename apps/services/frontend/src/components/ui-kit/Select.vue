<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Select component — accessible Lattice select with error wiring -->
<template>
  <div :class="['select-group', { 'select-group--error': error }]">
    <label :for="selectId" class="select-group__label">{{ label }}</label>
    <select
      :id="selectId"
      :value="modelValue"
      :disabled="disabled"
      :aria-invalid="!!error"
      :aria-describedby="error ? errorId : undefined"
      :class="['select', `select--${size}`]"
      @change="$emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <span v-if="error" :id="errorId" class="select-group__error" role="alert">{{ error }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    options: Array<{ value: string; label: string }>
    disabled?: boolean
    error?: string
    size?: 'sm' | 'md' | 'lg'
    id?: string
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
</script>

<style scoped>
.select-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.select-group__label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.select {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: 10px;
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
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
  opacity: 0.55;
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
