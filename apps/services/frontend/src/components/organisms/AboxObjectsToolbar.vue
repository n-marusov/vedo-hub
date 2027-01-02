<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism AboxObjectsToolbar — ArchiGraph.MIR-style individuals list controls -->
<template>
  <div
    class="abox-objects-toolbar"
    data-testid="abox-objects-toolbar"
    role="toolbar"
    :aria-label="t('ontology_workspace.objects_toolbar_label')"
  >
    <GhostButton
      size="sm"
      data-testid="workspace-create-individual"
      :disabled="readonly"
      :data-tooltip="readonly ? t('editor_tooltips.readonly_action') : t('editor_tooltips.create_individual')"
      @click="$emit('create')"
    >
      <Plus :size="14" aria-hidden="true" />
      {{ t('ontology_workspace.create_individual') }}
    </GhostButton>

    <div class="abox-objects-toolbar__anchor">
      <GhostButton
        size="sm"
        data-testid="abox-columns-toggle"
        aria-haspopup="dialog"
        :aria-expanded="columnsOpen ? 'true' : 'false'"
        :data-tooltip="t('editor_tooltips.columns_toggle')"
        @click="columnsOpen = !columnsOpen"
      >
        <Columns3 :size="14" aria-hidden="true" />
        {{ t('ontology_workspace.abox_columns') }}
      </GhostButton>
      <div
        v-if="columnsOpen"
        class="abox-objects-toolbar__popover"
        role="dialog"
        :aria-label="t('ontology_workspace.abox_columns_label')"
        data-testid="abox-columns-popover"
      >
        <Checkbox
          :model-value="visibleColumns.includes('name')"
          :label="t('ontology_workspace.col_name')"
          testid="abox-column-name"
          :tooltip="t('editor_tooltips.column_name')"
          @update:model-value="toggleColumn('name', $event)"
        />
        <Checkbox
          :model-value="visibleColumns.includes('type')"
          :label="t('ontology_workspace.col_type')"
          testid="abox-column-type"
          :tooltip="t('editor_tooltips.column_type')"
          @update:model-value="toggleColumn('type', $event)"
        />
        <Checkbox
          :model-value="visibleColumns.includes('id')"
          :label="t('ontology_workspace.abox_column_id')"
          testid="abox-column-id"
          :tooltip="t('editor_tooltips.column_id')"
          @update:model-value="toggleColumn('id', $event)"
        />
      </div>
    </div>

    <DropdownMenu
      :items="sortItems"
      :label="t('ontology_workspace.abox_sort_label')"
      align="start"
      @select="onSortSelect"
    >
      <template #trigger="{ attrs }">
        <GhostButton
          size="sm"
          data-testid="abox-sort-toggle"
          :aria-pressed="currentSort.field ? 'true' : 'false'"
          :data-tooltip="t('editor_tooltips.sort_toggle')"
          v-bind="attrs"
        >
          <ArrowUpDown :size="14" aria-hidden="true" />
          {{ t('ontology_workspace.abox_sort') }}
        </GhostButton>
      </template>
    </DropdownMenu>

    <div class="abox-objects-toolbar__anchor">
      <GhostButton
        size="sm"
        data-testid="abox-filter-toggle"
        aria-haspopup="dialog"
        :aria-expanded="filterOpen ? 'true' : 'false'"
        :aria-pressed="hasActiveFilter ? 'true' : 'false'"
        :data-tooltip="t('editor_tooltips.filter_toggle')"
        @click="filterOpen = !filterOpen"
      >
        <Filter :size="14" aria-hidden="true" />
        {{ t('ontology_workspace.abox_filter') }}
      </GhostButton>
      <div
        v-if="filterOpen"
        class="abox-objects-toolbar__popover abox-objects-toolbar__popover--filter"
        role="dialog"
        :aria-label="t('ontology_workspace.abox_filter_label')"
        data-testid="abox-filter-popover"
      >
        <SearchInput
          :model-value="searchValue"
          testid="abox-search-input"
          :placeholder="t('ontology_workspace.abox_filter_name_placeholder')"
          :label="t('ontology_workspace.abox_filter_label')"
          clearable
          :tooltip="t('editor_tooltips.filter_search')"
          :clear-tooltip="t('editor_tooltips.filter_search_clear')"
          :clear-label="t('ontology_workspace.abox_filter_clear')"
          @update:model-value="onSearchInput"
        />
        <Select
          class="abox-objects-toolbar__class-select"
          :model-value="selectedClassId ?? ''"
          data-testid="abox-class-select"
          :label="t('ontology_workspace.abox_class_label')"
          :data-tooltip="t('editor_tooltips.filter_class')"
          :options="classOptions"
          @update:model-value="onClassChange"
        />
        <div class="abox-objects-toolbar__popover-actions">
          <GhostButton size="sm" data-testid="abox-filter-clear" :data-tooltip="t('editor_tooltips.filter_clear')" @click="clearFilter">
            {{ t('ontology_workspace.abox_filter_clear') }}
          </GhostButton>
        </div>
      </div>
    </div>

    <Select
      class="abox-objects-toolbar__page-size"
      :model-value="String(currentPageSize)"
      data-testid="abox-page-size"
      hide-label
      :label="t('ontology_workspace.abox_page_size')"
      :data-tooltip="t('editor_tooltips.page_size')"
      :options="pageSizeOptions"
      @update:model-value="onPageSizeChange"
    />

    <div class="abox-objects-toolbar__pagination">
      <IconButton
        size="sm"
        data-testid="abox-page-prev"
        :label="t('ontology_workspace.abox_page_prev')"
        :title="t('ontology_workspace.abox_page_prev')"
        :data-tooltip="t('editor_tooltips.page_prev')"
        :disabled="page <= 0"
        @click="$emit('update:page', Math.max(0, page - 1))"
      >
        <ChevronLeft :size="16" aria-hidden="true" />
      </IconButton>
      <span class="abox-objects-toolbar__page-info" data-testid="abox-page-info">
        {{ t('ontology_workspace.abox_page_info', { page: String(page + 1), pages: String(totalPages) }) }}
      </span>
      <IconButton
        size="sm"
        data-testid="abox-page-next"
        :label="t('ontology_workspace.abox_page_next')"
        :title="t('ontology_workspace.abox_page_next')"
        :data-tooltip="t('editor_tooltips.page_next')"
        :disabled="page >= totalPages - 1"
        @click="$emit('update:page', Math.min(totalPages - 1, page + 1))"
      >
        <ChevronRight :size="16" aria-hidden="true" />
      </IconButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import DropdownMenu, {
  type DropdownMenuEntry,
  type DropdownMenuItem
} from '@/components/ui-kit/DropdownMenu.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import SearchInput from '@/components/ui-kit/SearchInput.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import type { AboxColumnId, AboxSortState } from '@/types/abox'
import { logUiEvent } from '@/utils/structured-logger'
import { ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Filter, Plus } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

