<!-- @ctx: Merge request sidebar — metadata, checks/approvals summary, merge box, review actions -->
<template>
  <aside class="mr-sidebar" data-testid="mr-sidebar" :aria-label="t('merge_requests.sidebar_label')">
    <section class="mr-sidebar__section">
      <h2 class="mr-sidebar__heading">{{ t('merge_requests.metadata_title') }}</h2>
      <dl class="mr-sidebar__meta">
        <div>
          <dt>{{ t('merge_requests.author') }}</dt>
          <dd>{{ mr.authorName || '—' }}</dd>
        </div>
        <div>
          <dt>{{ t('merge_requests.source_branch') }}</dt>
          <dd><code>{{ mr.sourceBranch }}</code></dd>
        </div>
        <div>
          <dt>{{ t('merge_requests.target_branch') }}</dt>
          <dd><code>{{ mr.targetBranch }}</code></dd>
        </div>
        <div>
          <dt>{{ t('merge_requests.created_at') }}</dt>
          <dd>{{ formatDate(mr.createdAt) }}</dd>
        </div>
      </dl>
    </section>

    <section class="mr-sidebar__section" data-testid="mr-checks-summary">
      <h2 class="mr-sidebar__heading">{{ t('merge_requests.checks_title') }}</h2>
      <p class="mr-sidebar__line">
        {{ t('merge_requests.checks_counts', {
          passed: String(checksPassed),
          failed: String(checksFailed),
          warnings: String(checksWarning),
        }) }}
      </p>
    </section>

    <section class="mr-sidebar__section" data-testid="mr-approvals-summary">
      <h2 class="mr-sidebar__heading">{{ t('merge_requests.approvals_title') }}</h2>
      <p class="mr-sidebar__line">
        {{ t('merge_requests.approvals_count', {
          approved: String(approvalCount),
          required: String(requiredApprovals),
        }) }}
      </p>
    </section>

    <section class="mr-sidebar__section">
      <h2 class="mr-sidebar__heading">{{ t('merge_requests.review_actions_title') }}</h2>
      <ReviewActions
        :can-review="canReview"
        :busy="busy"
        :is-merged="isMerged"
        :role-explanation="roleExplanation"
        @approve="$emit('approve')"
        @request-changes="$emit('requestChanges', $event)"
        @comment="$emit('comment', $event)"
      />
    </section>

    <section class="mr-sidebar__section mr-sidebar__merge-box" data-testid="mr-merge-box">
      <h2 class="mr-sidebar__heading">{{ t('merge_requests.merge_box_title') }}</h2>
      <p v-if="blockedReason" class="mr-sidebar__blocked" data-testid="mr-merge-blocked-reason" role="status">
        {{ blockedReason }}
      </p>
      <button
        class="mr-sidebar__btn mr-sidebar__btn--primary"
        type="button"
        data-testid="mr-merge-button"
        :disabled="!canMerge || busy || isMerged"
        @click="$emit('merge')"
      >
        {{ isMerged ? t('merge_requests.state_merged') : t('merge_requests.merge_button') }}
      </button>
      <button
        v-if="hasConflicts"
        class="mr-sidebar__link"
        type="button"
        data-testid="mr-conflict-link"
        @click="$emit('openConflicts')"
      >
        {{ t('merge_requests.conflict_link') }}
      </button>
      <p v-if="actionError" class="mr-sidebar__error" role="alert" data-testid="mr-action-error">
        {{ actionError }}
      </p>
    </section>
  </aside>
</template>

<script setup lang="ts">
import type {
  MergeRequestApproval,
  MergeRequestCheck,
  MergeRequestInfo
} from '@/api/merge-requests'
import ReviewActions from '@/components/organisms/ReviewActions.vue'
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    mr: MergeRequestInfo
    checks?: MergeRequestCheck[]
    approvals?: MergeRequestApproval[]
    canReview?: boolean
    canMerge?: boolean
    blockedReason?: string | null
    roleExplanation?: string | null
    actionError?: string | null
    busy?: boolean
    requiredApprovals?: number
  }>(),
  {
    checks: () => [],
    approvals: () => [],
    canReview: false,
    canMerge: false,
    blockedReason: null,
    roleExplanation: null,
    actionError: null,
    busy: false,
    requiredApprovals: 1
  }
)

defineEmits<{
  merge: []
  approve: []
  requestChanges: [comment: string]
  comment: [comment: string]
  openConflicts: []
}>()

const { t } = useI18n()

const checksPassed = computed(() => props.checks.filter((c) => c.status === 'passed').length)
const checksFailed = computed(() => props.checks.filter((c) => c.status === 'failed').length)
const checksWarning = computed(() => props.checks.filter((c) => c.status === 'warning').length)
const approvalCount = computed(() =>
  Math.max(
    props.approvals.filter((approval) => approval.state === 'approved').length,
    props.mr.approvedBy?.length ?? 0
  )
)
const isMerged = computed(() => (props.mr.state ?? props.mr.status) === 'merged')
const hasConflicts = computed(
  () => Boolean(props.mr.hasConflicts) || props.mr.mergeStatus === 'conflict'
)

function formatDate(value: string): string {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<style scoped>
.mr-sidebar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.mr-sidebar__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-bottom: var(--space-3);
  border-bottom: 1px solid var(--border-default);
}

.mr-sidebar__section:last-child {
  border-bottom: 0;
  padding-bottom: 0;
}

.mr-sidebar__heading {
  margin: 0;
  font-size: var(--font-size-xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-secondary);
}

.mr-sidebar__meta {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mr-sidebar__meta dt {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.mr-sidebar__meta dd {
  margin: 0;
  font-size: var(--font-size-sm);
  word-break: break-word;
}

.mr-sidebar__line,
.mr-sidebar__blocked,
.mr-sidebar__explanation,
.mr-sidebar__error {
  margin: 0;
  font-size: var(--font-size-xs);
}

.mr-sidebar__blocked,
.mr-sidebar__explanation {
  color: var(--text-secondary);
}

.mr-sidebar__error {
  color: var(--destructive-text);
}

.mr-sidebar__actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.mr-sidebar__btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.mr-sidebar__btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.mr-sidebar__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.mr-sidebar__btn:focus-visible,
.mr-sidebar__link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.mr-sidebar__link {
  border: 0;
  background: transparent;
  padding: 0;
  color: var(--primary-text);
  font-size: var(--font-size-xs);
  text-align: left;
  cursor: pointer;
}
</style>
