<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Tabs — Lattice tablist with arrow-key navigation and change logging -->
<template>
  <div class="tabs" role="tablist" :aria-label="label">
    <button
      v-for="(tab, index) in tabs"
      :key="tab.value"
      :ref="(el) => setTabRef(el, index)"
      type="button"
      role="tab"
      :class="['tab', { 'tab--active': modelValue === tab.value }]"
      :aria-selected="modelValue === tab.value"
      :disabled="tab.disabled"
      :tabindex="modelValue === tab.value ? 0 : -1"
      @click="select(tab)"
      @keydown="onKeydown($event, index)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { logUiEvent } from '@/utils/structured-logger'
import { type ComponentPublicInstance, ref } from 'vue'

const props = defineProps<{
  modelValue?: string
  tabs: Array<{ value: string; label: string; disabled?: boolean }>
  label?: string
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const tabRefs = ref<Array<HTMLElement | null>>([])

function setTabRef(el: Element | ComponentPublicInstance | null, index: number): void {
  tabRefs.value[index] = el instanceof HTMLElement ? el : null
}

function select(tab: { value: string; disabled?: boolean }): void {
  if (tab.disabled) return
  logUiEvent('ui.tabs.change', { tabs: props.tabs.length }, 'debug')
  emit('update:modelValue', tab.value)
}

function onKeydown(event: KeyboardEvent, index: number): void {
  const enabled = props.tabs.map((tab, i) => ({ tab, i })).filter(({ tab }) => !tab.disabled)
  const current = enabled.findIndex(({ i }) => i === index)
  if (current < 0) return
  let next = -1
  if (event.key === 'ArrowRight') next = (current + 1) % enabled.length
  else if (event.key === 'ArrowLeft') next = (current - 1 + enabled.length) % enabled.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = enabled.length - 1
  if (next < 0) return
  event.preventDefault()
  const target = enabled[next]
  select(target.tab)
  tabRefs.value[target.i]?.focus()
}
</script>

<style scoped>
.tabs {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
  border-bottom: 1px solid var(--border-default);
}

.tab {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--muted-foreground);
  background: transparent;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: var(--radius-sm) var(--radius-sm) 0 0;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.tab:hover:not(:disabled) {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.tab--active {
  color: var(--primary-text);
  border-bottom-color: var(--primary);
  font-weight: var(--font-weight-semibold);
}

.tab:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
@media (max-width: 1023px) {
  .tab {
    min-height: var(--touch-target);
  }
}
</style>
