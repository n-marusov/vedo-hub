<!-- @ctx: Merge request detail page — header, tabs, timeline, semantic diff, checks, merge box -->
<template>
  <PageShell class="mr-detail-page" :aria-label="t('merge_requests.detail_page_label')">
    <PageHeader
      v-if="!mr"
      :icon="GitMerge"
      :eyebrow="t('merge_requests.title')"
      :title="t('merge_requests.title')"
      :breadcrumbs="breadcrumbs"
    />

    <Panel v-if="loading" class="mr-detail-page__state" flush>
      <div class="ui-list-state" data-testid="mr-loading" role="status" aria-busy="true">
        <span>{{ t('merge_requests.loading_detail') }}</span>
        <Skeleton :lines="4" :height="14" :width="70" />
      </div>
    </Panel>

    <Panel v-else-if="error" class="mr-detail-page__state mr-detail-page__state--error" flush>
      <div class="ui-list-state" data-testid="mr-load-error">
        <ErrorState
          :title="error === t('merge_requests.planned_notice') ? t('merge_requests.title') : t('common.load_error')"
          :message="error"
          :retry-label="t('common.retry')"
          retry-testid="mr-load-retry"
          @retry="fetchAll"
        />
      </div>
    </Panel>

    <template v-else-if="mr">
      <div data-testid="mr-detail" class="mr-detail-page__content">
        <MergeRequestHeader :mr="mr" :breadcrumbs="breadcrumbs" />

        <ListPagePanel
          class="mr-detail-page__panel"
          testid="mr-detail-panel"
          :aria-label="t('merge_requests.detail_page_label')"
          :tabs-label="t('merge_requests.tabs_label')"
        >
          <template #tabs>
            <Tab
              :model-value="activeTab"
              :tabs="tabItems"
              :label="t('merge_requests.tabs_label')"
              @update:model-value="activeTab = $event"
            />
          </template>

          <div class="mr-detail-page__layout">
            <div class="mr-detail-page__main">
              <section v-if="activeTab === 'conversation'" data-testid="mr-conversation">
                <MergeRequestTimeline
                  :comments="comments"
                  :loading="commentsLoading"
                  :error="commentsError"
                  @add="handleAddComment"
                  @resolve="handleResolve"
                  @unresolve="handleUnresolve"
                  @retry="retryComments"
                />
              </section>

              <section v-else-if="activeTab === 'commits'" data-testid="mr-commits">
                <div v-if="commits.length === 0" class="ui-list-state" data-testid="mr-commits-empty">
                  <EmptyState :title="t('merge_requests.no_commits')">
                    <template #actions>
                      <LinkButton :to="`/project/${projectId}/versioning/commits`" :data-tooltip="t('ui_tooltips.mr_open_commits')">
                        {{ t('overview.open_commits') }}
                      </LinkButton>
                    </template>
                  </EmptyState>
                </div>
                <ul v-else class="ui-list mr-detail-page__commit-list">
                  <li v-for="commit in commits" :key="commit.id" class="ui-list-row mr-detail-page__commit">
                    <span class="ui-list-row-icon" aria-hidden="true"><GitMerge :size="16" /></span>
                    <span class="ui-list-row-main">
                      <span class="ui-list-row-name">{{ commit.message }}</span>
                      <span class="ui-list-row-desc">
                        <code>{{ commit.id.slice(0, 7) }}</code>
                        <span v-if="commit.authorName"> · {{ commit.authorName }}</span>
                      </span>
                    </span>
                  </li>
                </ul>
              </section>

              <section v-else-if="activeTab === 'changes'" data-testid="mr-changes">
                <SemanticDiffView
                  :changes="semanticDiffs"
                  :base-ref="mr.targetBranch"
                  :target-ref="mr.sourceBranch"
                  :ontology-id="projectId"
                  :project-id="projectId"
                  :merge-request-iid="mr.iid"
                  :mr-id="mr.iid"
                  :show-create-mr="false"
                />
              </section>

              <section v-else data-testid="mr-checks">
                <ChecksList
                  :checks="checks"
                  :loading="checksLoading"
                  :error="checksError"
                  :busy="busy"
                  :validation-url="`/project/${projectId}/validation`"
                  :history="checksHistory"
                  @rerun="handleRerunChecks"
                />
              </section>
            </div>

            <MergeRequestSidebar
              :mr="mr"
              :checks="checks"
              :approvals="approvals"
              :can-review="canReview"
              :can-merge="canMerge"
              :blocked-reason="blockedReason"
              :role-explanation="roleExplanation"
              :action-error="actionError"
              :busy="busy"
              :required-approvals="requiredApprovals"
              @approve="handleApprove"
              @request-changes="handleRequestChanges"
              @comment="handleComment"
              @merge="requestMerge"
              @open-conflicts="showConflictResolver = true"
            />
          </div>
        </ListPagePanel>
      </div>

      <ConflictResolver
        :visible="showConflictResolver"
        :conflicts="conflictItems"
        @close="showConflictResolver = false"
        @apply="showConflictResolver = false"
      />

      <ConfirmDialog
        :open="showMergeConfirm"
        :title="t('merge_requests.merge_confirm_title')"
        :description="t('merge_requests.merge_confirm_description', { source: mr?.sourceBranch || '', target: mr?.targetBranch || '' })"
        confirm-label="Merge"
        require-typed="merge"
        test-id="merge-confirm-dialog"
        @confirm="confirmMerge"
        @cancel="showMergeConfirm = false"
      />
    </template>
  </PageShell>
