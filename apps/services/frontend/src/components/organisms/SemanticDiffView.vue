<!-- @ctx: Semantic diff view — grouped entity diff with search, filters, swap, raw toggle, viewed state -->
<template>
  <section
    class="semantic-diff"
    data-testid="semantic-diff"
    :data-mode="modeState"
    :aria-label="t('diff.view_label')"
  >
    <header class="semantic-diff__toolbar">
      <div class="semantic-diff__revisions">
        <span class="semantic-diff__ref" data-testid="diff-base-ref">
          {{ t('diff.base') }}: <code>{{ baseLabel || '—' }}</code>
        </span>
        <button
          class="semantic-diff__btn"
          type="button"
          data-testid="diff-swap"
          :aria-label="t('diff.swap')"
          :data-tooltip="t('editor_tooltips.diff_swap')"
          @click="swapRevisions"
        >
          <ArrowLeftRight :size="14" aria-hidden="true" />
          {{ t('diff.swap') }}
        </button>
        <span class="semantic-diff__ref" data-testid="diff-target-ref">
          {{ t('diff.target') }}: <code>{{ targetLabel || '—' }}</code>
        </span>
      </div>

      <div class="semantic-diff__controls">
        <label class="semantic-diff__search">
          <Search :size="14" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            data-testid="diff-search"
            :placeholder="t('diff.search_placeholder')"
            :aria-label="t('diff.search_placeholder')"
            :data-tooltip="t('editor_tooltips.diff_search')"
          />
        </label>

        <div class="semantic-diff__filter">
          <Select
            :model-value="filter"
            data-testid="diff-filter"
            hide-label
            :label="t('diff.filter_label')"
            :data-tooltip="t('editor_tooltips.diff_filter')"
            :options="[
              { value: 'all', label: t('diff.filter_all') },
              { value: 'added', label: t('diff.filter_added') },
              { value: 'removed', label: t('diff.filter_removed') },
              { value: 'modified', label: t('diff.filter_modified') },
              { value: 'conflicts', label: t('diff.filter_conflicts') },
              { value: 'errors', label: t('diff.filter_errors') }
            ]"
            @update:model-value="onFilterChange"
          />
        </div>

        <div class="semantic-diff__mode" role="group" :aria-label="t('diff.mode_label')">
          <button
            class="semantic-diff__btn"
            :class="{ 'semantic-diff__btn--active': modeState === 'semantic' }"
            type="button"
            data-testid="diff-mode-semantic"
            :aria-pressed="modeState === 'semantic'"
            :data-tooltip="t('editor_tooltips.diff_mode_semantic')"
            @click="setMode('semantic')"
          >
            {{ t('diff.mode_semantic') }}
          </button>
          <button
            class="semantic-diff__btn"
            :class="{ 'semantic-diff__btn--active': modeState === 'raw' }"
            type="button"
            data-testid="diff-mode-raw"
            :aria-pressed="modeState === 'raw'"
            :data-tooltip="t('editor_tooltips.diff_mode_raw')"
            @click="setMode('raw')"
          >
            {{ t('diff.mode_raw') }}
          </button>
        </div>

        <button
          v-if="showCreateMr"
          class="semantic-diff__btn semantic-diff__btn--primary"
          type="button"
          data-testid="diff-create-mr"
          :disabled="createMrDisabled"
          :aria-disabled="createMrDisabled"
          :title="createMrBlockedReason || undefined"
          :data-tooltip="t('editor_tooltips.diff_create_mr')"
          @click="onCreateMr"
        >
          {{ t('diff.create_mr') }}
        </button>
      </div>
    </header>

    <div v-if="loading" class="semantic-diff__state" data-testid="diff-loading" role="status">
      {{ t('diff.loading') }}
    </div>

    <div v-else-if="error" class="semantic-diff__state semantic-diff__state--error" data-testid="diff-error" role="alert">
      <span>{{ error }}</span>
      <button class="semantic-diff__btn" type="button" :data-tooltip="t('editor_tooltips.diff_retry')" @click="$emit('retry')">
        {{ t('common.retry') }}
      </button>
    </div>

    <div v-else-if="filteredChanges.length === 0" class="semantic-diff__state" data-testid="diff-empty">
      {{ t('diff.empty') }}
    </div>

    <div v-else-if="modeState === 'raw'" class="semantic-diff__raw" data-testid="diff-raw">
      <pre class="semantic-diff__raw-text">{{ rawText }}</pre>
    </div>

    <div v-else class="semantic-diff__body">
      <DiffEntityTree
        :groups="groups"
        :selected-key="selectedKey"
        @select="selectChange"
      />
      <DiffEntityDetail
        :change="selectedChange"
        :viewed="selectedChange ? isViewed(selectedChange) : false"
        :show-viewed="true"
        @toggle-viewed="toggleViewed"
      >
        <template #comments>
          <DiffCommentThread
            :comments="threadComments"
            :loading="commentsLoading"
            :error="commentsError"
            @add="handleAddComment"
            @reply="handleReply"
            @resolve="handleResolve"
            @unresolve="handleUnresolve"
          />
        </template>
      </DiffEntityDetail>
    </div>

    <footer v-if="!loading && !error" class="semantic-diff__footer">
      <span>{{ t('diff.total_changes', { count: String(filteredChanges.length) }) }}</span>
      <span v-if="viewedCount > 0" data-testid="diff-viewed-count">
        {{ t('diff.viewed_count', { count: String(viewedCount) }) }}
      </span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import {
  type CommentInfo,
  createComment,
  createMergeRequestComment,
  listComments,
  listMergeRequestComments,
  resolveCommentThread,
  unresolveCommentThread
} from '@/api/comments'
import { mapApiError } from '@/api/errors'
import DiffCommentThread from '@/components/organisms/diff/DiffCommentThread.vue'
import DiffEntityDetail from '@/components/organisms/diff/DiffEntityDetail.vue'
import DiffEntityTree from '@/components/organisms/diff/DiffEntityTree.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import type { DiffFilter, DiffGroup, DiffMode, SemanticChange } from '@/types/diff'
import { logUiEvent } from '@/utils/structured-logger'
import { ArrowLeftRight, Search } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    changes?: SemanticChange[]
    baseRef?: string
    targetRef?: string
    loading?: boolean
    error?: string | null
    mrId?: string | number | null
    compareId?: string
    showCreateMr?: boolean
    ontologyId?: string
    projectId?: string
    mergeRequestIid?: number | string | null
  }>(),
  {
    changes: () => [],
    baseRef: '',
    targetRef: '',
    loading: false,
    error: null,
    mrId: null,
    compareId: '',
    showCreateMr: true,
    ontologyId: '',
    projectId: '',
    mergeRequestIid: null
  }
)

