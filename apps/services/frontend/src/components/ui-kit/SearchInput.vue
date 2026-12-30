<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit SearchInput component — Lattice search field with lucide icon and clear/loading states -->
<template>
  <div :class="['search-input', { 'search-input--disabled': disabled }]">
    <Search :size="16" class="search-input__icon" aria-hidden="true" />
    <input
      :id="inputId"
      :value="modelValue"
      :placeholder="placeholder"
      :aria-label="label"
      :disabled="disabled"
      :aria-busy="loading"
      :data-testid="testid"
      :data-tooltip="tooltip"
      type="search"
      class="search-input__field"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <button
      v-if="clearable && modelValue"
      type="button"
      class="search-input__clear"
      :aria-label="clearLabel"
      :data-tooltip="clearTooltip || clearLabel"
      @click="$emit('update:modelValue', '')"
    >
      <X :size="13" aria-hidden="true" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { Search, X } from '@lucide/vue'
import { useId } from 'vue'

withDefaults(
  defineProps<{
    modelValue?: string
    placeholder?: string
    label?: string
    disabled?: boolean
    loading?: boolean
    clearable?: boolean
    clearLabel?: string
    clearTooltip?: string
    tooltip?: string
    id?: string
    testid?: string
  }>(),
  { clearable: false, clearLabel: 'Clear search' }
)

defineEmits<{
  'update:modelValue': [value: string]
}>()

const inputId = `search-input-${useId()}`
</script>

<style scoped>
@media (max-width: 1023px) {
  .search-input {
    min-height: var(--touch-target);
  }
  .search-input__clear {
    width: var(--touch-target);
    height: var(--touch-target);
  }
}
.search-input {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.search-input:hover:not(.search-input--disabled) {
  border-color: var(--border-strong);
}

.search-input:focus-within {
  border-color: var(--border-focus);
  box-shadow: var(--focus-ring);
}

.search-input--disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.search-input__field {
  border: none;
  outline: none;
  background: transparent;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-primary);
  width: 100%;
  min-width: 0;
}

.search-input__field::placeholder {
  color: var(--text-muted);
}

.search-input__field::-webkit-search-cancel-button {
  display: none;
}

.search-input__icon {
  flex-shrink: 0;
  color: var(--text-muted);
}

.search-input__clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
}

.search-input__clear:hover {
  background-color: var(--surface-hover);
  color: var(--text-primary);
}

.search-input__clear:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
}
</style>
