<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit ExpandableSection — disclosure section with lucide chevron -->
<template>
  <details :class="['expandable', { 'expandable--open': open }]" :open="open">
    <summary class="expandable__header" :data-tooltip="tooltip" @click="$emit('toggle')">
      <ChevronRight :size="14" class="expandable__icon" aria-hidden="true" />
      <span class="expandable__title">{{ title }}</span>
      <span v-if="badge" class="expandable__badge">{{ badge }}</span>
    </summary>
    <div class="expandable__content"><slot /></div>
  </details>
</template>

<script setup lang="ts">
import { ChevronRight } from '@lucide/vue'

defineProps<{ title: string; open?: boolean; badge?: string; tooltip?: string }>()
defineEmits<{ toggle: [] }>()
</script>

<style scoped>
.expandable {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
}
.expandable__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 40px;
  padding: var(--space-2) var(--space-4);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
  list-style: none;
}
.expandable__header::-webkit-details-marker { display: none; }
.expandable__header:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
  border-radius: var(--radius-md);
}
.expandable__icon {
  color: var(--text-muted);
  transition: transform var(--transition-fast);
}
.expandable--open .expandable__icon {
  transform: rotate(90deg);
}
.expandable__badge {
  margin-left: auto;
  padding: var(--space-1) var(--space-2);
  font-size: var(--font-size-xs);
  background: var(--surface-secondary);
  border-radius: var(--radius-full);
  color: var(--text-secondary);
}
.expandable__content {
  padding: var(--space-4);
  border-top: 1px solid var(--border-default);
}
</style>
