<!-- @ctx: Merge request review actions — approve, request changes, comment with role gating and decision dialog -->
<template>
  <div class="review-actions" data-testid="review-actions">
    <div class="review-actions__buttons ui-form-actions">
      <PrimaryButton
        size="sm"
        data-testid="mr-approve-button"
        :disabled="!canReview || busy || isMerged"
        @click="$emit('approve')"
      >
        {{ t('review_actions.approve') }}
      </PrimaryButton>
      <GhostButton
        size="sm"
        data-testid="mr-request-changes-button"
        :disabled="!canReview || busy || isMerged"
        @click="openDialog('request_changes')"
      >
        {{ t('review_actions.request_changes') }}
      </GhostButton>
      <GhostButton
        size="sm"
        data-testid="mr-comment-button"
        :disabled="!canReview || busy || isMerged"
        @click="openDialog('comment')"
      >
        {{ t('review_actions.comment') }}
      </GhostButton>
    </div>

    <p
      v-if="roleExplanation"
      class="ui-help review-actions__explanation"
      data-testid="mr-role-explanation"
      role="status"
    >
      {{ roleExplanation }}
    </p>

    <div
      v-if="dialogMode"
      ref="dialogRef"
      class="review-actions__dialog"
      role="dialog"
      aria-modal="false"
      data-testid="review-dialog"
      :aria-label="dialogTitle"
      tabindex="-1"
    >
      <label class="ui-label" for="review-comment-input">{{ dialogTitle }}</label>
      <textarea
        id="review-comment-input"
        v-model="commentText"
        class="ui-textarea"
        data-testid="review-comment-input"
        rows="3"
        :placeholder="t('review_actions.comment_placeholder')"
      />
      <p v-if="validationError" class="ui-error-text" role="alert">
        {{ validationError }}
      </p>
      <div class="ui-form-actions review-actions__dialog-actions">
        <GhostButton
          size="sm"
          data-testid="review-comment-cancel"
          @click="closeDialog"
        >
          {{ t('common.cancel') }}
        </GhostButton>
        <PrimaryButton
          size="sm"
          data-testid="review-comment-submit"
          :disabled="busy"
          @click="submitDialog"
        >
          {{ dialogMode === "request_changes" ? t('review_actions.submit_request_changes') : t('review_actions.submit_comment') }}
        </PrimaryButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    canReview?: boolean
    busy?: boolean
    isMerged?: boolean
    roleExplanation?: string | null
  }>(),
  { canReview: false, busy: false, isMerged: false, roleExplanation: null }
)

const emit = defineEmits<{
  approve: []
  requestChanges: [comment: string]
  comment: [comment: string]
}>()

const { t } = useI18n()
const dialogMode = ref<'request_changes' | 'comment' | null>(null)
const commentText = ref('')
const validationError = ref('')
const dialogRef = ref<HTMLElement | null>(null)

const dialogTitle = computed(() =>
  dialogMode.value === 'request_changes'
    ? t('review_actions.request_changes_title')
    : t('review_actions.comment_title')
)

function openDialog(mode: 'request_changes' | 'comment'): void {
  if (!props.canReview || props.busy || props.isMerged) return
  dialogMode.value = mode
  commentText.value = ''
  validationError.value = ''
}

function closeDialog(): void {
  dialogMode.value = null
  validationError.value = ''
}

useModalFocus(() => Boolean(dialogMode.value), {
  container: dialogRef,
  modal: false,
  onClose: closeDialog
})

function submitDialog(): void {
  const text = commentText.value.trim()
  if (!text) {
    validationError.value = t('review_actions.comment_required')
    return
  }
  if (dialogMode.value === 'request_changes') {
    emit('requestChanges', text)
  } else {
    emit('comment', text)
  }
  closeDialog()
}
</script>

<style scoped>
.review-actions {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.review-actions__buttons {
  justify-content: flex-start;
  padding-top: 0;
}

.review-actions__explanation {
  color: var(--text-secondary);
}

.review-actions__dialog {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}

.review-actions__dialog-actions {
  padding-top: 0;
}
</style>