const VALID_COLUMNS: AboxColumnId[] = ['name', 'type', 'id']
const PAGE_SIZES = [10, 25, 50, 100]

const props = withDefaults(
  defineProps<{
    ontologyId: string
    classes?: Array<{ id: string; label: string }>
    selectedClassId?: string | null
    search?: string
    page?: number
    pageSize?: number
    total?: number
    sort?: AboxSortState
    columns?: AboxColumnId[]
    readonly?: boolean
  }>(),
  {
    classes: () => [],
    selectedClassId: null,
    search: '',
    page: 0,
    pageSize: 10,
    total: 0,
    sort: () => ({ field: null, direction: 'asc' }),
    columns: undefined,
    readonly: false
  }
)

const emit = defineEmits<{
  create: []
  'update:selectedClassId': [value: string | null]
  'update:search': [value: string]
  'update:columns': [value: AboxColumnId[]]
  'update:sort': [value: AboxSortState]
  'update:pageSize': [value: number]
  'update:page': [value: number]
  'clear-filter': []
}>()

const { t } = useI18n()

function columnsStorageKey(ontologyId: string): string {
  return `vedo.abox.columns.${ontologyId}`
}

function sanitizeColumns(value: unknown): AboxColumnId[] {
  if (!Array.isArray(value)) return ['name', 'type']
  const filtered = value.filter(
    (item): item is AboxColumnId =>
      typeof item === 'string' && (VALID_COLUMNS as string[]).includes(item)
  )
  return filtered.length > 0 ? filtered : ['name', 'type']
}

