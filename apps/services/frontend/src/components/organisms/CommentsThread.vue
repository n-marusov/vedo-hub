<!-- CommentsThread.vue -->
<template>
  <div class="comments-thread" role="region" data-testid="comments-thread" :aria-label="t('comments.thread_label')">
    <ul class="comments-thread__list">
      <li
        v-for="comment in comments"
        :id="`comment-${comment.id}`"
        :key="comment.id"
        class="comments-thread__item"
        :class="{ 'comments-thread__item--resolved': comment.resolved }"
        :data-testid="`comment-item-${comment.id}`"
      >
        <Avatar :display-name="comment.author" size="sm" />
        <div class="comments-thread__content">
          <div class="comments-thread__meta">
            <strong>{{ comment.author }}</strong>
            <time :datetime="comment.created_at">{{ formatDate(comment.created_at) }}</time>
            <span v-if="comment.resolved" class="comments-thread__resolved">{{ t('comments.resolved') }}</span>
          </div>
          <p class="comments-thread__text">
            <template v-for="(part, index) in mentionParts(comment.text)" :key="index">
              <router-link
                v-if="part.mention"
                :to="{ path: '/dashboard/inbox', query: { filter: 'mentions' } }"
                class="comments-thread__mention"
              >{{ part.text }}</router-link>
              <template v-else>{{ part.text }}</template>
            </template>
          </p>
          <button
            v-if="comment.id"
            class="comments-thread__resolve"
            type="button"
            :data-testid="comment.resolved ? 'comment-unresolve' : 'comment-resolve'"
            @click="toggleResolve(comment)"
          >
            {{ comment.resolved ? t('comments.unresolve') : t('comments.resolve') }}
          </button>
        </div>
      </li>
    </ul>
    <div class="comments-thread__input">
      <TextInput v-model="newComment" :label="t('comments.add_comment')" :placeholder="t('comments.write_placeholder')" />
      <PrimaryButton :disabled="!newComment" @click="$emit('add', newComment)">{{ t('comments.send') }}</PrimaryButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'
import Avatar from '../ui-kit/Avatar.vue'
import PrimaryButton from '../ui-kit/PrimaryButton.vue'
import TextInput from '../ui-kit/TextInput.vue'

const { t } = useI18n()

defineProps<{
  comments: Array<{
    id: string
    author: string
    text: string
    created_at: string
    resolved?: boolean
  }>
}>()
const emit = defineEmits<{
  add: [text: string]
  resolve: [comment: { id: string }]
  unresolve: [comment: { id: string }]
}>()

function toggleResolve(comment: { id: string; resolved?: boolean }) {
  if (comment.resolved) emit('unresolve', comment)
  else emit('resolve', comment)
}

const newComment = ref('')

function formatDate(date: string): string {
  return new Date(date).toLocaleString()
}

function mentionParts(text: string): Array<{ text: string; mention: boolean }> {
  return text
    .split(/(@[\w-]+)/g)
    .filter(Boolean)
    .map((part) => ({ text: part, mention: part.startsWith('@') }))
}
</script>

<style scoped>
.comments-thread { padding: var(--space-4); }
.comments-thread__list { display: flex; flex-direction: column; gap: var(--space-4); margin-bottom: var(--space-4); }
.comments-thread__item { display: flex; gap: var(--space-3); }
.comments-thread__content { flex: 1; }
.comments-thread__meta { display: flex; gap: var(--space-2); font-size: var(--font-size-xs); color: var(--text-secondary); margin-bottom: var(--space-1); }
.comments-thread__text { font-size: var(--font-size-sm); }
.comments-thread__mention { color: var(--primary-text); text-decoration: underline; }
.comments-thread__resolved { padding: 1px var(--space-2); border-radius: var(--radius-full); background: var(--status-success-bg); color: var(--foreground); font-size: var(--font-size-xs); }
.comments-thread__item--resolved { border-left: 3px solid var(--status-success); padding-left: var(--space-2); }
.comments-thread__resolve { margin-top: var(--space-1); border: 0; background: transparent; color: var(--primary-text); font-size: var(--font-size-xs); cursor: pointer; }
.comments-thread__input { display: flex; gap: var(--space-2); }
</style>
