<!-- CommentsThread.vue -->
<template>
  <div class="comments-thread" role="region" data-testid="comments-thread" :aria-label="t('comments.thread_label')">
    <ul class="ui-list comments-thread__list">
      <li
        v-for="comment in comments"
        :id="`comment-${comment.id}`"
        :key="comment.id"
        class="ui-list-row comments-thread__item"
        :class="{ 'comments-thread__item--resolved': comment.resolved }"
        :data-testid="`comment-item-${comment.id}`"
      >
        <Avatar :display-name="comment.author" size="sm" />
        <div class="ui-list-row-main comments-thread__content">
          <div class="ui-list-row-top comments-thread__meta">
            <span class="ui-list-row-name comments-thread__author">{{ comment.author }}</span>
            <time class="comments-thread__time" :datetime="comment.created_at">{{ formatDate(comment.created_at) }}</time>
            <Badge v-if="comment.resolved" :text="t('comments.resolved')" variant="success" />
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
          <GhostButton
            v-if="comment.id"
            size="sm"
            class="comments-thread__resolve"
            :data-testid="comment.resolved ? 'comment-unresolve' : 'comment-resolve'"
            @click="toggleResolve(comment)"
          >
            {{ comment.resolved ? t('comments.unresolve') : t('comments.resolve') }}
          </GhostButton>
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
import Badge from '../ui-kit/Badge.vue'
import GhostButton from '../ui-kit/GhostButton.vue'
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
.comments-thread {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.comments-thread__list {
  display: flex;
  flex-direction: column;
}

.comments-thread__item {
  align-items: flex-start;
}

.comments-thread__item--resolved {
  background: color-mix(in srgb, var(--status-success-bg) 28%, var(--card));
}

.comments-thread__meta {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.comments-thread__author {
  white-space: nowrap;
}

.comments-thread__time {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.comments-thread__text {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  line-height: var(--line-height-normal);
}

.comments-thread__mention {
  color: var(--primary-text);
  text-decoration: underline;
}

.comments-thread__resolve {
  align-self: flex-start;
  margin-top: var(--space-1);
}

.comments-thread__input {
  display: flex;
  align-items: flex-end;
  gap: var(--space-2);
  padding: var(--space-4);
  border-top: 1px solid var(--border-subtle);
}

.comments-thread__input :deep(.input-group) {
  flex: 1;
  min-width: 0;
}

@media (max-width: 640px) {
  .comments-thread__input {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
