<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Comments page — full-page view with real Apollo-backed comment feed -->
<!-- Matches design/gui-tree.yaml CommentsPage -->
<template>
    <div class="comments-page" role="main" :aria-label="t('comments.page_label')">
        <div class="cm-title-col">
            <div class="cm-breadcrumbs">
                <span class="cm-crumb">{{ t('nav.workspace') }}</span>
                <ChevronRight :size="12" class="cm-crumb-sep" />
                <span class="cm-crumb">{{ t('nav.comments') }}</span>
            </div>
            <h1 class="cm-page-title">{{ t('nav.comments') }}</h1>
        </div>

        <div v-if="!hasProjectContext" class="cm-error" role="status" data-testid="comments-no-project">
            {{ t('comments.no_project_context') }}
        </div>
        <template v-else>
            <div v-if="loading" class="cm-loading">{{ t('comments.loading') }}</div>
            <div v-else-if="error" class="cm-error" role="alert">{{ t('comments.load_error', { error }) }}</div>
            <div v-else-if="mutationError" class="cm-error" role="alert">{{ t('comments.send_error', { error: mutationError }) }}</div>
            <Comments v-else :comments="commentItems" class="cm-section" />

            <div class="cm-new-comment">
                <textarea
                    v-model="newCommentText"
                    class="cm-new-comment__input"
                    :placeholder="t('comments.write_placeholder')"
                    rows="3"
                    :aria-label="t('comments.new_comment_label')"
                    :disabled="loading"
                    @keydown.enter.exact.prevent="submitComment"
                />
                <div v-if="commentError" class="validation-error" role="alert">
                    {{ commentError }}
                </div>
                <div class="cm-new-comment__footer">
                    <span class="cm-scope">
                        {{ t('comments.scope_label') }}: {{ entityScopeLabel }}
                    </span>
                    <button class="cm-new-comment__submit" :disabled="loading" @click="submitComment">
                        {{ t('comments.send') }}
                    </button>
                </div>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import {
  type CommentInfo,
  createComment as apiCreateComment,
  listComments as apiListComments
} from '@/api/comments'
import { mapApiError } from '@/api/errors'
import Comments from '@/components/organisms/Comments.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { ChevronRight } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
// Comments require an explicit project/ontology context. Never fall back to
// the legacy `default` id — without context the page explains and disables input.
const ontologyId = computed(() => {
  const raw =
    (route.params.ontologyId as string) ||
    (route.params.id as string) ||
    (route.query.ontologyId as string) ||
    (route.query.projectId as string) ||
    ''
  return raw === 'default' ? '' : raw
})
const hasProjectContext = computed(() => ontologyId.value.length > 0)
// Entity scoping: the route may carry an optional entity context (e.g.
// ?entityId=cls-42&entityType=class). When absent, comments are scoped to the
// ontology itself.
const entityId = ref<string>((route.query.entityId as string) || '')
const entityType = ref<string>((route.query.entityType as string) || 'ontology')

watch(
  ontologyId,
  (value) => {
    if (!entityId.value) entityId.value = value
  },
  { immediate: true }
)

const entityScopeLabel = computed(() => {
  if (entityType.value === 'class' && entityId.value !== ontologyId.value) {
    return t('comments.scope_class', { id: entityId.value })
  }
  return t('comments.scope_ontology')
})

// ── REST Data ────────────────────────────────────────────────────────────────────

const loading = ref(false)
const error = ref<string | null>(null)
const feedData = ref<CommentInfo[]>([])

async function fetchFeed() {
  if (!hasProjectContext.value) {
    feedData.value = []
    loading.value = false
    return
  }
  loading.value = true
  error.value = null
  try {
    const result = await apiListComments(
      ontologyId.value,
      entityId.value || ontologyId.value,
      1,
      50
    )
    feedData.value = result.comments
  } catch (e: unknown) {
    const mapped = mapApiError(e)
    error.value = mapped.message
    logUiEvent('review.action_failed', { action: 'load_comments', errorKind: mapped.code }, 'warn')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (hasProjectContext.value) void fetchFeed()
})

watch(ontologyId, () => {
  if (hasProjectContext.value) void fetchFeed()
})

// Replies (parentCommentId set) are shown with an "in reply to" prefix.
const commentItems = computed(() =>
  feedData.value.map((c) => ({
    author: c.authorName ?? c.author ?? '',
    handle: `@${c.author ?? ''}`,
    timestamp: formatRelativeTime(c.createdAt ?? ''),
    action: c.parentCommentId
      ? t('comments.reply_to', { id: String(c.parentCommentId).slice(0, 8) })
      : t('comments.commented_on_entity', { id: String(c.entityId ?? '') }),
    text: c.text ?? ''
  }))
)

const mutationError = ref<string | null>(null)
const commentError = ref<string | null>(null)
const newCommentText = ref('')

async function submitComment() {
  const text = newCommentText.value.trim()
  // Empty-input validation: inline error, no request is sent.
  if (!text) {
    commentError.value = t('comments.empty_error')
    return
  }
  if (!hasProjectContext.value) {
    commentError.value = t('comments.no_project_context')
    return
  }
  commentError.value = null
  try {
    await apiCreateComment(ontologyId.value, entityId.value || ontologyId.value, text)
    newCommentText.value = ''
    await fetchFeed()
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    mutationError.value = mapped.message || t('common.unknown_error')
    logUiEvent('review.action_failed', { action: 'submit_comment', errorKind: mapped.code }, 'warn')
  }
}

function formatRelativeTime(dateStr: string): string {
  const now = Date.now()
  const then = new Date(dateStr).getTime()
  const diffMs = now - then
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return t('comments.just_now')
  if (minutes < 60) return t('comments.time_ago_m', { n: String(minutes) })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('comments.time_ago_h', { n: String(hours) })
  const days = Math.floor(hours / 24)
  return t('comments.time_ago_d', { n: String(days) })
}

// ── Logging ─────────────────────────────────────────────────────────────────

watch(commentItems, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'comments.feed.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'comments.query.error',
        error: String(err),
        ts: new Date().toISOString()
      })
    )
  }
})
</script>

<style scoped>
.comments-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.cm-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cm-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.cm-crumb {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.cm-crumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.cm-page-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.cm-loading,
.cm-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  padding: var(--space-4);
  color: var(--text-secondary);
}

.cm-error {
  color: var(--destructive-text);
}

.cm-section {
  width: 100%;
}

.cm-new-comment {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-sm);
}

.cm-new-comment__input {
  width: 100%;
  min-height: 96px;
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  resize: vertical;
  transition: border-color var(--transition-fast);
}

.cm-new-comment__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.cm-new-comment__submit {
  align-self: flex-end;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  background: var(--primary);
  border: 1px solid var(--primary-border);
  color: var(--primary-foreground);
  border-radius: var(--radius-md);
  cursor: pointer;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  transition: background-color var(--transition-fast);
}

.cm-new-comment__submit:hover:not(:disabled) {
  background: var(--primary-hover);
}

.cm-new-comment__submit:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.cm-new-comment__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.cm-scope {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.validation-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
  padding: var(--space-1) 0;
}

.cm-new-comment__submit:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 768px) {
  .comments-page {
    padding: var(--space-4);
  }
}
</style>
