<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects catalog toolbar — search and sort controls -->
<template>
  <div class="pp-toolbar">
    <SearchInput
      :model-value="searchQuery"
      class="pp-search"
      :label="t('projects.search_label')"
      :placeholder="t('projects.search_placeholder')"
      clearable
      @update:model-value="$emit('update:searchQuery', $event)"
    />
    <div class="pp-sort-wrap">
      <button class="pp-sort-btn" type="button" @click="$emit('toggle-field')">
        <span class="pp-sort-label">{{ sortLabel }}</span>
        <ChevronDown :size="12" class="pp-sort-chevron" aria-hidden="true" />
      </button>
      <span class="pp-sort-divider" aria-hidden="true"></span>
      <button class="pp-sort-btn" type="button" @click="$emit('toggle-dir')">
        <span class="pp-sort-label">{{ sortDir === 'ASC' ? t('groups.sort_ascending') : t('groups.sort_descending') }}</span>
        <ChevronDown :size="12" class="pp-sort-chevron" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import SearchInput from '@/components/ui-kit/SearchInput.vue'
import { useI18n } from '@/composables/useI18n'
import { ChevronDown } from '@lucide/vue'
import { computed } from 'vue'

const { t } = useI18n()

const props = defineProps<{
  searchQuery: string
  sortField: string
  sortDir: string
}>()

const sortLabel = computed(() =>
  props.sortField === 'updated_at' ? t('projects.sort_updated') : t('projects.sort_name')
)

defineEmits<{
  'update:searchQuery': [value: string]
  'toggle-field': []
  'toggle-dir': []
}>()
</script>

<style scoped>
.pp-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.pp-search {
  flex: 1;
  min-width: 220px;
}
.pp-sort-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-1);
}
.pp-sort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}
.pp-sort-btn:hover {
  background: var(--surface-hover);
  border-color: var(--primary-border);
}
.pp-sort-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
.pp-sort-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
  white-space: nowrap;
}
.pp-sort-chevron {
  color: var(--text-muted);
}
.pp-sort-divider {
  width: 1px;
  height: 20px;
  background: var(--border);
}
</style>
