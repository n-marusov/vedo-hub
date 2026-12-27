<!-- CommitHistory.vue -->
<template>
  <Panel class="commit-history" role="region" :aria-label="t('versioning.commit_history_label')">
    <table class="commit-history__table">
      <thead>
        <tr>
          <th scope="col">{{ t('versioning.col_author') }}</th>
          <th scope="col">{{ t('versioning.col_message') }}</th>
          <th scope="col">{{ t('versioning.col_sha') }}</th>
          <th scope="col">{{ t('versioning.col_date') }}</th>
          <th scope="col">{{ t('versioning.col_branch') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="commit in commits" :key="commit.sha">
          <td><Avatar :display-name="commit.author" size="sm" /></td>
          <td>{{ commit.message }}</td>
          <td><code class="commit-history__sha">{{ commit.sha.slice(0, 7) }}</code></td>
          <td>{{ formatDate(commit.date) }}</td>
          <td><Badge :text="commit.branch" variant="default" /></td>
        </tr>
      </tbody>
    </table>
    <div v-if="!commits.length" class="commit-history__empty">
      {{ t('versioning.no_commits_hint') }}
    </div>
  </Panel>
</template>

<script setup lang="ts">
import Panel from '@/components/ui-kit/Panel.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateValue } from '@/utils/presentation'
import Avatar from '../ui-kit/Avatar.vue'
import Badge from '../ui-kit/Badge.vue'

const { t, locale } = useI18n()

defineProps<{
  commits: Array<{ author: string; message: string; sha: string; date: string; branch: string }>
}>()

function formatDate(date: string): string {
  return formatDateValue(date, locale.value)
}
</script>

<style scoped>
.commit-history__table { width: 100%; font-size: var(--font-size-sm); }
.commit-history__table th, .commit-history__table td { padding: var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; }
.commit-history__sha { font-family: var(--font-family-mono); font-size: var(--font-size-xs); background: var(--surface-secondary); padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm); }
.commit-history__empty { padding: var(--space-8) 0; text-align: center; color: var(--text-muted); }
</style>