</template>

<script setup lang="ts">
import {
  type CommentInfo,
  createMergeRequestComment,
  listMergeRequestComments,
  resolveCommentThread,
  unresolveCommentThread
} from '@/api/comments'
import { mapApiError } from '@/api/errors'
import {
  type MergeRequestApproval,
  type MergeRequestCheck,
  type MergeRequestDetail,
  approveMergeRequest,
  getMergeRequest,
  getMergeRequestApprovals,
  getMergeRequestChecks,
  getMergeRequestDiffs,
  mergeMergeRequest,
  requestChanges,
  rerunMergeRequestChecks
} from '@/api/merge-requests'
import { listMembers } from '@/api/org'
import { type ValidationHistoryEntry, getValidationHistory } from '@/api/validation'
import { type CommitSummary, type RevisionChange, listCommits } from '@/api/versioning'
import { getSession, getUserRole } from '@/auth/session'
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ConflictResolver from '@/components/ontology/ConflictResolver.vue'
import ChecksList from '@/components/organisms/ChecksList.vue'
import MergeRequestHeader from '@/components/organisms/MergeRequestHeader.vue'
import MergeRequestSidebar from '@/components/organisms/MergeRequestSidebar.vue'
import MergeRequestTimeline from '@/components/organisms/MergeRequestTimeline.vue'
import SemanticDiffView from '@/components/organisms/SemanticDiffView.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import LinkButton from '@/components/ui-kit/LinkButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
import type { SemanticChange } from '@/types/diff'
import type { ConflictResolution } from '@/types/extraction'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { GitMerge } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const projectId = computed(() => String(route.params.id ?? ''))
const iid = computed(() => String(route.params.iid ?? ''))
const { projectBreadcrumbs } = useProjectBreadcrumbs(projectId)
const breadcrumbs = computed(() => [
  ...projectBreadcrumbs.value,
  {
    label: t('merge_requests.title'),
    to: `/project/${projectId.value}/merge_requests`
  },
  { label: `!${iid.value}` }
])

const loading = ref(false)
const error = ref<string | null>(null)
const mr = ref<MergeRequestDetail | null>(null)
const checks = ref<MergeRequestCheck[]>([])
const checksLoading = ref(false)
const checksError = ref<string | null>(null)
const checksHistory = ref<ValidationHistoryEntry[]>([])
const approvals = ref<MergeRequestApproval[]>([])
const comments = ref<CommentInfo[]>([])
const commentsLoading = ref(false)
const commentsError = ref<string | null>(null)
const diffs = ref<RevisionChange[]>([])
const allCommits = ref<CommitSummary[]>([])
const activeTab = ref('conversation')
const tabItems = computed(() => [
  {
    value: 'conversation',
    label: t('merge_requests.tab_conversation'),
    testid: 'mr-tab-conversation'
  },
  { value: 'commits', label: t('merge_requests.tab_commits'), testid: 'mr-tab-commits' },
  { value: 'changes', label: t('merge_requests.tab_changes'), testid: 'mr-tab-changes' },
  { value: 'checks', label: t('merge_requests.tab_checks'), testid: 'mr-tab-checks' }
])
const busy = ref(false)
const actionError = ref<string | null>(null)
const showConflictResolver = ref(false)
const projectRole = ref<string | null>(getUserRole())

const MAINTAINER_ROLES = ['owner', 'maintainer', 'admin']

const canReview = computed(() => {
  const role = (projectRole.value ?? '').toLowerCase()
  return MAINTAINER_ROLES.includes(role)
})

const roleExplanation = computed(() => (canReview.value ? null : t('merge_requests.role_denied')))

