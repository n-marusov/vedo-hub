<!-- @ctx: Entity History/Blame panel — commit list, semantic diff, copy IRI/permalink -->
<template>
  <section class="entity-history" data-testid="entity-history-panel" :aria-label="t('entity_history.title')">
    <header v-if="!embedded" class="entity-history__header">
      <h4 class="entity-history__title">{{ entityLabel || entityId }}</h4>
      <div class="entity-history__copy">
        <button class="entity-history__btn" type="button" data-testid="entity-copy-iri" :data-tooltip="t('editor_tooltips.entity_copy_iri')" @click="copy(entityIri || entityId, 'iri')">
          {{ t('entity_history.copy_iri') }}
        </button>
        <button class="entity-history__btn" type="button" data-testid="entity-copy-permalink" :data-tooltip="t('editor_tooltips.entity_copy_permalink')" @click="copy(permalink, 'permalink')">
          {{ t('entity_history.copy_permalink') }}
        </button>
      </div>
    </header>

    <div v-if="embedded" class="entity-history__copy entity-history__copy--embedded">
      <button class="entity-history__btn" type="button" data-testid="entity-copy-iri" :data-tooltip="t('editor_tooltips.entity_copy_iri')" @click="copy(entityIri || entityId, 'iri')">
        {{ t('entity_history.copy_iri') }}
      </button>
      <button class="entity-history__btn" type="button" data-testid="entity-copy-permalink" :data-tooltip="t('editor_tooltips.entity_copy_permalink')" @click="copy(permalink, 'permalink')">
        {{ t('entity_history.copy_permalink') }}
      </button>
    </div>

    <p v-if="copied" class="entity-history__status" role="status" data-testid="entity-history-copy-status">
      {{ copied === 'iri' ? t('entity_history.iri_copied') : t('entity_history.permalink_copied') }}
    </p>

    <div v-if="!embedded" class="entity-history__tabs" role="tablist" :aria-label="t('entity_history.tabs_label')">
      <button
        class="entity-history__tab"
        :class="{ 'entity-history__tab--active': activeTab === 'history' }"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'history'"
        data-testid="entity-history-tab"
        :data-tooltip="t('editor_tooltips.entity_history_tab')"
        @click="setTab('history')"
      >
        {{ t('entity_history.history_tab') }}
      </button>
      <button
        class="entity-history__tab"
        :class="{ 'entity-history__tab--active': activeTab === 'blame' }"
        type="button"
        role="tab"
        :aria-selected="activeTab === 'blame'"
        data-testid="entity-blame-tab"
        :data-tooltip="t('editor_tooltips.entity_blame_tab')"
        @click="setTab('blame')"
      >
        {{ t('entity_history.blame_tab') }}
      </button>
    </div>

    <p v-if="loading" class="entity-history__state" role="status">{{ t('entity_history.loading') }}</p>
    <div v-else-if="error" class="entity-history__state entity-history__state--error" role="alert">
      <span>{{ error }}</span>
      <button
        class="entity-history__btn entity-history__retry"
        type="button"
        data-testid="entity-history-retry"
        :data-tooltip="t('editor_tooltips.entity_retry')"
        @click="retryActive"
      >
        {{ t('entity_history.retry') }}
      </button>
    </div>

    <template v-else-if="activeTab === 'history'">
      <p v-if="history.length === 0" class="entity-history__state" data-testid="entity-history-empty">
        {{ t('entity_history.empty') }}
      </p>
      <ul v-else class="entity-history__commits">
        <li v-for="entry in history" :key="entry.commitId + entry.createdAt">
          <button
            class="entity-history__commit"
            :class="{ 'entity-history__commit--active': selectedCommitId === entry.commitId }"
            type="button"
            :data-testid="`entity-history-entry-${entry.commitId}`"
            :data-tooltip="t('editor_tooltips.entity_history_commit')"
            @click="selectCommit(entry)"
          >
            <code>{{ entry.commitId.slice(0, 7) }}</code>
            <span>{{ entry.message }}</span>
            <span class="entity-history__meta">{{ entry.authorName }} · {{ formatDate(entry.createdAt) }}</span>
          </button>
        </li>
      </ul>

      <div v-if="selectedCommit" class="entity-history__diff" data-testid="entity-history-diff">
        <SemanticDiffView
          :changes="selectedChanges"
          :base-ref="selectedCommit.commitId"
          :target-ref="currentRef || 'main'"
          :show-create-mr="false"
        />
      </div>
    </template>

    <template v-else>
      <p v-if="blame.length === 0" class="entity-history__state" data-testid="entity-blame-empty">
        {{ t('entity_history.blame_empty') }}
      </p>
      <ul v-else class="entity-history__blame">
        <li
          v-for="entry in blame"
          :key="entry.axiomId + entry.commitId"
          class="entity-history__blame-row"
          :data-testid="`entity-blame-row-${entry.axiomId}`"
        >
          <span class="entity-history__meta">{{ entry.authorName }} · {{ formatDate(entry.createdAt) }}</span>
          <span class="entity-history__message">{{ entry.message }}</span>
          <code>{{ entry.commitId.slice(0, 7) }}</code>
        </li>
      </ul>
    </template>
  </section>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import {
  type EntityBlameEntry,
  type EntityHistoryEntry,
  getEntityBlame,
  getEntityHistory
} from '@/api/versioning'
import SemanticDiffView from '@/components/organisms/SemanticDiffView.vue'
import { useI18n } from '@/composables/useI18n'
import type { SemanticChange } from '@/types/diff'
import { formatDateValue } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { computed, onMounted, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    ontologyId: string
    entityId: string
    entityLabel?: string
    entityIri?: string
    currentRef?: string | null
    /** Embedded in PropertyPanel: outer chrome owns the header and tabs. */
    embedded?: boolean
    tab?: 'history' | 'blame'
  }>(),
  { entityLabel: '', entityIri: '', currentRef: 'main', embedded: false, tab: 'history' }
)