const emit = defineEmits<{
  swap: [payload: { base: string; target: string }]
  'create-mr': []
  retry: []
}>()

const { t } = useI18n()

const createMrBlockedReason = computed(() => {
  if (!props.baseRef || !props.targetRef) return t('diff.create_mr_requires_refs')
  if (props.changes.length === 0) return t('diff.create_mr_no_changes')
  return ''
})
const createMrDisabled = computed(() => Boolean(createMrBlockedReason.value))

function onCreateMr(): void {
  if (createMrDisabled.value) {
    logUiEvent(
      'versioning.compare.create_mr.blocked',
      { reason: !props.baseRef || !props.targetRef ? 'base_target_missing' : 'no_changes' },
      'debug'
    )
    return
  }
  emit('create-mr')
}

const modeState = ref<DiffMode>('semantic')
const query = ref('')
const filter = ref<DiffFilter>('all')

function onFilterChange(value: string): void {
  filter.value = value as DiffFilter
}
const selectedKey = ref<string | null>(null)
const baseLabel = ref(props.baseRef)
const targetLabel = ref(props.targetRef)
const viewedSet = ref<Set<string>>(new Set())
const threadComments = ref<CommentInfo[]>([])
const commentsLoading = ref(false)
const commentsError = ref<string | null>(null)

