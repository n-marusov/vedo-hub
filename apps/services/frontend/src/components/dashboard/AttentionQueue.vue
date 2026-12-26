<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Attention queue widget with severity icon/text (not color alone) -->
<template>
  <article class="card attention-card">
    <header class="attention-header">
      <h2>{{ title }}</h2>
      <button class="filter-btn" type="button" @click="$emit('toggle-filter')">
        <span>{{ filterLabel }}</span>
      </button>
    </header>
    <div v-if="items.length === 0" class="attention-empty">{{ emptyLabel }}</div>
    <ul v-else class="attention-list">
      <li v-for="item in items" :key="item.id" class="attention-item">
        <StatusBadge :label="item.label || item.severity" :tone="toneFor(item.severity)" />
        <span class="attention-text">{{ item.text }}</span>
        <span v-if="item.time" class="attention-time">{{ item.time }}</span>
      </li>
    </ul>
  </article>
</template>

<script setup lang="ts">
import StatusBadge from '@/components/ui-kit/StatusBadge.vue'

export interface DashboardAttentionItem {
  id: string
  text: string
  severity: string
  label?: string
  time: string
}

defineProps<{
  title: string
  filterLabel: string
  emptyLabel: string
  items: DashboardAttentionItem[]
}>()

defineEmits<{ 'toggle-filter': [] }>()

function toneFor(severity: string): 'neutral' | 'info' | 'success' | 'warning' | 'error' {
  switch (severity) {
    case 'warning':
      return 'warning'
    case 'error':
      return 'error'
    case 'info':
      return 'info'
    default:
      return 'neutral'
  }
}
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  padding: var(--space-4);
  box-shadow: var(--shadow-sm);
}
.attention-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.attention-header h2 {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
}
.filter-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}
.filter-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}
.filter-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.attention-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.attention-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 40px;
  padding: var(--space-2);
  border-radius: 10px;
  transition: background-color var(--transition-fast);
}
.attention-item:hover {
  background: var(--surface-hover);
}
.attention-text {
  flex: 1;
  font-size: var(--font-size-sm);
  color: var(--text-primary);
}
.attention-time {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
.attention-empty {
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}
@media (max-width: 1023px) {
  .filter-btn {
    min-height: var(--touch-target);
  }
}
</style>
