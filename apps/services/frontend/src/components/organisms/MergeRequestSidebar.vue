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
      <p v-if="blockedReason" class="ui-help mr-sidebar__blocked" data-testid="mr-merge-blocked-reason" role="status">
        {{ blockedReason }}
      </p>
      <PrimaryButton
        class="mr-sidebar__merge-btn"
        data-testid="mr-merge-button"
        :disabled="!canMerge || busy || isMerged"
        :loading="busy"
        @click="$emit('merge')"
      >
        {{ isMerged ? t('merge_requests.state_merged') : t('merge_requests.merge_button') }}
      </PrimaryButton>
      <GhostButton
        v-if="hasConflicts"
        size="sm"
        class="mr-sidebar__conflict-btn"
        data-testid="mr-conflict-link"
        @click="$emit('openConflicts')"
      >
        {{ t('merge_requests.conflict_link') }}
      </GhostButton>
      <p v-if="actionError" class="ui-error-text" role="alert" data-testid="mr-action-error">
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
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateTimeValue } from '@/utils/presentation'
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

const { t, locale } = useI18n()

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
  return formatDateTimeValue(value, locale.value)
}
</script>

<style scoped>
.mr-sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border-left: 1px solid var(--border-subtle);
  background: var(--card);
}

.mr-sidebar__section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
}

.mr-sidebar__section:last-child {
  border-bottom: 0;
}

.mr-sidebar__heading {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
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
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  word-break: break-word;
}

.mr-sidebar__meta code {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-secondary);
}

.mr-sidebar__line {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.mr-sidebar__merge-btn {
  width: 100%;
}

.mr-sidebar__conflict-btn {
  align-self: flex-start;
}

@media (max-width: 900px) {
  .mr-sidebar {
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
  }
}
</style>
