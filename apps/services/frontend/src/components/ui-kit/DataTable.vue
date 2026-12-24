<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Lattice DataTable — sortable columns, sticky header, keyboard rows, responsive scroll wrapper -->
<template>
  <div class="data-table">
    <div v-if="error" class="data-table__state">
      <ErrorState :title="effectiveErrorTitle" :message="error" :retry-label="effectiveRetryLabel" @retry="$emit('retry')" />
    </div>
    <div v-else-if="loading" class="data-table__state" aria-busy="true">
      <Skeleton :lines="4" :height="14" :width="70" />
    </div>
    <div v-else-if="rows.length === 0" class="data-table__state">
      <EmptyState :title="effectiveEmptyTitle" :description="emptyDescription" />
    </div>
    <div v-else class="data-table__scroll" tabindex="0" role="region" :aria-label="caption || tableName">
      <table class="data-table__table">
        <caption v-if="caption" class="data-table__caption">{{ caption }}</caption>
        <thead class="data-table__head">
          <tr>
            <TableColumn
              v-for="column in columns"
              :key="column.key"
              :label="column.label"
              :field="column.key"
              :sortable="column.sortable"
              :sort-direction="column.key === sortField ? sortDirection : 'none'"
              :style="{ textAlign: column.align ?? 'left' }"
              @sort="onSort"
            />
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(row, rowIndex) in rows"
            :key="rowKey ? String(row[rowKey]) : rowIndex"
            :class="['data-table__row', { 'data-table__row--clickable': clickable }]"
            :tabindex="clickable ? 0 : undefined"
            @click="onRowActivate(row, $event)"
            @keydown.enter="onRowActivate(row, $event)"
            @keydown.space.prevent="onRowActivate(row, $event)"
          >
            <td
              v-for="column in columns"
              :key="column.key"
              class="data-table__cell"
              :style="{ textAlign: column.align ?? 'left' }"
            >
              <slot :name="`cell-${column.key}`" :row="row" :value="row[column.key]">
                {{ row[column.key] }}
              </slot>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import TableColumn from '@/components/ui-kit/TableColumn.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, getCurrentInstance } from 'vue'

export interface DataTableColumn {
  key: string
  label: string
  sortable?: boolean
  align?: 'left' | 'center' | 'right'
}

const props = withDefaults(
  defineProps<{
    columns: DataTableColumn[]
    rows: Array<Record<string, unknown>>
    tableName?: string
    rowKey?: string
    caption?: string
    emptyTitle?: string
    emptyDescription?: string
    errorTitle?: string
    retryLabel?: string
    loading?: boolean
    error?: string
    sortField?: string
    sortDirection?: 'ascending' | 'descending' | 'none'
  }>(),
  {
    sortDirection: 'none'
  }
)

const { t } = useI18n()
const effectiveEmptyTitle = computed(() => props.emptyTitle ?? t('common.empty_title'))
const effectiveErrorTitle = computed(() => props.errorTitle ?? t('common.load_error'))
const effectiveRetryLabel = computed(() => props.retryLabel ?? t('common.retry'))

const emit = defineEmits<{
  sort: [field: string, direction: 'ascending' | 'descending']
  rowActivate: [row: Record<string, unknown>]
  retry: []
}>()

const instance = getCurrentInstance()
const clickable = computed(() => Boolean(instance?.vnode.props?.onRowActivate))

function nextDirection(field: string): 'ascending' | 'descending' {
  if (props.sortField !== field) return 'ascending'
  return props.sortDirection === 'ascending' ? 'descending' : 'ascending'
}

function onSort(field: string): void {
  const direction = nextDirection(field)
  logUiEvent('ui.table.sort', { table: props.tableName ?? 'table', direction }, 'debug')
  emit('sort', field, direction)
}

function onRowActivate(row: Record<string, unknown>, event?: Event): void {
  const target = event?.target as HTMLElement | null
  if (target?.closest('button, a, input, select, textarea, label')) return
  emit('rowActivate', row)
}
</script>

<style scoped>
.data-table {
  width: 100%;
  min-width: 0;
}
.data-table__state {
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
}
.data-table__scroll {
  width: 100%;
  overflow-x: auto;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
}
.data-table__scroll:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.data-table__table {
  width: 100%;
  min-width: 560px;
  border-collapse: collapse;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}
.data-table__caption {
  padding: var(--space-2) var(--space-3);
  text-align: left;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}
.data-table__head {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--card);
}
.data-table__row {
  border-bottom: 1px solid var(--border-default);
  transition: background-color var(--transition-fast);
}
.data-table__row:last-child {
  border-bottom: 0;
}
.data-table__row:hover {
  background: var(--surface-hover);
}
.data-table__row:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}
.data-table__row--clickable {
  cursor: pointer;
}
.data-table__cell {
  padding: var(--space-2) var(--space-3);
  color: var(--text-primary);
  vertical-align: middle;
}
</style>