function loadColumns(ontologyId: string): AboxColumnId[] {
  try {
    const raw = localStorage.getItem(columnsStorageKey(ontologyId))
    return raw ? sanitizeColumns(JSON.parse(raw)) : ['name', 'type']
  } catch {
    return ['name', 'type']
  }
}

const columnsOpen = ref(false)
const filterOpen = ref(false)
const visibleColumns = ref<AboxColumnId[]>(
  props.columns ? sanitizeColumns(props.columns) : loadColumns(props.ontologyId)
)
const searchValue = ref(props.search ?? '')
const currentSort = ref<AboxSortState>({ ...props.sort })
const currentPageSize = ref(PAGE_SIZES.includes(props.pageSize) ? props.pageSize : 10)

watch(
  () => props.ontologyId,
  (ontologyId) => {
    visibleColumns.value = props.columns ? sanitizeColumns(props.columns) : loadColumns(ontologyId)
  }
)
watch(
  () => props.columns,
  (columns) => {
    if (!columns) return
    const next = sanitizeColumns(columns)
    const same =
      next.length === visibleColumns.value.length &&
      next.every((item, index) => item === visibleColumns.value[index])
    if (!same) visibleColumns.value = next
  }
)
watch(visibleColumns, (columns) => {
  try {
    localStorage.setItem(columnsStorageKey(props.ontologyId), JSON.stringify(columns))
  } catch {
    // ignore storage failures
  }
  emit('update:columns', [...columns])
})
watch(
  () => props.search,
  (value) => {
    searchValue.value = value ?? ''
  }
)
watch(
  () => props.sort,
  (value) => {
    currentSort.value = { ...value }
  }
)
watch(
  () => props.pageSize,
  (value) => {
    if (PAGE_SIZES.includes(value)) currentPageSize.value = value
  }
)

const classOptions = computed(() => [
  { value: '', label: t('ontology_workspace.abox_all_classes') },
  ...props.classes.map((cls) => ({ value: cls.id, label: cls.label || cls.id }))
])

const pageSizeOptions = PAGE_SIZES.map((size) => ({ value: String(size), label: String(size) }))

const hasActiveFilter = computed(
  () => Boolean(searchValue.value.trim()) || Boolean(props.selectedClassId)
)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(Math.max(0, props.total) / currentPageSize.value))
)

const sortItems = computed<DropdownMenuEntry[]>(() => [
  {
    id: 'name-asc',
    label: `${t('ontology_workspace.abox_sort_name')} — ${t('ontology_workspace.abox_sort_asc')}`,
    testId: 'abox-sort-name-asc',
    tooltip: t('editor_tooltips.sort_name_asc'),
    selected: currentSort.value.field === 'name' && currentSort.value.direction === 'asc'
  },
  {
    id: 'name-desc',
    label: `${t('ontology_workspace.abox_sort_name')} — ${t('ontology_workspace.abox_sort_desc')}`,
    testId: 'abox-sort-name-desc',
    tooltip: t('editor_tooltips.sort_name_desc'),
    selected: currentSort.value.field === 'name' && currentSort.value.direction === 'desc'
  },
  {
    id: 'type-asc',
    label: `${t('ontology_workspace.abox_sort_type')} — ${t('ontology_workspace.abox_sort_asc')}`,
    testId: 'abox-sort-type-asc',
    tooltip: t('editor_tooltips.sort_type_asc'),
    selected: currentSort.value.field === 'type' && currentSort.value.direction === 'asc'
  },
  {
    id: 'type-desc',
    label: `${t('ontology_workspace.abox_sort_type')} — ${t('ontology_workspace.abox_sort_desc')}`,
    testId: 'abox-sort-type-desc',
    tooltip: t('editor_tooltips.sort_type_desc'),
    selected: currentSort.value.field === 'type' && currentSort.value.direction === 'desc'
  },
  {
    id: 'id-asc',
    label: `${t('ontology_workspace.abox_sort_id')} — ${t('ontology_workspace.abox_sort_asc')}`,
    testId: 'abox-sort-id-asc',
    tooltip: t('editor_tooltips.sort_id_asc'),
    selected: currentSort.value.field === 'id' && currentSort.value.direction === 'asc'
  },
  {
    id: 'id-desc',
    label: `${t('ontology_workspace.abox_sort_id')} — ${t('ontology_workspace.abox_sort_desc')}`,
    testId: 'abox-sort-id-desc',
    tooltip: t('editor_tooltips.sort_id_desc'),
    selected: currentSort.value.field === 'id' && currentSort.value.direction === 'desc'
  },
  { id: 'divider', divider: true },
  {
    id: 'reset',
    label: t('ontology_workspace.abox_sort_reset'),
    testId: 'abox-sort-reset',
    tooltip: t('editor_tooltips.sort_reset')
  }
])