const { t, locale } = useI18n()
const activeTab = ref<'history' | 'blame'>(props.tab)
const loading = ref(false)
const error = ref<string | null>(null)
const history = ref<EntityHistoryEntry[]>([])
const blame = ref<EntityBlameEntry[]>([])
const blameLoaded = ref(false)
const selectedCommitId = ref<string | null>(null)
const copied = ref<'iri' | 'permalink' | null>(null)

const permalink = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return `${origin}/project/${props.ontologyId}/workspace?ref=${encodeURIComponent(props.currentRef || 'main')}&entity=${encodeURIComponent(props.entityId)}`
})

const selectedCommit = computed(
  () => history.value.find((entry) => entry.commitId === selectedCommitId.value) ?? null
)

const selectedChanges = computed<SemanticChange[]>(() =>
  (selectedCommit.value?.changes ?? []).map((change) => ({
    ...change,
    entityId: change.entityId || props.entityId,
    entityLabel: change.entityLabel || change.entityId || props.entityId,
    entityType: change.entityType || 'entity'
  }))
)

async function loadHistory(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    history.value = await getEntityHistory(
      props.ontologyId,
      props.entityId,
      props.currentRef ?? undefined
    )
    if (!selectedCommitId.value && history.value[0]) {
      selectedCommitId.value = history.value[0].commitId
    }
    logEntity('load_history', { count: history.value.length })
  } catch (err: unknown) {
    error.value = describeApiError(err, t, 'entity-history')
    logEntity('load_history_failed', { errorCode: mapApiError(err).code }, 'error')
  } finally {
    loading.value = false
  }
}

async function loadBlame(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    blame.value = await getEntityBlame(
      props.ontologyId,
      props.entityId,
      props.currentRef ?? undefined
    )
    blameLoaded.value = true
    logEntity('load_blame', { count: blame.value.length })
  } catch (err: unknown) {
    error.value = describeApiError(err, t, 'entity-history')
    logEntity('load_blame_failed', { errorCode: mapApiError(err).code }, 'error')
  } finally {
    loading.value = false
  }
}

function retryActive(): void {
  if (activeTab.value === 'blame') void loadBlame()
  else void loadHistory()
}

function setTab(tab: 'history' | 'blame'): void {
  activeTab.value = tab
  if (tab === 'blame' && !blameLoaded.value) void loadBlame()
  else if (tab === 'history' && history.value.length === 0) void loadHistory()
}

watch(
  () => props.tab,
  (tab) => {
    activeTab.value = tab
    if (tab === 'blame' && !blameLoaded.value) void loadBlame()
    else if (tab === 'history' && history.value.length === 0) void loadHistory()
  }
)

function selectCommit(entry: EntityHistoryEntry): void {
  selectedCommitId.value = entry.commitId
  logEntity('select_commit', { commitSha: entry.commitId })
}

async function copy(value: string, kind: 'iri' | 'permalink'): Promise<void> {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = kind
    logEntity('copy', { kind })
  } catch (err: unknown) {
    error.value = mapApiError(err).message
  }
}

function formatDate(value: string): string {
  return formatDateValue(value, locale.value)
}

function logEntity(
  action: string,
  extra: Record<string, unknown> = {},
  level: 'debug' | 'info' | 'error' = 'debug'
): void {
  logUiEvent(
    'ui.entity-history',
    {
      action,
      entityId: props.entityId,
      ref: props.currentRef,
      ...extra
    },
    level
  )
}

onMounted(() => {
  if (activeTab.value === 'blame') void loadBlame()
  else void loadHistory()
})
</script>

<style scoped>
.entity-history {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.entity-history__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.entity-history__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.entity-history__copy {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.entity-history__copy--embedded {
  justify-content: flex-end;
}

.entity-history__btn,
.entity-history__tab {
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

.entity-history__btn:focus-visible,
.entity-history__tab:focus-visible,
.entity-history__commit:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.entity-history__status {
  margin: 0;
  color: var(--status-success);
  font-size: var(--font-size-xs);
}

.entity-history__tabs {
  display: flex;
  gap: var(--space-1);
}

.entity-history__tab--active {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.entity-history__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.entity-history__state--error {
  color: var(--destructive-text);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.entity-history__retry {
  min-height: var(--target-min-size);
  font-size: var(--font-size-xs);
}

.entity-history__commits,
.entity-history__blame {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.entity-history__commit {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  padding: var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--foreground);
  text-align: left;
  cursor: pointer;
}

.entity-history__commit--active {
  border-color: var(--primary-border);
  background: var(--surface-raised);
}

.entity-history__meta {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.entity-history__blame-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
}

.entity-history__message {
  font-size: var(--font-size-xs);
}
</style>
