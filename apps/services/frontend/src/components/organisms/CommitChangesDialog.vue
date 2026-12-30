<!-- @ctx: Commit changes dialog — message, diff summary, pre-commit validation, proposal branch + MR -->
<template>
  <Dialog
    :open="open"
    :title="t('commit_dialog.title')"
    :description="t('commit_dialog.description')"
    size="form"
    :modal="true"
    @close="handleClose"
  >
    <div class="commit-dialog" data-testid="commit-dialog">
      <div v-if="isProtected" class="commit-dialog__notice commit-dialog__notice--warning" role="status">
        <Lock :size="14" aria-hidden="true" />
        <span>{{ t('commit_dialog.protected_notice', { branch: branch || 'main' }) }}</span>
      </div>

      <div class="commit-dialog__summary" data-testid="commit-diff-summary">
        <span class="commit-dialog__summary-title">{{ t('commit_dialog.summary_title') }}</span>
        <span class="commit-dialog__count commit-dialog__count--added">
          +{{ summary.added }} {{ t('diff.added') }}
        </span>
        <span class="commit-dialog__count commit-dialog__count--modified">
          ~{{ summary.modified }} {{ t('diff.modified') }}
        </span>
        <span class="commit-dialog__count commit-dialog__count--removed">
          -{{ summary.removed }} {{ t('diff.removed') }}
        </span>
      </div>

      <ul v-if="displayChanges.length" class="commit-dialog__changes">
        <li v-for="(change, index) in displayChanges.slice(0, 5)" :key="index" class="commit-dialog__change">
          <span class="commit-dialog__change-type">{{ changeTypeLabel(change.type) }}</span>
          <span class="commit-dialog__change-label">{{ change.label }}</span>
        </li>
      </ul>

      <p v-if="!hasChanges" class="commit-dialog__notice" data-testid="commit-no-changes">
        {{ t('commit_dialog.no_changes') }}
      </p>

      <label class="commit-dialog__field" for="commit-message">
        <span class="commit-dialog__label">{{ t('commit_dialog.message_label') }}</span>
        <textarea
          id="commit-message"
          v-model="message"
          class="commit-dialog__textarea"
          data-testid="commit-message"
          rows="3"
          :placeholder="t('commit_dialog.message_placeholder')"
          :data-tooltip="t('editor_tooltips.commit_message')"
          :aria-invalid="Boolean(messageError)"
        />
      </label>

      <fieldset class="commit-dialog__modes">
        <legend class="commit-dialog__label">{{ t('commit_dialog.mode_label') }}</legend>
        <label class="commit-dialog__radio">
          <input
            v-model="mode"
            type="radio"
            name="commit-mode"
            value="commit"
            data-testid="commit-mode-commit"
            :data-tooltip="t('editor_tooltips.commit_mode_commit')"
            :disabled="isProtected || submitting"
          />
          <span>{{ t('commit_dialog.mode_commit') }}</span>
        </label>
        <label class="commit-dialog__radio">
          <input
            v-model="mode"
            type="radio"
            name="commit-mode"
            value="proposal"
            data-testid="commit-mode-proposal"
            :data-tooltip="t('editor_tooltips.commit_mode_proposal')"
            :disabled="submitting"
          />
          <span>{{ t('commit_dialog.mode_proposal') }}</span>
        </label>
      </fieldset>

      <template v-if="mode === 'proposal'">
        <label class="commit-dialog__field" for="commit-proposal-branch">
          <span class="commit-dialog__label">{{ t('commit_dialog.proposal_branch_label') }}</span>
          <input
            id="commit-proposal-branch"
            v-model="proposalBranch"
            class="commit-dialog__input"
            data-testid="commit-proposal-branch"
            type="text"
            :placeholder="t('commit_dialog.proposal_branch_placeholder')"
            :data-tooltip="t('editor_tooltips.commit_proposal_branch')"
            :disabled="submitting"
          />
        </label>
        <label class="commit-dialog__checkbox">
          <input
            v-model="openMr"
            type="checkbox"
            data-testid="commit-open-mr"
            :data-tooltip="t('editor_tooltips.commit_open_mr')"
            :disabled="submitting"
          />
          <span>{{ t('commit_dialog.open_mr') }}</span>
        </label>
      </template>

      <p v-if="validationWarning" class="commit-dialog__notice" role="status" data-testid="commit-validation-warning">
        {{ validationWarning }}
      </p>
      <p v-if="validationError" class="commit-dialog__error" role="alert" data-testid="commit-validation-error">
        {{ validationError }}
      </p>
      <p v-if="error" class="commit-dialog__error" role="alert" data-testid="commit-error">
        {{ error }}
      </p>
    </div>

    <template #footer>
      <GhostButton :disabled="submitting" data-testid="commit-cancel" :data-tooltip="t('editor_tooltips.dialog_cancel')" @click="handleClose">
        {{ t('common.cancel') }}
      </GhostButton>
      <PrimaryButton
        :disabled="submitDisabled"
        :loading="submitting"
        data-testid="commit-submit"
        :data-tooltip="t('editor_tooltips.commit_submit')"
        @click="submit"
      >
        {{ submitting ? t('commit_dialog.submitting') : t('commit_dialog.submit') }}
      </PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { type MergeRequestInfo, createMergeRequest } from '@/api/merge-requests'