const viewedStorageKey = computed(() => {
  if (props.mrId !== null && props.mrId !== undefined) {
    return `vedo-diff-viewed-mr-${props.mrId}`
  }
  return `vedo-diff-viewed-${props.compareId || `${props.baseRef}..${props.targetRef}`}`
})

watch(
  () => [props.baseRef, props.targetRef],
  ([base, target]) => {
    baseLabel.value = base
    targetLabel.value = target
  }
)

watch(
  viewedStorageKey,
  (key) => {
    try {
      const raw = localStorage.getItem(key)
      const parsed = raw ? (JSON.parse(raw) as unknown) : []
      viewedSet.value = new Set(Array.isArray(parsed) ? parsed.map(String) : [])
    } catch {
      viewedSet.value = new Set()
    }
  },
  { immediate: true }
)

const filteredChanges = computed(() => {
  const term = query.value.trim().toLowerCase()
  return props.changes.filter((change) => {
    const type = normalizeType(change.changeType)
    if (filter.value === 'added' && type !== 'added') return false
    if (filter.value === 'removed' && type !== 'removed') return false
    if (filter.value === 'modified' && type !== 'modified') return false
    if (filter.value === 'conflicts' && !change.conflict) return false
    if (filter.value === 'errors' && !change.error) return false
    if (!term) return true
    return [
      change.entityLabel,
      change.entityId,
      change.entityType,
      change.field,
      change.oldValue ?? '',
      change.newValue ?? ''
    ]
      .join(' ')
      .toLowerCase()
      .includes(term)
  })
})

const groups = computed<DiffGroup[]>(() => {
  const buckets: Record<DiffGroup['key'], SemanticChange[]> = {
    classes: [],
    properties: [],
    individuals: [],
    axioms: []
  }
  for (const change of filteredChanges.value) {
    buckets[groupKey(change.entityType)].push(change)
  }
  const labels: Record<DiffGroup['key'], string> = {
    classes: t('diff.group_classes'),
    properties: t('diff.group_properties'),
    individuals: t('diff.group_individuals'),
    axioms: t('diff.group_axioms')
  }
  return (Object.keys(buckets) as DiffGroup['key'][])
    .filter((key) => buckets[key].length > 0)
    .map((key) => ({ key, label: labels[key], changes: buckets[key] }))
})

const allVisibleChanges = computed(() => groups.value.flatMap((group) => group.changes))

const selectedChange = computed<SemanticChange | null>(() => {
  if (selectedKey.value) {
    const match = allVisibleChanges.value.find((change) => changeKey(change) === selectedKey.value)
    if (match) return match
  }
  return allVisibleChanges.value[0] ?? null
})

const viewedCount = computed(
  () => allVisibleChanges.value.filter((change) => isViewed(change)).length
)

const rawText = computed(() =>
  filteredChanges.value
    .map((change) => {
      const marker =
        normalizeType(change.changeType) === 'added'
          ? '+'
          : normalizeType(change.changeType) === 'removed'
            ? '-'
            : '~'
      return `${marker} ${change.entityType} ${change.entityLabel || change.entityId} [${change.field || 'value'}]: ${change.oldValue ?? '∅'} -> ${change.newValue ?? '∅'}`
    })
    .join('\n')
)

watch(
  groups,
  (nextGroups) => {
    if (nextGroups.length === 0) {
      selectedKey.value = null
      return
    }
    const stillVisible = nextGroups
      .flatMap((group) => group.changes)
      .some((change) => changeKey(change) === selectedKey.value)
    if (!stillVisible) {
      selectedKey.value = changeKey(nextGroups[0].changes[0])
    }
  },
  { immediate: true }
)

watch([filter, query], () => {
  logDiff('filter', { filter: filter.value, queryLength: query.value.length })
})

watch(
  () => [selectedChange.value?.entityId, props.ontologyId, props.projectId, props.mergeRequestIid],
  () => {
    void loadComments()
  },
  { immediate: true }
)

