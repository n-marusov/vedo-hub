<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Comments page — full-page view with real Apollo-backed comment feed -->
<!-- Matches design/gui-tree.yaml CommentsPage -->
<template>
    <PageShell class="comments-page" :aria-label="t('comments.page_label')">
        <PageHeader
            :icon="MessageSquare"
            title-class="cm-page-title"
            :title="t('nav.comments')"
            :hint="t('comments.page_hint')"
            :breadcrumbs="[
                { label: t('nav.workspace'), to: '/dashboard/home' },
                { label: t('nav.comments') }
            ]"
        />

        <Panel v-if="!hasProjectContext" class="cm-section" flush>
            <div class="ui-list-state cm-error" role="status" data-testid="comments-no-project">
                {{ t('comments.no_project_context') }}
            </div>
        </Panel>
        <template v-else>
            <Panel v-if="loading" class="cm-section" flush>
                <div class="ui-list-state cm-loading" role="status" aria-busy="true" data-testid="comments-loading">
                    <span>{{ t('comments.loading') }}</span>
                    <Skeleton :lines="3" :height="12" :width="70" />
                </div>
            </Panel>
            <Panel v-else-if="error" class="cm-section" flush>
                <div class="ui-list-state cm-error" data-testid="comments-error">
                    <ErrorState
                        :title="t('common.load_error')"
                        :message="error"
                        :retry-label="t('common.retry')"
                        retry-testid="comments-retry"
                        @retry="fetchFeed"
                    />
                </div>
            </Panel>
            <Panel v-else-if="mutationError" class="cm-section" flush>
                <div class="ui-list-state cm-error" role="alert">
                    {{ t('comments.send_error', { error: mutationError }) }}
                </div>
            </Panel>
            <Panel v-else-if="commentItems.length === 0" class="cm-section" flush>
                <div class="ui-list-state cm-empty" data-testid="comments-empty">
                    <EmptyState :title="t('comments.empty_title')" :description="t('comments.empty_hint')">
                        <template #actions>
                            <PrimaryButton
                                class="cm-empty__cta"
                                data-testid="comments-empty-cta"
                                :data-tooltip="t('ui_tooltips.comments_empty_cta')"
                                @click="focusCommentInput"
                            >
                                {{ t('comments.empty_cta') }}
                            </PrimaryButton>
                        </template>
                    </EmptyState>
                </div>
            </Panel>
            <Panel v-else class="cm-section" flush>
                <Comments :comments="commentItems" />
            </Panel>

            <Panel class="cm-new-comment">
                <div class="cm-new-comment__body">
                    <textarea
                        ref="commentInput"
                        v-model="newCommentText"
                        class="cm-new-comment__input ui-textarea"
                        :placeholder="t('comments.write_placeholder')"
                        rows="3"
                        :aria-label="t('comments.new_comment_label')"
                        :data-tooltip="t('ui_tooltips.comments_input')"
                        :disabled="loading"
                        @keydown.enter.exact.prevent="submitComment"
                    />
                    <div v-if="commentError" class="validation-error ui-error-text" role="alert">
                        {{ commentError }}
                    </div>
                    <div class="cm-new-comment__footer">
                        <span class="cm-scope">
                            {{ t('comments.scope_label') }}: {{ entityScopeLabel }}
                        </span>
                        <PrimaryButton
                            class="cm-new-comment__submit"
                            :loading="loading"
                            :data-tooltip="t('ui_tooltips.comments_send')"
                            @click="submitComment"
                        >
                            {{ t('comments.send') }}
                        </PrimaryButton>
                    </div>
                </div>
            </Panel>
        </template>
    </PageShell>
</template>

<script setup lang="ts">
import {
  type CommentInfo,
  createComment as apiCreateComment,
  createProjectComment as apiCreateProjectComment,
  listComments as apiListComments,
  listProjectComments as apiListProjectComments
} from '@/api/comments'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import Comments from '@/components/organisms/Comments.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { MessageSquare } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
// Comments require an explicit project/ontology context. Never fall back to
// the legacy `default` id — without context the page explains and disables input.
const explicitOntologyId = computed(() => {
  const raw =
    (route.params.ontologyId as string) ||
    (route.params.id as string) ||
    (route.query.ontologyId as string) ||
    ''
  return raw === 'default' ? '' : raw
})
const explicitProjectId = computed(() => {
  const raw = (route.params.projectId as string) || (route.query.projectId as string) || ''
  return raw === 'default' ? '' : raw
})
// Prefer an explicit ontology id; fall back to a project id, which the API
// Gateway resolves to the paired canonical ontology id.
const ontologyId = computed(() => explicitOntologyId.value || explicitProjectId.value)
const useProjectScope = computed(
  () => explicitOntologyId.value.length === 0 && explicitProjectId.value.length > 0
)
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
    const scopeEntityId = entityId.value || ontologyId.value
    const result = useProjectScope.value
      ? await apiListProjectComments(ontologyId.value, scopeEntityId, 1, 50)
      : await apiListComments(ontologyId.value, scopeEntityId, 1, 50)
    feedData.value = result.comments
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'comments')
    logUiEvent(
      'review.action_failed',
      { action: 'load_comments', errorCode: errorCodeOf(e) },
      'debug'
    )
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
const commentInput = ref<HTMLTextAreaElement | null>(null)

function focusCommentInput(): void {
  commentInput.value?.focus()
}

async function submitComment() {
  const text = newCommentText.value.trim()
  mutationError.value = null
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
    const scopeEntityId = entityId.value || ontologyId.value
    if (useProjectScope.value) {
      await apiCreateProjectComment(ontologyId.value, scopeEntityId, text)
    } else {
      await apiCreateComment(ontologyId.value, scopeEntityId, text)
    }
    newCommentText.value = ''
    await fetchFeed()
  } catch (err: unknown) {
    mutationError.value = describeApiError(err, t, 'comments')
    logUiEvent(
      'review.action_failed',
      { action: 'submit_comment', errorCode: errorCodeOf(err) },
      'debug'
    )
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
    logUiEvent('comments.query.error', { page: 'comments' }, 'debug')
  }
})
</script>

<style scoped>
.cm-loading,
.cm-error,
.cm-empty {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.cm-error {
  color: var(--destructive-text);
}

.cm-section {
  width: 100%;
}

.cm-new-comment__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.cm-new-comment__submit {
  align-self: flex-end;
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
  padding: var(--space-1) 0;
}
</style>
