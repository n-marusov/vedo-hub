<!-- @ctx: Merge request review actions — approve, request changes, comment with role gating and decision dialog -->
<template>
  <div class="review-actions" data-testid="review-actions">
    <div class="review-actions__buttons">
      <button
        class="review-actions__btn review-actions__btn--primary"
        type="button"
        data-testid="mr-approve-button"
        :disabled="!canReview || busy || isMerged"
        @click="$emit('approve')"
      >
        {{ t('review_actions.approve') }}
      </button>
      <button
        class="review-actions__btn"
        type="button"
        data-testid="mr-request-changes-button"
        :disabled="!canReview || busy || isMerged"
        @click="openDialog('request_changes')"
      >
        {{ t('review_actions.request_changes') }}
      </button>
      <button
        class="review-actions__btn"
        type="button"
        data-testid="mr-comment-button"
        :disabled="!canReview || busy || isMerged"
        @click="openDialog('comment')"
      >
        {{ t('review_actions.comment') }}
      </button>
    </div>

    <p
      v-if="roleExplanation"
      class="review-actions__explanation"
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
      <label class="review-actions__label" for="review-comment-input">{{ dialogTitle }}</label>
      <textarea
        id="review-comment-input"
        v-model="commentText"
        class="review-actions__input"
        data-testid="review-comment-input"
        rows="3"
        :placeholder="t('review_actions.comment_placeholder')"
      />
      <p v-if="validationError" class="review-actions__error" role="alert">
        {{ validationError }}
      </p>
      <div class="review-actions__dialog-actions">
        <button
          class="review-actions__btn"
          type="button"
          data-testid="review-comment-cancel"
          @click="closeDialog"
        >
          {{ t('common.cancel') }}
        </button>
        <button
          class="review-actions__btn review-actions__btn--primary"
          type="button"
          data-testid="review-comment-submit"
          :disabled="busy"
          @click="submitDialog"
        >
          {{ dialogMode === "request_changes" ? t('review_actions.submit_request_changes') : t('review_actions.submit_comment') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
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
}

.review-actions__buttons {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.review-actions__btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.review-actions__btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.review-actions__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.review-actions__btn:focus-visible,
.review-actions__input:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.review-actions__explanation {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.review-actions__dialog {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
}

.review-actions__label {
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.review-actions__input {
  width: 100%;
  padding: var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--background);
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  resize: vertical;
}

.review-actions__error {
  margin: 0;
  color: var(--destructive-text);
  font-size: var(--font-size-xs);
}

.review-actions__dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
