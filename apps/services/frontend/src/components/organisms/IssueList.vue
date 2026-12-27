<!-- @ctx: Issue list for ontology social hub — loading/empty/error/retry states -->
<template>
  <Panel
    class="issue-list"
    flush
    data-testid="issue-list"
    :aria-label="t('social.issues_label')"
    :title="t('social.issue_list_title')"
  >
    <div v-if="loading" class="ui-list-state issue-list__state" role="status" aria-busy="true">
      <span>{{ t("social.issues_loading") }}</span>
      <Skeleton :lines="3" :height="12" :width="65" />
    </div>
    <div v-else-if="error" class="ui-list-state issue-list__state issue-list__state--error" data-testid="issues-error-state">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="issues-retry"
        @retry="$emit('retry')"
      />
    </div>
    <div v-else-if="issues.length === 0" class="ui-list-state issue-list__state" data-testid="issues-empty">
      <EmptyState :title="t('social.issues_empty')">
        <template #actions>
          <PrimaryButton size="sm" data-testid="issues-empty-create" @click="$emit('create')">
            {{ t('issues.empty_cta') }}
          </PrimaryButton>
        </template>
      </EmptyState>
    </div>
    <ul v-else class="ui-list issue-list__items">
      <li
        v-for="issue in issues"
        :key="issue.id"
        class="ui-list-row issue-list__item"
        :data-testid="`issue-item-${issue.id}`"
      >
        <button type="button" class="issue-list__open" @click="$emit('select', issue)">
          <span class="ui-list-row-icon" aria-hidden="true">
            <CircleDot :size="16" />
          </span>
          <span class="ui-list-row-main">
            <span class="ui-list-row-name issue-list__issue-title">{{ issue.title }}</span>
            <span class="ui-list-row-desc issue-list__meta">
              {{ issueStatusLabel(issue.status, t) }} · {{ issue.author || issue.author_id || "—" }} · {{ formatDateValue(issue.createdAt || issue.created_at, locale) }}
            </span>
          </span>
        </button>
      </li>
    </ul>
  </Panel>
</template>

<script setup lang="ts">
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateValue, issueStatusLabel } from '@/utils/presentation'
import { CircleDot } from '@lucide/vue'

export interface IssueSummary {
  id: string
  title: string
  body?: string
  author_id?: string
  status?: string
  author?: string
  createdAt?: string
  created_at?: string
  template?: string
}

withDefaults(
  defineProps<{
    issues?: IssueSummary[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
  }>(),
  { issues: () => [], loading: false, error: null, disabled: false }
)

defineEmits<{
  create: []
  select: [issue: IssueSummary]
  retry: []
}>()

const { t, locale } = useI18n()
</script>

<style scoped>
.issue-list__state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.issue-list__state--error {
  color: var(--status-error);
}

.issue-list__items {
  display: flex;
  flex-direction: column;
}

.issue-list__open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.issue-list__open:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}
</style>
