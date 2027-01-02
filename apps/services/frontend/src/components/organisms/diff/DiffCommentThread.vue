<!-- @ctx: Inline diff comment thread — add, reply, resolve/unresolve with unavailable/error states -->
<template>
  <div class="diff-comments" data-testid="diff-comments" role="region" :aria-label="t('diff.comments_label')">
    <h4 class="diff-comments__title">{{ t('diff.comments_title') }}</h4>

    <p v-if="loading" class="diff-comments__state" role="status">{{ t('diff.comments_loading') }}</p>
    <p v-else-if="error" class="diff-comments__state diff-comments__state--error" role="alert">
      {{ error }}
    </p>

    <ul v-if="comments.length" class="diff-comments__list">
      <li
        v-for="comment in comments"
        :key="comment.id"
        class="diff-comments__item"
        :class="{ 'diff-comments__item--resolved': comment.resolved }"
        :data-testid="`diff-comment-item-${comment.id}`"
      >
        <div class="diff-comments__meta">
          <strong>{{ comment.authorName || comment.author }}</strong>
          <time :datetime="comment.createdAt">{{ formatDate(comment.createdAt) }}</time>
          <span v-if="comment.resolved" class="diff-comments__resolved">{{ t('diff.comment_resolved') }}</span>
        </div>
        <p class="diff-comments__text">{{ comment.text }}</p>
        <div class="diff-comments__actions">
          <button
            class="diff-comments__link"
            type="button"
            :data-testid="comment.resolved ? 'diff-comment-unresolve' : 'diff-comment-resolve'"
            :data-tooltip="t('editor_tooltips.diff_comment_resolve')"
            @click="toggleResolve(comment)"
          >
            {{ comment.resolved ? t('diff.unresolve') : t('diff.resolve') }}
          </button>
          <button
            class="diff-comments__link"
            type="button"
            data-testid="diff-comment-reply"
            :data-tooltip="t('editor_tooltips.diff_comment_reply')"
            @click="replyTo = comment.id"
          >
            {{ t('diff.reply') }}
          </button>
        </div>
      </li>
    </ul>
    <p v-else-if="!loading && !error" class="diff-comments__state">{{ t('diff.no_comments') }}</p>

    <div class="diff-comments__form">
      <p v-if="replyTo" class="diff-comments__replying">
        {{ t('diff.replying_to', { id: replyTo }) }}
        <button class="diff-comments__link" type="button" :data-tooltip="t('editor_tooltips.diff_comment_cancel_reply')" @click="replyTo = null">
          {{ t('common.cancel') }}
        </button>
      </p>
      <label class="diff-comments__label" for="diff-comment-input">{{ t('diff.comment_label') }}</label>
      <textarea
        id="diff-comment-input"
        v-model="newComment"
        class="diff-comments__input"
        data-testid="diff-comment-input"
        rows="2"
        :data-tooltip="t('editor_tooltips.diff_comment_input')"
        :placeholder="t('diff.comment_placeholder')"
        :disabled="disabled"
      />
      <div class="diff-comments__form-actions">
        <button
          class="diff-comments__btn"
          type="button"
          data-testid="diff-comment-add"
          :disabled="disabled || !newComment.trim()"
          :data-tooltip="t('editor_tooltips.diff_comment_add')"
          @click="submit"
        >
          {{ replyTo ? t('diff.reply') : t('diff.add_comment') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { CommentInfo } from '@/api/comments'
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    comments?: CommentInfo[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
  }>(),
  {
    comments: () => [],
    loading: false,
    error: null,
    disabled: false
  }
)

const emit = defineEmits<{
  add: [text: string]
  reply: [payload: { parentId: string; text: string }]
  resolve: [comment: CommentInfo]
  unresolve: [comment: CommentInfo]
}>()

const { t } = useI18n()
const newComment = ref('')
const replyTo = ref<string | null>(null)

function toggleResolve(comment: CommentInfo): void {
  if (comment.resolved) emit('unresolve', comment)
  else emit('resolve', comment)
}

function submit(): void {
  const text = newComment.value.trim()
  if (!text || props.disabled) return
  if (replyTo.value) {
    emit('reply', { parentId: replyTo.value, text })
    replyTo.value = null
  } else {
    emit('add', text)
  }
  newComment.value = ''
}

function formatDate(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<style scoped>
.diff-comments {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  border-top: 1px solid var(--border-default);
  padding-top: var(--space-3);
}

.diff-comments__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.diff-comments__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.diff-comments__state--error {
  color: var(--destructive-text);
}

.diff-comments__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.diff-comments__item {
  padding: var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
}

.diff-comments__item--resolved {
  border-left: 3px solid var(--status-success);
}

.diff-comments__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.diff-comments__resolved {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--status-success-bg);
  color: var(--foreground);
}

.diff-comments__text {
  margin: var(--space-1) 0;
  font-size: var(--font-size-sm);
  word-break: break-word;
}

.diff-comments__actions {
  display: flex;
  gap: var(--space-3);
}

.diff-comments__link {
  border: 0;
  padding: 0;
  background: transparent;
  color: var(--primary-text);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.diff-comments__link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.diff-comments__form {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.diff-comments__replying {
  margin: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.diff-comments__label {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.diff-comments__input {
  width: 100%;
  min-height: var(--control-height-md);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  resize: vertical;
}

.diff-comments__input:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.diff-comments__form-actions {
  display: flex;
  justify-content: flex-end;
}

.diff-comments__btn {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.diff-comments__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.diff-comments__btn:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}
</style>