const requiredApprovals = computed(() => mr.value?.requiredApprovals ?? 1)
const approvalCount = computed(() =>
  Math.max(
    approvals.value.filter((approval) => approval.state === 'approved').length,
    mr.value?.approvedBy?.length ?? 0
  )
)
const changesRequested = computed(() =>
  approvals.value.some((approval) => approval.state === 'changes_requested')
)
const approvalStorageKey = computed(() => `vedo-mr-approval-head-${projectId.value}-${iid.value}`)

const blockingChecks = computed(() =>
  checks.value.filter((check) => check.status === 'failed' && check.blocking)
)
const pendingChecks = computed(() =>
  checks.value.some((check) => check.status === 'pending' || check.status === 'running')
)
const checksPassed = computed(() => blockingChecks.value.length === 0 && !pendingChecks.value)
const hasConflicts = computed(
  () => Boolean(mr.value?.hasConflicts) || mr.value?.mergeStatus === 'conflict'
)

const canMerge = computed(() => {
  if (!mr.value || !canReview.value) return false
  const state = (mr.value.state ?? mr.value.status ?? '').toLowerCase()
  if (state === 'merged' || state === 'closed') return false
  return (
    !hasConflicts.value &&
    !changesRequested.value &&
    checksPassed.value &&
    approvalCount.value >= requiredApprovals.value
  )
})

const blockedReason = computed(() => {
  if (!mr.value) return null
  const state = (mr.value.state ?? mr.value.status ?? '').toLowerCase()
  if (state === 'merged' || state === 'closed') return null
  if (!canReview.value) return t('merge_requests.blocked_role')
  if (hasConflicts.value) return t('merge_requests.blocked_conflicts')
  if (changesRequested.value) return t('merge_requests.blocked_changes_requested')
  if (blockingChecks.value.length > 0) {
    return t('merge_requests.blocked_checks', {
      count: String(blockingChecks.value.length)
    })
  }
  if (pendingChecks.value) return t('merge_requests.blocked_pending_checks')
  if (approvalCount.value < requiredApprovals.value) {
    return t('merge_requests.blocked_approvals', {
      approved: String(approvalCount.value),
      required: String(requiredApprovals.value)
    })
  }
  return null
})

const commits = computed(() => {
  if (mr.value?.commits?.length) return mr.value.commits
  const source = mr.value?.sourceBranch
  if (!source) return allCommits.value
  return allCommits.value.filter((commit) => commit.branchId === source)
})

const currentHead = computed(
  () => commits.value[0]?.id ?? mr.value?.commits?.[0]?.id ?? mr.value?.updatedAt ?? ''
)

function resetStaleApprovalsIfNeeded(): void {
  const storedHead = localStorage.getItem(approvalStorageKey.value)
  const head = currentHead.value
  if (!storedHead || !head || storedHead === head) return
  const hasApprovals = approvals.value.length > 0 || (mr.value?.approvedBy?.length ?? 0) > 0
  if (!hasApprovals) return
  approvals.value = []
  if (mr.value) mr.value = { ...mr.value, approvedBy: [] }
  localStorage.removeItem(approvalStorageKey.value)
  logMr('approvals_reset_stale', { storedHead, head }, 'info')
}

const semanticDiffs = computed<SemanticChange[]>(() =>
  diffs.value.map((change) => ({
    ...change,
    entityId: change.entityId || change.entityLabel,
    entityLabel: change.entityLabel || change.entityId,
    entityType: change.entityType || 'entity',
    field: change.field || ''
  }))
)

const conflictItems = computed<ConflictResolution[]>(() =>
  (mr.value?.conflicts ?? []).map((conflict) => ({
    stepA: {
      id: conflict.stepA.entityId,
      operation: 'UPDATE_LABEL',
      entityId: conflict.stepA.entityId,
      label: conflict.valueA,
      sourceFile: conflict.stepA.sourceFile,
      included: true
    },
    stepB: {
      id: conflict.stepB.entityId,
      operation: 'UPDATE_LABEL',
      entityId: conflict.stepB.entityId,
      label: conflict.valueB,
      sourceFile: conflict.stepB.sourceFile,
      included: true
    },
    field: conflict.field ?? 'label',
    valueA: conflict.valueA,
    valueB: conflict.valueB,
    resolution: conflict.resolution ?? 'keep_a',
    customValue: conflict.customValue
  }))
)

