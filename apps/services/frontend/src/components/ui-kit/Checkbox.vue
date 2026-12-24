<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Checkbox component — accessible Lattice form control with 44px hit area -->
<template>
  <label :class="['checkbox', { 'checkbox--disabled': disabled }]" :for="checkboxId">
    <input
      :id="checkboxId"
      type="checkbox"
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
import { computed } from "vue";

const props = defineProps<{
	modelValue?: boolean;
	label: string;
	disabled?: boolean;
}>();

defineEmits<{
	"update:modelValue": [value: boolean];
}>();

const checkboxId = computed(
	() => `checkbox-${props.label.toLowerCase().replace(/\s+/g, "-")}`,
);
</script>

<style scoped>
.checkbox {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--touch-target);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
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
  border: 2px solid var(--border-default);
  border-radius: var(--radius-sm);
  display: flex;
  align-items: center;
  justify-content: center;
  background-color: var(--card);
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
  content: "✓";
  color: var(--primary-foreground);
  font-size: 12px;
  line-height: 1;
}

.checkbox input:focus-visible + .checkbox__box {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
