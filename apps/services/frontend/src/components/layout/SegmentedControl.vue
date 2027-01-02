<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Segmented control with radio semantics and arrow-key navigation -->
<template>
  <div class="segmented" role="radiogroup" :aria-label="label">
    <button
      v-for="(option, index) in options"
      :key="option.value"
      :ref="(el) => setRef(el, index)"
      type="button"
      role="radio"
      :aria-checked="modelValue === option.value"
      :disabled="option.disabled"
      :data-tooltip="option.tooltip"
      :tabindex="modelValue === option.value ? 0 : -1"
      :class="['segmented__item', { 'segmented__item--active': modelValue === option.value }]"
      @click="select(option)"
      @keydown="onKeydown($event, index)"
    >
      {{ option.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { type ComponentPublicInstance, ref } from 'vue'

const props = defineProps<{
  modelValue?: string
  options: Array<{ value: string; label: string; disabled?: boolean; tooltip?: string }>
  label?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const refs = ref<Array<HTMLElement | null>>([])
function setRef(el: Element | ComponentPublicInstance | null, index: number): void {
  refs.value[index] = el instanceof HTMLElement ? el : null
}
function select(option: { value: string; disabled?: boolean }): void {
  if (option.disabled) return
  emit('update:modelValue', option.value)
}
function onKeydown(event: KeyboardEvent, index: number): void {
  const enabled = props.options
    .map((option, i) => ({ option, i }))
    .filter(({ option }) => !option.disabled)
  const current = enabled.findIndex(({ i }) => i === index)
  if (current < 0) return
  let next = -1
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % enabled.length
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp')
    next = (current - 1 + enabled.length) % enabled.length
  if (next < 0) return
  event.preventDefault()
  const target = enabled[next]
  select(target.option)
  refs.value[target.i]?.focus()
}
</script>

<style scoped>
.segmented {
  display: inline-flex;
  padding: 3px;
  gap: 2px;
  background: var(--surface-tertiary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
}
.segmented__item {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}
.segmented__item:hover:not(:disabled) {
  color: var(--text-primary);
}
.segmented__item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
}
.segmented__item--active {
  background: var(--card);
  box-shadow: var(--shadow-sm);
  color: var(--text-primary);
}
.segmented__item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
@media (max-width: 1023px) {
  .segmented__item {
    min-height: var(--touch-target);
  }
}
</style>