async function loadComments(): Promise<void> {
  const change = selectedChange.value
  if (!change) {
    threadComments.value = []
    return
  }
  const hasOntology = Boolean(props.ontologyId)
  const hasMergeRequest =
    Boolean(props.projectId) &&
    props.mergeRequestIid !== null &&
    props.mergeRequestIid !== undefined
  if (!hasOntology && !hasMergeRequest) {
    threadComments.value = []
    commentsError.value = null
    return
  }
  commentsLoading.value = true
  commentsError.value = null
  try {
    if (hasOntology) {
      const result = await listComments(props.ontologyId, change.entityId, 1, 50)
      threadComments.value = result.comments
    } else {
      const all = await listMergeRequestComments(
        props.projectId,
        props.mergeRequestIid as number | string
      )
      threadComments.value = all.filter(
        (comment) => !comment.entityId || comment.entityId === change.entityId
      )
    }
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable' ? t('diff.comments_unavailable') : mapped.message
    threadComments.value = []
  } finally {
    commentsLoading.value = false
  }
}

async function handleAddComment(text: string): Promise<void> {
  const change = selectedChange.value
  if (!change) return
  try {
    let created: CommentInfo
    if (props.ontologyId) {
      created = await createComment(props.ontologyId, change.entityId, text)
    } else if (
      props.projectId &&
      props.mergeRequestIid !== null &&
      props.mergeRequestIid !== undefined
    ) {
      created = await createMergeRequestComment(props.projectId, props.mergeRequestIid, text)
    } else {
      commentsError.value = t('diff.comments_unavailable')
      return
    }
    threadComments.value = [...threadComments.value, created]
    commentsError.value = null
    logDiff('comment_add', {
      entityId: change.entityId,
      commentId: created.id
    })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable' ? t('diff.comments_unavailable') : mapped.message
    logDiff('comment_error', { entityId: change.entityId, errorCode: mapped.code }, 'error')
  }
}

async function handleReply(payload: {
  parentId: string
  text: string
}): Promise<void> {
  const change = selectedChange.value
  if (!change) return
  try {
    let created: CommentInfo
    if (props.ontologyId) {
      created = await createComment(props.ontologyId, change.entityId, payload.text, {
        parentCommentId: payload.parentId
      })
    } else if (
      props.projectId &&
      props.mergeRequestIid !== null &&
      props.mergeRequestIid !== undefined
    ) {
      created = await createMergeRequestComment(
        props.projectId,
        props.mergeRequestIid,
        payload.text,
        { parentCommentId: payload.parentId }
      )
    } else {
      commentsError.value = t('diff.comments_unavailable')
      return
    }
    threadComments.value = [...threadComments.value, created]
    logDiff('comment_reply', {
      entityId: change.entityId,
      commentId: created.id
    })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable' ? t('diff.comments_unavailable') : mapped.message
  }
}

async function handleResolve(comment: CommentInfo): Promise<void> {
  const ontologyId = props.ontologyId || props.projectId
  if (!ontologyId) {
    commentsError.value = t('diff.comments_unavailable')
    return
  }
  try {
    await resolveCommentThread(ontologyId, comment.id)
    threadComments.value = threadComments.value.map((item) =>
      item.id === comment.id ? { ...item, resolved: true } : item
    )
    logDiff('comment_resolve', { commentId: comment.id })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable' ? t('diff.comments_unavailable') : mapped.message
  }
}

async function handleUnresolve(comment: CommentInfo): Promise<void> {
  const ontologyId = props.ontologyId || props.projectId
  if (!ontologyId) {
    commentsError.value = t('diff.comments_unavailable')
    return
  }
  try {
    await unresolveCommentThread(ontologyId, comment.id)
    threadComments.value = threadComments.value.map((item) =>
      item.id === comment.id ? { ...item, resolved: false } : item
    )
    logDiff('comment_unresolve', { commentId: comment.id })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    commentsError.value =
      mapped.code === 'unavailable' ? t('diff.comments_unavailable') : mapped.message
  }
}

