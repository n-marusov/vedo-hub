<!-- BranchList.vue -->
<template>
  <div class="branch-list" role="region" :aria-label="t('versioning.branch_list_label')">
    <div class="branch-list__filter">
      <Tab v-model="filter" :tabs="filterTabs" :label="t('versioning.branch_filter')" />
    </div>
    <ul class="branch-list__list">
      <li v-for="branch in filteredBranches" :key="branch.name" class="branch-list__item">
        <span class="branch-list__name">{{ branch.name }}</span>
        <Badge :text="branch.status" :variant="branch.status === 'active' ? 'success' : 'default'" />
        <span class="branch-list__commit">{{ branch.lastCommit?.slice(0, 7) }}</span>
        <GhostButton size="sm" @click="pendingBranch = branch">{{ t('common.delete') }}</GhostButton>
      </li>
    </ul>

    <ConfirmDialog
      :open="pendingBranch !== null"
      :title="t('versioning.branch_delete_confirm_title')"
      :description="t('versioning.branch_delete_confirm_description', { name: pendingBranch?.name || '' })"
      :require-typed="pendingBranch?.protected ? pendingBranch.name : ''"
      test-id="branch-delete-confirm"
      @confirm="confirmDelete"
      @cancel="pendingBranch = null"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'
import Badge from '../ui-kit/Badge.vue'
import ConfirmDialog from '../ui-kit/ConfirmDialog.vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import Tab from '../ui-kit/Tab.vue'

interface BranchRow {
  name: string
  status: string
  lastCommit: string
  protected?: boolean
}

const props = defineProps<{
  branches: BranchRow[]
}>()

const emit = defineEmits<{ delete: [name: string, force: boolean] }>()

const pendingBranch = ref<BranchRow | null>(null)

function confirmDelete(): void {
  const branch = pendingBranch.value
  pendingBranch.value = null
  if (branch) emit('delete', branch.name, Boolean(branch.protected))
}

const { t } = useI18n()
const filter = ref('all')
const filterTabs = computed(() => [
  { value: 'all', label: t('versioning.filter_all') },
  { value: 'active', label: t('versioning.filter_active') }
])

const filteredBranches = computed(() => {
  if (filter.value === 'all') return props.branches
  return props.branches.filter((b) => b.status === 'active')
})
</script>

<style scoped>
.branch-list { padding: var(--space-4); }
.branch-list__filter { margin-bottom: var(--space-4); }
.branch-list__list { display: flex; flex-direction: column; gap: var(--space-2); }
.branch-list__item { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2); border-radius: var(--radius-md); }
.branch-list__item:hover { background: var(--surface-secondary); }
.branch-list__name { flex: 1; font-family: var(--font-family-mono); font-size: var(--font-size-sm); }
.branch-list__commit { font-family: var(--font-family-mono); font-size: var(--font-size-xs); color: var(--text-muted); }
</style>
