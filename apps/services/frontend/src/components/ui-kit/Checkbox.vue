<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Checkbox component — accessible Lattice form control with 44px hit area -->
<template>
  <label :class="['checkbox', { 'checkbox--disabled': disabled }]" :for="checkboxId">
    <input
      :id="checkboxId"
      type="checkbox"
      :class="inputClass"
      :data-testid="testid"
      :data-tooltip="tooltip"
      :checked="modelValue"
      :disabled="disabled"
      :aria-checked="modelValue"
      @change="$emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
    <span class="checkbox__box" aria-hidden="true"></span>
    <span class="checkbox__label">{{ label }}</span>
  </label>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  modelValue?: boolean
  label: string
  disabled?: boolean
  id?: string
  testid?: string
  inputClass?: string
  tooltip?: string
}>()

defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const checkboxId = computed(
  () =>
    props.id ??
    `checkbox-${String(props.label ?? '')
      .toLowerCase()
      .replace(/\s+/g, '-')}`
)
</script>

<style scoped>
.checkbox {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--touch-target);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-primary);
}

.checkbox--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.checkbox input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.checkbox__box {
  width: 18px;
  height: 18px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--surface-sunken);
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.checkbox:hover .checkbox__box {
  border-color: var(--primary-border);
}

.checkbox input:checked + .checkbox__box {
  background-color: var(--primary);
  border-color: var(--primary);
}

.checkbox input:checked + .checkbox__box::after {
  content: "";
  width: 5px;
  height: 9px;
  border-right: 2px solid var(--primary-foreground);
  border-bottom: 2px solid var(--primary-foreground);
  transform: rotate(45deg) translate(-1px, -1px);
}

.checkbox input:focus-visible + .checkbox__box {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