import { runValidation } from '@/api/validation'
import { createBranch, createCommit } from '@/api/versioning'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { logUiEvent } from '@/utils/structured-logger'
import { Lock } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

export interface CommitDialogChange {
  changeType?: string
  type?: string
  entityLabel?: string
  path?: string
  field?: string
  oldValue?: unknown
  newValue?: unknown
}

const props = withDefaults(
  defineProps<{
    open: boolean
    ontologyId: string
    branch: string
    isProtected?: boolean
    dirty?: boolean
    draftChanges?: Array<{
      field: string
      oldValue: unknown
      newValue: unknown
      timestamp: number
    }>
    changes?: CommitDialogChange[]
  }>(),
  {
    isProtected: false,
    dirty: false,
    draftChanges: () => [],
    changes: () => []
  }
)

const emit = defineEmits<{
  close: []
  committed: [
    result: {
      mode: 'commit' | 'proposal'
      branch: string
      commitId?: string
      mergeRequestIid?: number
    }
  ]
}>()

const { t } = useI18n()
const { showToast } = useToast()

const message = ref('')
const messageError = ref(false)
const mode = ref<'commit' | 'proposal'>('commit')
const proposalBranch = ref('')
const openMr = ref(true)
const submitting = ref(false)
const error = ref('')
const validationError = ref('')
const validationWarning = ref('')

const hasChanges = computed(() => props.dirty || (props.draftChanges?.length ?? 0) > 0)

const displayChanges = computed(() => {
  if (props.changes?.length) {
    return props.changes.map((change) => ({
      type: normalizeType(change.changeType ?? change.type),
      label: change.entityLabel ?? change.path ?? change.field ?? t('commit_dialog.change_unknown')
    }))
  }
  return (props.draftChanges ?? []).map((change) => ({
    type: 'modified' as const,
    label: change.field
  }))
})

const summary = computed(() => {
  const counts = { added: 0, modified: 0, removed: 0 }
  for (const change of displayChanges.value) counts[change.type] += 1
  return counts
})

const submitDisabled = computed(
  () => submitting.value || !message.value.trim() || !hasChanges.value
)

function normalizeType(value?: string): 'added' | 'modified' | 'removed' {
  if (value === 'added' || value === 'removed') return value
  return 'modified'
}

function changeTypeLabel(type: 'added' | 'modified' | 'removed'): string {
  if (type === 'added') return t('diff.added')
  if (type === 'removed') return t('diff.removed')
  return t('diff.modified')
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    message.value = ''
    messageError.value = false
    error.value = ''
    validationError.value = ''
    validationWarning.value = ''
    submitting.value = false
    openMr.value = true
    proposalBranch.value = `feature/review-${props.ontologyId}`
    mode.value = props.isProtected ? 'proposal' : 'commit'
  },
  { immediate: true }
)

watch(
  () => props.isProtected,
  (protectedBranch) => {
    if (protectedBranch) mode.value = 'proposal'
  }
)

function handleClose(): void {
  if (submitting.value) return
  emit('close')
}

function validateBranchName(): boolean {
  const name = proposalBranch.value.trim()
  if (!name) {
    error.value = t('commit_dialog.branch_required')
    return false
  }
  if (name === props.branch || name === 'main') {
    error.value = t('commit_dialog.branch_invalid')
    return false
  }
  return true
}

async function validatePreCommit(): Promise<boolean> {
  try {
    const report = await runValidation(props.ontologyId, props.branch)
    const blocking = Math.max(
      report.blockingCount ?? 0,
      report.violations.filter((v) => v.severity === 'error').length
    )
    const warnings = Math.max(
      report.warningCount ?? 0,
      report.violations.filter((v) => v.severity === 'warning').length
    )
    if (blocking > 0) {
      validationError.value = t('commit_dialog.validation_blocked', {
        count: String(blocking)
      })
      return false
    }
    if (warnings > 0) {
      validationWarning.value = t('commit_dialog.validation_warning', {
        count: String(warnings)
      })
    }
    return true
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    validationError.value =
      mapped.code === 'unavailable' ? t('commit_dialog.validation_unavailable') : mapped.message
    return false
  }
}

