<!-- @ctx: Inbox page — filters, counters, mark read/done, deep links, j/k/Enter keyboard -->
<template>
  <div class="inbox-page" data-testid="inbox-page" role="main" :aria-label="t('inbox.page_label')">
    <header class="inbox-page__header">
      <div>
        <h1 class="inbox-page__title">{{ t('inbox.title') }}</h1>
        <p class="inbox-page__hint">{{ t('inbox.keyboard_hint') }}</p>
      </div>
      <span class="inbox-page__counter" aria-live="polite" data-testid="inbox-unread-count">
        {{ t('inbox.unread_count', { count: String(counters.unread) }) }}
      </span>
    </header>

    <div class="inbox-page__filters" role="tablist" :aria-label="t('inbox.filters_label')">
      <button
        v-for="filter in filters"
        :key="filter.value"
        class="inbox-page__filter"
        :class="{ 'inbox-page__filter--active': activeFilter === filter.value }"
        type="button"
        role="tab"
        :aria-selected="activeFilter === filter.value"
        :data-testid="`inbox-filter-${filter.value}`"
        @click="setFilter(filter.value)"
      >
        {{ filter.label }}
      </button>
    </div>

    <p class="inbox-page__result-count" aria-live="polite" data-testid="inbox-result-count">
      {{ t('inbox.result_count', { count: String(items.length) }) }}
    </p>

    <InboxList
      :items="items"
      :selected-index="selectedIndex"
      :loading="loading"
      :error="error"
      @open="openItem"
      @mark-read="markRead"
      @mark-done="markDone"
      @retry="retryLoad"
    />
  </div>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import {
  type InboxCounters,
  type InboxFilter,
  type InboxItem,
  getInboxCounters,
  listInbox,
  markInboxDone,
  markInboxRead
} from '@/api/inbox'
import InboxList from '@/components/organisms/InboxList.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const filters = computed(() => [
  { value: 'all' as const, label: t('inbox.filter_all') },
  {
    value: 'review_requested' as const,
    label: t('inbox.filter_review_requested')
  },
  { value: 'mentions' as const, label: t('inbox.filter_mentions') },
  { value: 'returned' as const, label: t('inbox.filter_returned') },
  {
    value: 'failed_validation' as const,
    label: t('inbox.filter_failed_validation')
  },
  { value: 'waiting_for_me' as const, label: t('inbox.filter_waiting_for_me') }
])

const activeFilter = ref<InboxFilter>(
  typeof route.query.filter === 'string' ? (route.query.filter as InboxFilter) : 'all'
)
const loading = ref(false)
const error = ref<string | null>(null)
const items = ref<InboxItem[]>([])
const selectedIndex = ref(0)
const counters = ref<InboxCounters>({
  unread: 0,
  reviewRequested: 0,
  mentions: 0,
  returned: 0,
  failedValidation: 0,
  waitingForMe: 0
})

async function fetchCounters(): Promise<void> {
  try {
    counters.value = await getInboxCounters()
  } catch {
    // Keep last known counters; list still renders.
  }
}

async function fetchItems(): Promise<void> {
  loading.value = true
  error.value = null
  try {
    items.value = await listInbox({ filter: activeFilter.value })
    selectedIndex.value = 0
    logUiEvent(
      'ui.inbox',
      {
        action: 'load',
        filter: activeFilter.value,
        count: items.value.length
      },
      'debug'
    )
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    error.value = mapped.code === 'unavailable' ? t('inbox.unavailable') : mapped.message
    items.value = []
    logUiEvent(
      'ui.inbox',
      {
        action: 'load_failed',
        filter: activeFilter.value,
        errorCode: mapped.code
      },
      'error'
    )
  } finally {
    loading.value = false
  }
}

function retryLoad(): void {
  logUiEvent('ui.inbox', { action: 'retry', filter: activeFilter.value }, 'debug')
  void fetchItems()
  void fetchCounters()
}

function setFilter(filter: InboxFilter): void {
  activeFilter.value = filter
  void router.replace({
    query: { ...route.query, filter: filter === 'all' ? undefined : filter }
  })
  void fetchItems()
}

function deepLink(item: InboxItem): string {
  if (item.deepLink) return item.deepLink
  if (item.projectId && item.mergeRequestIid !== undefined) {
    const base = `/project/${item.projectId}/merge_requests/${item.mergeRequestIid}`
    return item.commentId ? `${base}#comment-${item.commentId}` : base
  }
  if (item.projectId && item.checkId) {
    return `/project/${item.projectId}/validation`
  }
  return '/dashboard/inbox'
}

function openItem(item: InboxItem): void {
  if (!item.read) void markRead(item)
  logUiEvent('ui.inbox', { action: 'open', filter: activeFilter.value, itemId: item.id }, 'info')
  void router.push(deepLink(item))
}

async function markRead(item: InboxItem): Promise<void> {
  try {
    const updated = await markInboxRead(item.id)
    items.value = items.value.map((current) =>
      current.id === item.id ? { ...current, ...updated, read: true } : current
    )
    if (counters.value.unread > 0) counters.value.unread -= 1
    logUiEvent('ui.inbox', { action: 'mark_read', itemId: item.id }, 'info')
  } catch (err: unknown) {
    error.value = mapApiError(err).message
  }
}

async function markDone(item: InboxItem): Promise<void> {
  try {
    const updated = await markInboxDone(item.id)
    items.value = items.value.map((current) =>
      current.id === item.id ? { ...current, ...updated, done: true } : current
    )
    logUiEvent('ui.inbox', { action: 'mark_done', itemId: item.id }, 'info')
  } catch (err: unknown) {
    error.value = mapApiError(err).message
  }
}

function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  if (
    target &&
    (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
  ) {
    return
  }
  if (event.key === 'j') {
    event.preventDefault()
    selectedIndex.value = Math.min(items.value.length - 1, selectedIndex.value + 1)
  } else if (event.key === 'k') {
    event.preventDefault()
    selectedIndex.value = Math.max(0, selectedIndex.value - 1)
  } else if (event.key === 'Enter') {
    const item = items.value[selectedIndex.value]
    if (item) {
      event.preventDefault()
      openItem(item)
    }
  }
}

onMounted(() => {
  document.addEventListener('keydown', onKeydown)
  void fetchItems()
  void fetchCounters()
})

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.inbox-page {
  padding: var(--spacing-4) var(--spacing-6);
  display: flex;
  flex-direction: column;
  gap: var(--spacing-3);
}

.inbox-page__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--spacing-3);
  flex-wrap: wrap;
}

.inbox-page__title {
  margin: 0;
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
}

.inbox-page__hint {
  margin: var(--spacing-1) 0 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.inbox-page__counter {
  padding: var(--spacing-1) var(--spacing-3);
  border-radius: var(--radius-full);
  background: var(--muted);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
}

.inbox-page__filters {
  display: flex;
  gap: var(--spacing-1);
  flex-wrap: wrap;
}

.inbox-page__filter {
  min-height: 32px;
  padding: 0 var(--spacing-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.inbox-page__filter--active {
  border-color: var(--primary-border);
  background: var(--surface-raised);
  color: var(--primary-text);
}

.inbox-page__filter:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.inbox-page__result-count {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

@media (max-width: 640px) {
  .inbox-page {
    padding: var(--spacing-3);
  }
}
</style>