function logMr(
  action: string,
  extra: Record<string, unknown> = {},
  level: 'debug' | 'info' | 'error' = 'debug'
): void {
  logUiEvent(
    'ui.merge-request',
    {
      action,
      projectId: projectId.value,
      iid: iid.value,
      tab: activeTab.value,
      state: mr.value?.state ?? mr.value?.status ?? null,
      ...extra
    },
    level
  )
}

async function resolveProjectRole(): Promise<void> {
  try {
    const members = await listMembers(projectId.value)
    const userId = getSession()?.userId
    const match = members.find((member) => member.userId === userId)
    if (match?.role) projectRole.value = match.role
  } catch {
    // Membership lookup unavailable — fall back to session role above.
  }
}

async function fetchAll(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    const detail = await getMergeRequest(projectId.value, iid.value)
    mr.value = detail
    logMr('load')

    checksLoading.value = true
    const [
      diffResult,
      checksResult,
      approvalsResult,
      commentsResult,
      commitsResult,
      historyResult
    ] = await Promise.allSettled([
      getMergeRequestDiffs(projectId.value, iid.value),
      getMergeRequestChecks(projectId.value, iid.value),
      getMergeRequestApprovals(projectId.value, iid.value),
      listMergeRequestComments(projectId.value, iid.value),
      listCommits(projectId.value, undefined, 0, 50),
      getValidationHistory(projectId.value)
    ])
    checksLoading.value = false

    if (diffResult.status === 'fulfilled') diffs.value = diffResult.value
    if (checksResult.status === 'fulfilled') {
      checks.value = checksResult.value
      checksError.value = null
    } else {
      checksError.value = describeApiError(checksResult.reason, t, 'merge-request-detail')
    }
    if (historyResult.status === 'fulfilled') checksHistory.value = historyResult.value
    if (approvalsResult.status === 'fulfilled') approvals.value = approvalsResult.value
    if (commentsResult.status === 'fulfilled') {
      comments.value = commentsResult.value
      commentsError.value = null
    } else {
      const mapped = mapApiError(commentsResult.reason)
      commentsError.value =
        mapped.code === 'unavailable'
          ? t('merge_requests.comments_unavailable')
          : describeApiError(commentsResult.reason, t, 'merge-request-detail')
    }
    if (commitsResult.status === 'fulfilled') allCommits.value = commitsResult.value.items
    resetStaleApprovalsIfNeeded()
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    error.value =
      mapped.code === 'unavailable'
        ? t('merge_requests.planned_notice')
        : describeApiError(err, t, 'merge-request-detail')
    logUiEvent(
      'review.action_failed',
      { action: 'load_merge_request', errorCode: mapped.code },
      'debug'
    )
    logMr('load_failed', { errorCode: mapped.code }, 'debug')
  } finally {
    loading.value = false
  }
}

async function retryComments(): Promise<void> {
  if (!mr.value) return
  commentsLoading.value = true
  commentsError.value = null
  try {
    comments.value = await listMergeRequestComments(projectId.value, iid.value)
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable'
        ? t('merge_requests.comments_unavailable')
        : describeApiError(err, t, 'merge-request-detail')
  } finally {
    commentsLoading.value = false
  }
}

async function handleApprove(): Promise<void> {
  if (!mr.value || !canReview.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    const approval = await approveMergeRequest(projectId.value, mr.value.iid)
    approvals.value = [...approvals.value, approval]
    mr.value = {
      ...mr.value,
      approvedBy: [...(mr.value.approvedBy ?? []), approval.userId]
    }
    if (currentHead.value) {
      localStorage.setItem(approvalStorageKey.value, currentHead.value)
    }
    logMr('approve', { decision: 'approve' }, 'info')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    actionError.value =
      mapped.code === 'unavailable' ? t('merge_requests.planned_notice') : mapped.message
    logUiEvent('review.action_failed', { action: 'approve', errorKind: mapped.code }, 'warn')
    logMr('approve_failed', { errorCode: mapped.code }, 'error')
  } finally {
    busy.value = false
  }
}

async function handleRequestChanges(comment: string): Promise<void> {
  if (!mr.value || !canReview.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    const approval = await requestChanges(
      projectId.value,
      mr.value.iid,
      comment.trim() || t('merge_requests.changes_requested_comment')
    )
    approvals.value = [
      ...approvals.value.filter((item) => item.userId !== approval.userId),
      approval
    ]
    logMr('request_changes', { decision: 'request_changes' }, 'info')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    actionError.value =
      mapped.code === 'unavailable' ? t('merge_requests.planned_notice') : mapped.message
    logUiEvent(
      'review.action_failed',
      { action: 'request_changes', errorKind: mapped.code },
      'warn'
    )
    logMr('request_changes_failed', { errorCode: mapped.code }, 'error')
  } finally {
    busy.value = false
  }
}

