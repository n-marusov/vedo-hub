<!-- @ctx: Merge request timeline — comments, mentions, resolve/unresolve, add comment -->
<template>
  <section class="mr-timeline" data-testid="mr-timeline" :aria-label="t('merge_requests.timeline_label')">
    <h2 class="mr-timeline__title">{{ t('merge_requests.conversation_title') }}</h2>
    <div v-if="loading" class="mr-timeline__state" role="status" aria-busy="true">
      <span>{{ t('merge_requests.loading_comments') }}</span>
      <Skeleton :lines="3" :height="12" :width="70" />
    </div>
    <div v-else-if="error" class="mr-timeline__state mr-timeline__state--error" data-testid="mr-timeline-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="mr-timeline-retry"
        @retry="$emit('retry')"
      />
    </div>
    <CommentsThread
      v-else
      :comments="mappedComments"
      @add="$emit('add', $event)"
      @resolve="$emit('resolve', $event)"
      @unresolve="$emit('unresolve', $event)"
    />
  </section>
</template>

<script setup lang="ts">
import type { CommentInfo } from '@/api/comments'
import CommentsThread from '@/components/organisms/CommentsThread.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    comments?: CommentInfo[]
    loading?: boolean
    error?: string | null
  }>(),
  { comments: () => [], loading: false, error: null }
)

defineEmits<{
  add: [text: string]
  resolve: [comment: { id: string }]
  unresolve: [comment: { id: string }]
  retry: []
}>()

const { t } = useI18n()

const mappedComments = computed(() =>
  props.comments.map((comment) => ({
    id: comment.id,
    author: comment.authorName || comment.author,
    text: comment.text,
    created_at: comment.createdAt,
    resolved: comment.resolved
  }))
)
</script>

<style scoped>
.mr-timeline {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mr-timeline__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.mr-timeline__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.mr-timeline__state--error {
  color: var(--destructive-text);
}
</style>