function normalizeType(type: string): 'added' | 'removed' | 'modified' {
  if (type === 'added') return 'added'
  if (type === 'removed') return 'removed'
  return 'modified'
}

function groupKey(type: string): DiffGroup['key'] {
  const normalized = (type || '').toLowerCase()
  if (normalized.includes('propert')) return 'properties'
  if (normalized.includes('individual') || normalized.includes('instance')) return 'individuals'
  if (normalized.includes('axiom') || normalized.includes('restriction')) return 'axioms'
  if (normalized.includes('class') || normalized.includes('entity')) return 'classes'
  return 'axioms'
}

function changeKey(change: SemanticChange): string {
  return `${change.entityId}:${change.field}:${change.changeType}`
}

function selectChange(change: SemanticChange): void {
  selectedKey.value = changeKey(change)
  logDiff('select', { entityId: change.entityId })
}

function isViewed(change: SemanticChange): boolean {
  return viewedSet.value.has(change.entityId)
}

function toggleViewed(change: SemanticChange): void {
  const next = new Set(viewedSet.value)
  if (next.has(change.entityId)) next.delete(change.entityId)
  else next.add(change.entityId)
  viewedSet.value = next
  try {
    localStorage.setItem(viewedStorageKey.value, JSON.stringify([...next]))
  } catch {
    // localStorage unavailable — viewed state remains in memory
  }
  logDiff('viewed', {
    entityId: change.entityId,
    viewed: next.has(change.entityId)
  })
}

function setMode(nextMode: DiffMode): void {
  modeState.value = nextMode
  logDiff('mode', { mode: nextMode })
}

function swapRevisions(): void {
  const nextBase = targetLabel.value
  const nextTarget = baseLabel.value
  baseLabel.value = nextBase
  targetLabel.value = nextTarget
  logDiff('swap', { base: nextBase, target: nextTarget })
  emit('swap', { base: nextBase, target: nextTarget })
}

function logDiff(
  action: string,
  extra: Record<string, unknown> = {},
  level: 'debug' | 'info' | 'warn' | 'error' = 'debug'
): void {
  logUiEvent(
    'ui.semantic-diff',
    {
      action,
      baseRef: baseLabel.value,
      targetRef: targetLabel.value,
      groups: groups.value.length,
      totalChanges: filteredChanges.value.length,
      mode: modeState.value,
      ...extra
    },
    level
  )
}
</script>

<style scoped>
.semantic-diff {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-4);
}

.semantic-diff__toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.semantic-diff__revisions,
.semantic-diff__controls {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.semantic-diff__ref {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.semantic-diff__ref code {
  font-family: var(--font-family-mono);
  color: var(--foreground);
}

.semantic-diff__btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.semantic-diff__btn:hover {
  background: var(--surface-hover);
}

.semantic-diff__btn:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.semantic-diff__btn--active {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.semantic-diff__btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.semantic-diff__search,
.semantic-diff__filter {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.semantic-diff__search input {
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  outline: none;
  min-width: 180px;
}

.semantic-diff__filter select {
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.semantic-diff__mode {
  display: inline-flex;
  gap: var(--space-1);
}

.semantic-diff__body {
  display: grid;
  grid-template-columns: minmax(260px, 0.9fr) minmax(320px, 1.1fr);
  gap: var(--space-4);
  align-items: start;
}

.semantic-diff__state {
  padding: var(--space-6);
  text-align: center;
  color: var(--text-muted);
  border: 1px dashed var(--border-default);
  border-radius: var(--radius-lg);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.semantic-diff__state--error {
  color: var(--destructive-text);
  border-color: var(--border-error);
}

.semantic-diff__raw {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--surface-secondary);
  overflow: auto;
}

.semantic-diff__raw-text {
  margin: 0;
  padding: var(--space-4);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  white-space: pre-wrap;
}

.semantic-diff__footer {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

@media (max-width: 900px) {
  .semantic-diff__body {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .semantic-diff {
    padding: var(--space-2);
  }

  .semantic-diff__search input {
    min-width: 0;
    width: 140px;
  }
}
</style>
