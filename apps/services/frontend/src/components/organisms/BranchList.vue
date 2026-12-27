<!-- BranchList.vue -->
<template>
  <div class="branch-list" role="region" :aria-label="t('versioning.branch_list_label')">
    <div class="ui-list-toolbar branch-list__filter">
      <Tab v-model="filter" :tabs="filterTabs" :label="t('versioning.branch_filter')" />
    </div>
    <ul class="ui-list branch-list__list">
      <li v-for="branch in filteredBranches" :key="branch.name" class="ui-list-row branch-list__item">
        <span class="ui-list-row-icon" aria-hidden="true"><GitBranch :size="16" /></span>
        <span class="ui-list-row-main">
          <span class="ui-list-row-name branch-list__name">{{ branch.name }}</span>
          <span class="ui-list-row-desc branch-list__commit">{{ branch.lastCommit?.slice(0, 7) }}</span>
        </span>
        <span class="ui-list-row-meta">
          <Badge :text="branch.status" :variant="branch.status === 'active' ? 'success' : 'default'" />
        </span>
        <span class="ui-list-row-actions">
          <GhostButton size="sm" variant="danger" @click="pendingBranch = branch">{{ t('common.delete') }}</GhostButton>
        </span>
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
import { GitBranch } from '@lucide/vue'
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
.branch-list__filter {
  display: flex;
  align-items: center;
}

.branch-list__list {
  display: flex;
  flex-direction: column;
}

.branch-list__name {
  font-family: var(--font-family-mono);
}

.branch-list__commit {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
}
</style>
