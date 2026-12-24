<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Recent ontologies list with semantic buttons and keyboard access -->
<template>
  <article class="card quick-card">
    <header class="section-header">
      <h2>{{ title }}</h2>
    </header>
    <div v-if="ontologies.length === 0" class="onto-empty">{{ emptyLabel }}</div>
    <div v-else class="onto-list">
      <button
        v-for="onto in ontologies"
        :key="onto.id"
        type="button"
        class="onto-item"
        @click="$emit('open', onto.id)"
      >
        <FileText :size="14" class="onto-icon" aria-hidden="true" />
        <span class="onto-body">
          <span class="onto-name">{{ onto.name }}</span>
          <span class="onto-meta">{{ onto.description }}<template v-if="onto.description && onto.visibility"> &middot; </template>{{ onto.visibility }}</span>
        </span>
        <ChevronRight :size="12" class="onto-chevron" aria-hidden="true" />
      </button>
    </div>
  </article>
</template>

<script setup lang="ts">
import { ChevronRight, FileText } from '@lucide/vue'

export interface DashboardRecentOntology {
  id: string
  name: string
  description: string
  visibility: string
}

defineProps<{
  title: string
  emptyLabel: string
  ontologies: DashboardRecentOntology[]
}>()

defineEmits<{ open: [id: string] }>()
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  padding: var(--space-4);
  box-shadow: var(--shadow-sm);
}
.section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.section-header h2 {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
}
.onto-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.onto-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  min-height: 52px;
  padding: var(--space-2);
  border-radius: 12px;
  text-align: left;
  color: var(--text-primary);
  border: 1px solid transparent;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}
.onto-item:hover {
  border-color: var(--border-subtle);
}
.onto-item:hover {
  background: var(--surface-hover);
}
.onto-item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}
.onto-icon {
  width: 32px;
  height: 32px;
  padding: 7px;
  border-radius: 10px;
  background: var(--primary-muted);
  color: var(--primary-text);
  flex-shrink: 0;
}
.onto-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}
.onto-name {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.onto-meta {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.onto-chevron {
  color: var(--text-muted);
  flex-shrink: 0;
}
.onto-empty {
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}
</style>
