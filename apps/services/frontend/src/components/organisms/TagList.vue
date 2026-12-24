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
          <td><GhostButton @click="$emit('delete', tag.name)">{{ t('common.delete') }}</GhostButton></td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import Badge from '../ui-kit/Badge.vue'
import GhostButton from '../ui-kit/GhostButton.vue'

const { t } = useI18n()

defineProps<{
  tags: Array<{ name: string; commit: string; description: string; updated: string }>
}>()
defineEmits<{ delete: [name: string] }>()

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString()
}
</script>

<style scoped>
.tag-list { padding: var(--space-4); }
.tag-list__table { font-size: var(--font-size-sm); }
.tag-list__table th, .tag-list__table td { padding: var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; }
</style>