function toggleColumn(column: AboxColumnId, enabled: boolean): void {
  const next = new Set(visibleColumns.value)
  if (enabled) next.add(column)
  else next.delete(column)
  visibleColumns.value = VALID_COLUMNS.filter((item) => next.has(item))
  logUiEvent(
    'workspace.abox.toolbar.action',
    { action: 'columns', value: visibleColumns.value },
    'debug'
  )
}

function onSortSelect(item: DropdownMenuItem): void {
  let next: AboxSortState = { field: null, direction: 'asc' }
  if (item.id !== 'reset') {
    const [field, direction] = item.id.split('-')
    if (field === 'name' || field === 'type' || field === 'id') {
      next = { field, direction: direction === 'desc' ? 'desc' : 'asc' }
    }
  }
  currentSort.value = next
  emit('update:sort', { ...next })
  emit('update:page', 0)
  logUiEvent('workspace.abox.toolbar.action', { action: 'sort', value: next }, 'debug')
}

function onSearchInput(value: string): void {
  searchValue.value = value
  emit('update:search', value)
  emit('update:page', 0)
  logUiEvent('workspace.abox.toolbar.action', { action: 'filter', value: 'search' }, 'debug')
}

function onClassChange(value: string): void {
  const next = value || null
  emit('update:selectedClassId', next)
  emit('update:page', 0)
  logUiEvent('workspace.abox.class_filter', { classId: next }, 'debug')
}

function onPageSizeChange(value: string): void {
  const size = Number(value)
  if (!PAGE_SIZES.includes(size)) return
  currentPageSize.value = size
  emit('update:pageSize', size)
  emit('update:page', 0)
  logUiEvent('workspace.abox.toolbar.action', { action: 'page_size', value: size }, 'debug')
}

function clearFilter(): void {
  searchValue.value = ''
  emit('update:search', '')
  emit('update:selectedClassId', null)
  emit('update:page', 0)
  emit('clear-filter')
  logUiEvent('workspace.abox.toolbar.action', { action: 'filter', value: 'clear' }, 'debug')
}
</script>

<style scoped>
.abox-objects-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border-bottom: 1px solid var(--border-default);
  background: var(--surface-secondary);
  min-width: 0;
}

.abox-objects-toolbar__anchor {
  position: relative;
  display: inline-flex;
}

.abox-objects-toolbar__popover {
  position: absolute;
  top: calc(100% + var(--space-1));
  left: 0;
  z-index: var(--z-dropdown, 30);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 200px;
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-overlay);
  box-shadow: var(--shadow-md);
}

.abox-objects-toolbar__popover--filter {
  min-width: min(280px, calc(100vw - 32px));
}

.abox-objects-toolbar__popover-actions {
  display: flex;
  justify-content: flex-end;
}

.abox-objects-toolbar__class-select {
  min-width: 180px;
}

.abox-objects-toolbar__page-size {
  width: 84px;
  min-width: 84px;
}

.abox-objects-toolbar__pagination {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: auto;
}

.abox-objects-toolbar__page-info {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .abox-objects-toolbar {
    gap: var(--space-1);
  }

  .abox-objects-toolbar__pagination {
    margin-left: 0;
  }
}
</style>
