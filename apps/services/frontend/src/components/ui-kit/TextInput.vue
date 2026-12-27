<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit TextInput component — accessible Lattice form input with label, hint and error -->
<template>
  <div :class="['input-group', { 'input-group--error': error, 'input-group--disabled': disabled }]">
    <label :for="inputId" class="input-group__label">{{ label }}</label>
    <input
      :id="inputId"
      :type="type"
      :value="modelValue"
      :placeholder="placeholder"
      :disabled="disabled"
      :readonly="readonly"
      :required="required"
      :autocomplete="autocomplete"
      :aria-invalid="!!error"
      :aria-describedby="describedBy"
      :class="['input', `input--${size}`]"
      @input="$emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <span v-if="hint && !error" :id="hintId" class="input-group__hint">{{ hint }}</span>
    <span v-if="error" :id="errorId" class="input-group__error" role="alert">
      {{ error }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue?: string
    label: string
    type?: string
    placeholder?: string
    disabled?: boolean
    readonly?: boolean
    required?: boolean
    autocomplete?: string
    error?: string
    hint?: string
    size?: 'sm' | 'md' | 'lg'
    id?: string
  }>(),
  { size: 'md' }
)

defineEmits<{
  'update:modelValue': [value: string]
}>()

const inputId = computed(
  () => props.id ?? `input-${props.label.toLowerCase().replace(/\s+/g, '-')}`
)
const errorId = computed(() => `${inputId.value}-error`)
const hintId = computed(() => `${inputId.value}-hint`)
const describedBy = computed(() => {
  if (props.error) return errorId.value
  if (props.hint) return hintId.value
  return undefined
})
</script>

<style scoped>
.input-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.input-group__label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.input {
  width: 100%;
  min-width: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.input--sm { min-height: var(--control-height-sm); font-size: var(--font-size-sm); }
.input--md { min-height: var(--control-height-md); }
.input--lg { min-height: var(--control-height-lg); }

.input::placeholder {
  color: var(--text-muted);
}

.input:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: var(--focus-ring);
}

.input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.input:disabled,
.input-group--disabled .input {
  opacity: 0.55;
  cursor: not-allowed;
}

@media (max-width: 1023px) {
  .input--sm,
  .input--md {
    min-height: var(--touch-target);
  }
}
.input-group--error .input {
  border-color: var(--border-error);
}

.input-group__hint {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.input-group__error {
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}
</style>
