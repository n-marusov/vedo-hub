<!-- TagList.vue -->
<template>
  <div class="tag-list" role="region" :aria-label="t('versioning.tag_list_label')">
    <table class="tag-list__table">
      <thead>
        <tr>
          <th scope="col">{{ t('versioning.col_tag') }}</th>
          <th scope="col">{{ t('versioning.col_commit') }}</th>
          <th scope="col">{{ t('versioning.col_description') }}</th>
          <th scope="col">{{ t('versioning.col_updated') }}</th>
          <th scope="col">{{ t('versioning.col_actions') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="tag in tags" :key="tag.name">
          <td><Badge :text="tag.name" variant="info" /></td>
          <td><code>{{ tag.commit.slice(0, 7) }}</code></td>
          <td>{{ tag.description }}</td>
          <td>{{ formatDate(tag.updated) }}</td>
          <td><GhostButton @click="pendingTag = tag.name">{{ t('common.delete') }}</GhostButton></td>
        </tr>
      </tbody>
    </table>

    <ConfirmDialog
      :open="pendingTag !== null"
      :title="t('versioning.tag_delete_confirm_title')"
      :description="t('versioning.tag_delete_confirm_description', { name: pendingTag || '' })"
      test-id="tag-delete-confirm"
      @confirm="confirmDelete"
      @cancel="pendingTag = null"
    />
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { formatDateValue } from '@/utils/presentation'
import { ref } from 'vue'
import Badge from '../ui-kit/Badge.vue'
import ConfirmDialog from '../ui-kit/ConfirmDialog.vue'
import GhostButton from '../ui-kit/GhostButton.vue'

const { t, locale } = useI18n()

defineProps<{
  tags: Array<{ name: string; commit: string; description: string; updated: string }>
}>()
const emit = defineEmits<{ delete: [name: string] }>()
const pendingTag = ref<string | null>(null)

function confirmDelete(): void {
  const name = pendingTag.value
  pendingTag.value = null
  if (name) emit('delete', name)
}

function formatDate(date: string): string {
  return formatDateValue(date, locale.value)
}
</script>

<style scoped>
.tag-list { padding: var(--space-4); }
.tag-list__table { font-size: var(--font-size-sm); }
.tag-list__table th, .tag-list__table td { padding: var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; }
</style>
