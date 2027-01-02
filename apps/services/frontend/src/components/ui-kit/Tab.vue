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
      :id="tab.id"
      :class="['tab', tab.class, modelValue === tab.value ? ['tab--active', tab.activeClass] : null]"
      :aria-selected="modelValue === tab.value"
      :aria-controls="tab.ariaControls"
      :data-testid="tab.testid"
      :data-tooltip="tab.tooltip"
      :disabled="tab.disabled"
      :tabindex="modelValue === tab.value ? 0 : -1"
      @click="select(tab)"
      @keydown="onKeydown($event, index)"
    >
      <component :is="tab.icon" v-if="tab.icon" :size="14" aria-hidden="true" class="tab__icon" />
      <span class="tab__label">{{ tab.label }}</span>
      <span v-if="tab.count !== undefined && tab.count !== null" class="tab__count">
        {{ tab.count }}
      </span>
    </button>
  </div>
</template>

<script setup lang="ts">
import { logUiEvent } from '@/utils/structured-logger'
import { type Component, type ComponentPublicInstance, ref } from 'vue'

type TabItem = {
  value: string
  label: string
  disabled?: boolean
  icon?: Component
  count?: string | number
  testid?: string
  id?: string
  ariaControls?: string
  class?: string
  activeClass?: string
  tooltip?: string
}

const props = defineProps<{
  modelValue?: string
  tabs: TabItem[]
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
  align-items: center;
  gap: 2px;
  flex-wrap: wrap;
}

.tab {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.tab__icon {
  flex-shrink: 0;
}

.tab__count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 20px;
  padding: 1px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
}

.tab--active .tab__count {
  background: color-mix(in srgb, var(--primary-foreground) 22%, transparent);
  color: var(--primary-foreground);
}

.tab:hover:not(:disabled):not(.tab--active) {
  color: var(--text-primary);
  background: var(--surface-hover);
}

.tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.tab--active {
  background: var(--primary);
  color: var(--primary-foreground);
  font-weight: var(--font-weight-medium);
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