async function handleComment(comment: string): Promise<void> {
  if (!mr.value || !canReview.value) return
  try {
    const created = await createMergeRequestComment(projectId.value, mr.value.iid, comment)
    comments.value = [...comments.value, created]
    commentsError.value = null
    logMr('review_comment', { commentId: created.id }, 'info')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    actionError.value =
      mapped.code === 'unavailable' ? t('merge_requests.planned_notice') : mapped.message
    logUiEvent('review.action_failed', { action: 'review_comment', errorKind: mapped.code }, 'warn')
    logMr('review_comment_failed', { errorCode: mapped.code }, 'error')
  }
}

const showMergeConfirm = ref(false)

function requestMerge(): void {
  if (!mr.value || !canMerge.value || busy.value) return
  showMergeConfirm.value = true
  logMr('merge_confirm_open', {}, 'debug')
}

async function confirmMerge(): Promise<void> {
  showMergeConfirm.value = false
  await handleMerge()
}

async function handleMerge(): Promise<void> {
  if (!mr.value || !canMerge.value || busy.value) return
  busy.value = true
  actionError.value = null
  try {
    const merged = await mergeMergeRequest(projectId.value, mr.value.iid)
    mr.value = { ...mr.value, ...merged }
    logMr('merge', {}, 'info')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    actionError.value =
      mapped.code === 'unavailable' ? t('merge_requests.planned_notice') : mapped.message
    logUiEvent('review.action_failed', { action: 'merge', errorKind: mapped.code }, 'warn')
    logMr('merge_failed', { errorCode: mapped.code }, 'error')
  } finally {
    busy.value = false
  }
}

async function handleRerunChecks(): Promise<void> {
  if (!mr.value || busy.value) return
  busy.value = true
  checksLoading.value = true
  try {
    checks.value = await rerunMergeRequestChecks(projectId.value, mr.value.iid)
    checksError.value = null
    logMr('rerun_checks', { count: checks.value.length }, 'info')
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    const message =
      mapped.code === 'unavailable' ? t('merge_requests.planned_notice') : mapped.message
    actionError.value = message
    checksError.value = message
    logUiEvent('review.action_failed', { action: 'rerun_checks', errorKind: mapped.code }, 'warn')
    logMr('rerun_checks_failed', { errorCode: mapped.code }, 'error')
  } finally {
    busy.value = false
    checksLoading.value = false
  }
}

async function handleAddComment(text: string): Promise<void> {
  if (!mr.value) return
  try {
    const created = await createMergeRequestComment(projectId.value, mr.value.iid, text)
    comments.value = [...comments.value, created]
    commentsError.value = null
    logMr('comment_add', { commentId: created.id })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable'
        ? t('merge_requests.comments_unavailable')
        : describeApiError(err, t, 'merge-request-detail')
    logUiEvent('review.action_failed', { action: 'add_comment', errorKind: mapped.code }, 'debug')
    logMr('comment_failed', { errorCode: mapped.code }, 'error')
  }
}

async function handleResolve(comment: { id: string }): Promise<void> {
  try {
    await resolveCommentThread(projectId.value, comment.id)
    comments.value = comments.value.map((item) =>
      item.id === comment.id ? { ...item, resolved: true } : item
    )
    logMr('comment_resolve', { commentId: comment.id })
  } catch (err: unknown) {
    commentsError.value = describeApiError(err, t, 'merge-request-detail')
  }
}

async function handleUnresolve(comment: { id: string }): Promise<void> {
  try {
    await unresolveCommentThread(projectId.value, comment.id)
    comments.value = comments.value.map((item) =>
      item.id === comment.id ? { ...item, resolved: false } : item
    )
    logMr('comment_unresolve', { commentId: comment.id })
  } catch (err: unknown) {
    commentsError.value = describeApiError(err, t, 'merge-request-detail')
  }
}

onMounted(() => {
  void resolveProjectRole()
  void fetchAll()
})
</script>

<style scoped>
.mr-detail-page__content {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mr-detail-page__panel {
  min-width: 0;
}

.mr-detail-page__layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(280px, 340px);
  align-items: stretch;
  min-width: 0;
}

.mr-detail-page__main {
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.mr-detail-page__commit-list {
  display: flex;
  flex-direction: column;
}

.mr-detail-page__commit code {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface-secondary);
}

@media (max-width: 900px) {
  .mr-detail-page__layout {
    grid-template-columns: 1fr;
  }
}
</style>
