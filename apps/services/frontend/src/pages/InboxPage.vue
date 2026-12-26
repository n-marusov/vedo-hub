<!-- @ctx: Inbox page — unified page header, explained filters with counters, keyboard hints and action list -->
<template>
  <PageShell class="inbox-page" data-testid="inbox-page" :aria-label="t('inbox.page_label')">
    <PageHeader
      :icon="InboxIcon"
      :title="t('inbox.title')"
      :hint="t('inbox.description')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('inbox.title') }
      ]"
    >
      <template #actions>
        <span class="inbox-page__counter" aria-live="polite" data-testid="inbox-unread-count">
          {{ t('inbox.unread_count', { count: String(counters.unread) }) }}
        </span>
        <button
          class="inbox-page__refresh"
          type="button"
          :disabled="loading"
          @click="retryLoad"
        >
          <RefreshCw :size="14" aria-hidden="true" />
          {{ t('inbox.refresh') }}
        </button>
      </template>
    </PageHeader>

    <section class="inbox-filters" :aria-label="t('inbox.filters_label')">
      <div class="inbox-filters__tabs" role="tablist" :aria-label="t('inbox.filters_label')">
        <button
          v-for="filter in filters"
          :key="filter.value"
          class="inbox-filter"
          :class="{ 'inbox-filter--active': activeFilter === filter.value }"
          type="button"
          role="tab"
          :aria-selected="activeFilter === filter.value"
          :data-testid="`inbox-filter-${filter.value}`"
          @click="setFilter(filter.value)"
        >
          <component :is="filter.icon" :size="14" aria-hidden="true" />
          <span>{{ filter.label }}</span>
          <span v-if="filterCount(filter.value) !== null" class="inbox-filter__count">
            {{ filterCount(filter.value) }}
          </span>
        </button>
      </div>
      <div class="inbox-filters__meta">
        <p class="inbox-page__result-count" aria-live="polite" data-testid="inbox-result-count">
          {{ t('inbox.result_count', { count: String(items.length) }) }}
        </p>
        <p class="inbox-page__hint">{{ t('inbox.keyboard_hint') }}</p>
      </div>
    </section>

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
  </PageShell>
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
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import InboxList from '@/components/organisms/InboxList.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import {
  AtSign,
  Clock,
  GitPullRequest,
  Inbox as InboxIcon,
  RefreshCw,
  ShieldAlert,
  Undo2
} from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const filters = computed(() => [
  { value: 'all' as const, label: t('inbox.filter_all'), icon: InboxIcon },
  {
    value: 'review_requested' as const,
    label: t('inbox.filter_review_requested'),
    icon: GitPullRequest
  },
  { value: 'mentions' as const, label: t('inbox.filter_mentions'), icon: AtSign },
  { value: 'returned' as const, label: t('inbox.filter_returned'), icon: Undo2 },
  {
    value: 'failed_validation' as const,
    label: t('inbox.filter_failed_validation'),
    icon: ShieldAlert
  },
  { value: 'waiting_for_me' as const, label: t('inbox.filter_waiting_for_me'), icon: Clock }
])

const counterKeys: Record<Exclude<InboxFilter, 'all'>, keyof InboxCounters> = {
  review_requested: 'reviewRequested',
  mentions: 'mentions',
  returned: 'returned',
  failed_validation: 'failedValidation',
  waiting_for_me: 'waitingForMe'
}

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

function filterCount(filter: InboxFilter): number | null {
  if (filter === 'all') return null
  return counters.value[counterKeys[filter]]
}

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
    error.value =
      mapped.code === 'unavailable' ? t('inbox.unavailable') : describeApiError(err, t, 'inbox')
    items.value = []
    logUiEvent(
      'ui.inbox',
      {
        action: 'load_failed',
        filter: activeFilter.value,
        errorCode: mapped.code
      },
      'debug'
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
    error.value = describeApiError(err, t, 'inbox')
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
    error.value = describeApiError(err, t, 'inbox')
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
.inbox-page__counter {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  background: var(--surface-sunken);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.inbox-page__refresh {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.inbox-page__refresh:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: var(--primary-border);
}

.inbox-page__refresh:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.inbox-filters {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-sm);
}

.inbox-filters__tabs {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.inbox-filter {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.inbox-filter:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.inbox-filter--active {
  border-color: var(--primary-border);
  background: var(--primary-muted);
  color: var(--primary-text);
}

.inbox-filter__count {
  min-width: 20px;
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--surface-sunken);
  color: var(--text-secondary);
  font-size: var(--font-size-3xs);
  font-variant-numeric: tabular-nums;
  text-align: center;
}

.inbox-filter--active .inbox-filter__count {
  background: var(--primary);
  color: var(--primary-foreground);
}

.inbox-filters__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding-top: var(--space-2);
  border-top: 1px solid var(--border-subtle);
}

.inbox-page__result-count,
.inbox-page__hint {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

@media (max-width: 640px) {
  .inbox-page__counter,
  .inbox-page__refresh {
    min-height: var(--touch-target);
  }
}
</style>
