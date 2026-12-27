<!-- @ctx: Merge request header — title, state, branches, author, reviewers, tabs -->
<template>
  <div class="mr-header">
    <PageHeader
      data-testid="mr-detail-header"
      :icon="GitMerge"
      :eyebrow="t('merge_requests.title')"
      :title="mr.title"
      :hint="t('merge_requests.detail_hint')"
      :subtitle="mr.description || undefined"
      :breadcrumbs="breadcrumbs"
    >
      <template #actions>
        <Badge :text="stateLabel" :variant="stateVariant" />
      </template>
    </PageHeader>

    <div class="mr-header__meta">
      <span class="mr-header__author">
        {{ t('merge_requests.created_by', { author: mr.authorName || '—' }) }}
      </span>
      <span class="mr-header__branches">
        <code>{{ mr.sourceBranch }}</code>
        <ArrowRight :size="12" aria-hidden="true" />
        <code>{{ mr.targetBranch }}</code>
      </span>
      <span
        v-if="mr.reviewers?.length"
        class="mr-header__reviewers"
        :aria-label="t('merge_requests.reviewers')"
      >
        <Badge
          v-for="reviewer in mr.reviewers"
          :key="reviewer.id"
          :text="reviewer.approved ? `${reviewer.name} ✓` : reviewer.name"
          variant="default"
        />
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { MergeRequestInfo } from '@/api/merge-requests'
import PageHeader from '@/components/layout/PageHeader.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import type { BreadcrumbItem } from '@/components/ui-kit/Breadcrumbs.vue'
import { useI18n } from '@/composables/useI18n'
import { ArrowRight, GitMerge } from '@lucide/vue'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    mr: MergeRequestInfo
    breadcrumbs?: BreadcrumbItem[]
  }>(),
  { breadcrumbs: () => [] }
)

const { t } = useI18n()

const normalizedState = computed(() =>
  (props.mr.state ?? props.mr.status ?? 'opened').toLowerCase()
)

const stateLabel = computed(() => {
  if (normalizedState.value === 'merged') return t('merge_requests.state_merged')
  if (normalizedState.value === 'closed') return t('merge_requests.state_closed')
  if (normalizedState.value === 'open' || normalizedState.value === 'opened') {
    return t('merge_requests.state_open')
  }
  return normalizedState.value
})

const stateVariant = computed<'success' | 'error' | 'info'>(() => {
  if (normalizedState.value === 'merged') return 'success'
  if (normalizedState.value === 'closed') return 'error'
  return 'info'
})
</script>

<style scoped>
.mr-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.mr-header__meta {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.mr-header__branches {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.mr-header__branches code {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-secondary);
  color: var(--text-primary);
}

.mr-header__reviewers {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}
</style>
