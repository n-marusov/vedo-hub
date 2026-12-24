<!-- @ctx: Merge request header — title, state, branches, author, reviewers, tabs -->
<template>
  <header class="mr-header" data-testid="mr-detail-header">
    <div class="mr-header__top">
      <div class="mr-header__title-wrap">
        <h1 class="mr-header__title">
          <GitMerge :size="22" class="mr-header__title-icon" aria-hidden="true" />
          <span>{{ mr.title }}</span>
        </h1>
        <Badge :text="stateLabel" :variant="stateVariant" />
        <InfoHint :text="t('merge_requests.detail_hint')" />
      </div>
      <div class="mr-header__meta">
        <span class="mr-header__author">{{ t('merge_requests.created_by', { author: mr.authorName || '—' }) }}</span>
        <span class="mr-header__branches">
          <code>{{ mr.sourceBranch }}</code>
          <ArrowRight :size="12" aria-hidden="true" />
          <code>{{ mr.targetBranch }}</code>
        </span>
      </div>
      <p v-if="mr.description" class="mr-header__description">{{ mr.description }}</p>
      <ul v-if="mr.reviewers?.length" class="mr-header__reviewers" :aria-label="t('merge_requests.reviewers')">
        <li v-for="reviewer in mr.reviewers" :key="reviewer.id" class="mr-header__reviewer">
          {{ reviewer.name }}<span v-if="reviewer.approved"> ✓</span>
        </li>
      </ul>
    </div>

    <div class="mr-header__tabs" role="tablist" :aria-label="t('merge_requests.tabs_label')">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        class="mr-header__tab"
        :class="{ 'mr-header__tab--active': activeTab === tab.id }"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        :data-testid="`mr-tab-${tab.id}`"
        @click="$emit('update:activeTab', tab.id)"
        @keydown.right.prevent="focusTab($event, 1)"
        @keydown.left.prevent="focusTab($event, -1)"
      >
        {{ tab.label }}
      </button>
    </div>
  </header>
</template>

<script setup lang="ts">
import type { MergeRequestInfo } from '@/api/merge-requests'
import Badge from '@/components/ui-kit/Badge.vue'
import InfoHint from '@/components/ui-kit/InfoHint.vue'
import { useI18n } from '@/composables/useI18n'
import { ArrowRight, GitMerge } from '@lucide/vue'
import { computed } from 'vue'

const props = defineProps<{
  mr: MergeRequestInfo
  activeTab: string
}>()

const emit = defineEmits<{
  'update:activeTab': [tab: string]
}>()

const { t } = useI18n()

const tabs = computed(() => [
  { id: 'conversation', label: t('merge_requests.tab_conversation') },
  { id: 'commits', label: t('merge_requests.tab_commits') },
  { id: 'changes', label: t('merge_requests.tab_changes') },
  { id: 'checks', label: t('merge_requests.tab_checks') }
])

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

function focusTab(event: KeyboardEvent, delta: number): void {
  const buttons = Array.from(
    (event.currentTarget as HTMLElement)
      .closest('.mr-header__tabs')
      ?.querySelectorAll<HTMLButtonElement>('button') ?? []
  )
  const index = buttons.indexOf(event.currentTarget as HTMLButtonElement)
  if (index === -1) return
  const next = (index + delta + buttons.length) % buttons.length
  buttons[next]?.focus()
  emit('update:activeTab', tabs.value[next]?.id ?? props.activeTab)
}
</script>

<style scoped>
.mr-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-default);
}

.mr-header__top {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mr-header__title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.mr-header__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  line-height: 1.25;
}

.mr-header__title-icon {
  flex-shrink: 0;
  color: var(--primary-text);
}

.mr-header__meta {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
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
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-secondary);
}

.mr-header__description {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.mr-header__reviewers {
  display: flex;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
  flex-wrap: wrap;
}

.mr-header__reviewer {
  padding: 2px 8px;
  border-radius: var(--radius-full);
  background: var(--muted);
  font-size: var(--font-size-xs);
}

.mr-header__tabs {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.mr-header__tab {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.mr-header__tab--active {
  border-color: var(--primary-border);
  background: var(--surface-raised);
  color: var(--primary-text);
}

.mr-header__tab:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
</style>
