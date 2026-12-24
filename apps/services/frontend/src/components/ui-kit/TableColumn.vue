<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit TableColumn — sortable Lattice column header with aria-sort -->
<template>
  <th
    :class="['table-col', { 'table-col--sortable': sortable }]"
    :aria-sort="sortable ? sortDirection : undefined"
    scope="col"
  >
    <button v-if="sortable && field" type="button" class="table-col__sort" @click="$emit('sort', field)">
      {{ label }}
      <span class="table-col__indicator" aria-hidden="true">
        {{ sortDirection === 'ascending' ? '↑' : sortDirection === 'descending' ? '↓' : '↕' }}
      </span>
    </button>
    <span v-else>{{ label }}</span>
  </th>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    field?: string
    sortable?: boolean
    sortDirection?: 'ascending' | 'descending' | 'none'
  }>(),
  { sortDirection: 'none' }
)

defineEmits<{
  sort: [field: string]
}>()
</script>

<style scoped>
.table-col {
  padding: var(--space-2) var(--space-3);
  text-align: left;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  color: var(--text-secondary);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid var(--border-default);
  background-color: var(--card);
  white-space: nowrap;
}

.table-col__sort {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  background: none;
  border: none;
  cursor: pointer;
  color: inherit;
  font: inherit;
  text-transform: inherit;
  letter-spacing: inherit;
}

.table-col__sort:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.table-col__indicator {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}
</style>