async function submit(): Promise<void> {
  if (submitting.value) return
  error.value = ''
  messageError.value = false
  if (!message.value.trim()) {
    messageError.value = true
    return
  }
  if (!hasChanges.value) {
    error.value = t('commit_dialog.no_changes')
    return
  }
  if (props.isProtected) mode.value = 'proposal'

  submitting.value = true
  logUiEvent(
    'ui.commit-dialog',
    {
      action: 'submit',
      ontologyId: props.ontologyId,
      branch: props.branch,
      mode: mode.value
    },
    'debug'
  )

  try {
    const valid = await validatePreCommit()
    if (!valid) return

    if (mode.value === 'commit') {
      const commit = await createCommit(props.ontologyId, {
        message: message.value.trim(),
        branch: props.branch
      })
      logUiEvent(
        'ui.commit-dialog',
        {
          action: 'success',
          ontologyId: props.ontologyId,
          branch: props.branch,
          mode: 'commit',
          commitId: commit.id
        },
        'info'
      )
      showToast(t('commit_dialog.commit_success'))
      emit('committed', {
        mode: 'commit',
        branch: props.branch,
        commitId: commit.id
      })
      return
    }

    if (!validateBranchName()) return
    const branchName = proposalBranch.value.trim()
    await createBranch(props.ontologyId, {
      name: branchName,
      ref: props.branch
    })
    const commit = await createCommit(props.ontologyId, {
      message: message.value.trim(),
      branch: branchName
    })
    let mr: MergeRequestInfo | undefined
    if (openMr.value) {
      mr = await createMergeRequest(props.ontologyId, {
        sourceBranch: branchName,
        targetBranch: props.branch,
        title: message.value.trim(),
        description: `Proposal from ${props.branch}`
      })
    }
    logUiEvent(
      'ui.commit-dialog',
      {
        action: 'success',
        ontologyId: props.ontologyId,
        branch: branchName,
        mode: 'proposal',
        commitId: commit.id,
        mergeRequestIid: mr?.iid
      },
      'info'
    )
    showToast(
      mr
        ? t('commit_dialog.proposal_mr_success', { iid: String(mr.iid) })
        : t('commit_dialog.proposal_success', { branch: branchName })
    )
    emit('committed', {
      mode: 'proposal',
      branch: branchName,
      commitId: commit.id,
      mergeRequestIid: mr?.iid
    })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    error.value = mapped.code === 'unavailable' ? t('commit_dialog.unavailable') : mapped.message
    logUiEvent(
      'ui.commit-dialog',
      {
        action: 'failed',
        ontologyId: props.ontologyId,
        branch: props.branch,
        mode: mode.value,
        errorCode: mapped.code,
        domainCode: mapped.domainCode
      },
      'error'
    )
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.commit-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.commit-dialog__notice,
.commit-dialog__error {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  font-size: var(--font-size-sm);
}

.commit-dialog__notice {
  background: var(--status-info-bg);
  color: var(--foreground);
}

.commit-dialog__notice--warning {
  background: var(--status-warning-bg);
}

.commit-dialog__error {
  background: var(--status-error-bg);
  color: var(--destructive-text);
}

.commit-dialog__summary {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--font-size-xs);
}

.commit-dialog__summary-title {
  font-weight: var(--font-weight-semibold);
}

.commit-dialog__count--added {
  color: var(--status-success);
}

.commit-dialog__count--modified {
  color: var(--status-warning);
}

.commit-dialog__count--removed {
  color: var(--status-error);
}

.commit-dialog__changes {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.commit-dialog__change {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
}

.commit-dialog__change-type {
  color: var(--text-muted);
  font-family: var(--font-family-sans);
}

.commit-dialog__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.commit-dialog__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
}

.commit-dialog__input,
.commit-dialog__textarea {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.commit-dialog__textarea {
  min-height: 96px;
  padding: var(--space-3);
  line-height: var(--line-height-normal);
  resize: vertical;
}

.commit-dialog__input:focus-visible,
.commit-dialog__textarea:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.commit-dialog__modes {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  border: 0;
}

.commit-dialog__modes legend {
  width: 100%;
  margin-bottom: var(--space-1);
}

.commit-dialog__radio,
.commit-dialog__checkbox {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  color: var(--foreground);
  cursor: pointer;
}

.commit-dialog__radio input:focus-visible,
.commit-dialog__checkbox input:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
</style>
