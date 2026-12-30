<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects catalog toolbar — search and sort controls -->
<template>
  <div class="ui-toolbar pp-toolbar">
    <SearchInput
      :model-value="searchQuery"
      class="pp-search"
      :label="t('projects.search_label')"
      :placeholder="t('projects.search_placeholder')"
      :tooltip="t('ui_tooltips.projects_search')"
      :clear-tooltip="t('ui_tooltips.clear_filter')"
      clearable
      @update:model-value="$emit('update:searchQuery', $event)"
    />
    <div class="pp-sort-wrap">
      <GhostButton size="sm" class="pp-sort-btn" :data-tooltip="t('ui_tooltips.projects_sort_field')" @click="$emit('toggle-field')">
        <span class="pp-sort-label">{{ sortLabel }}</span>
        <ChevronDown :size="12" class="pp-sort-chevron" aria-hidden="true" />
      </GhostButton>
      <span class="pp-sort-divider" aria-hidden="true"></span>
      <GhostButton size="sm" class="pp-sort-btn" :data-tooltip="t('ui_tooltips.projects_sort_dir')" @click="$emit('toggle-dir')">
        <span class="pp-sort-label">{{ sortDir === 'ASC' ? t('groups.sort_ascending') : t('groups.sort_descending') }}</span>
        <ChevronDown :size="12" class="pp-sort-chevron" aria-hidden="true" />
      </GhostButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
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
  width: 100%;
  min-width: 0;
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
.pp-sort-label {
  white-space: nowrap;
}
.pp-sort-chevron {
  color: var(--text-muted);
  flex-shrink: 0;
}
.pp-sort-divider {
  width: 1px;
  height: 20px;
  background: var(--border-subtle);
}
</style>
