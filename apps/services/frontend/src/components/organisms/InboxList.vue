<!-- @ctx: Inbox list — actionable notification cards with kind icons, unread state and contextual actions -->
<template>
  <div class="inbox-list" role="region" :aria-label="t('inbox.list_label')">
    <div v-if="loading" class="inbox-list__loading" role="status" aria-busy="true" aria-live="polite">
      <span class="inbox-list__state">{{ t('inbox.loading') }}</span>
      <Skeleton :lines="3" :height="16" :width="70" />
    </div>

    <div v-else-if="error" class="inbox-list__error" data-testid="inbox-error-state">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="inbox-retry"
        @retry="$emit('retry')"
      />
    </div>

    <div v-else-if="items.length === 0" class="inbox-list__empty" data-testid="inbox-empty">
      <EmptyState :title="t('inbox.empty_title')" :description="t('inbox.empty_hint')">
        <template #icon>
          <InboxIcon :size="32" />
        </template>
        <template #actions>
          <button type="button" class="inbox-list__retry" data-testid="inbox-empty-refresh" @click="$emit('retry')">
            {{ t('inbox.empty_cta') }}
          </button>
        </template>
      </EmptyState>
    </div>

    <ul v-else class="inbox-list__items">
      <li
        v-for="(item, index) in items"
        :key="item.id"
        class="inbox-item"
        :class="{
          'inbox-item--selected': index === selectedIndex,
          'inbox-item--unread': !item.read,
          'inbox-item--done': item.done
        }"
        :data-testid="`inbox-item-${item.id}`"
      >
        <button
          class="inbox-item__main"
          type="button"
          :aria-current="index === selectedIndex ? 'true' : undefined"
          @click="$emit('open', item)"
        >
          <span class="inbox-item__leading" aria-hidden="true">
            <component :is="kindIcon(item.kind)" :size="16" />
            <span v-if="!item.read" class="inbox-item__dot"></span>
          </span>

          <span class="inbox-item__content">
            <span class="inbox-item__top">
              <span class="inbox-item__kind">{{ kindLabel(item.kind) }}</span>
              <time :datetime="item.createdAt">{{ formatDate(item.createdAt) }}</time>
            </span>
            <span class="inbox-item__title">{{ item.title }}</span>
            <span class="inbox-item__subtitle">{{ item.subtitle }}</span>
            <span v-if="!item.read || item.done" class="inbox-item__meta">
              <span v-if="!item.read" class="inbox-item__badge inbox-item__badge--unread">
                {{ t('inbox.unread') }}
              </span>
              <span v-if="item.done" class="inbox-item__badge inbox-item__badge--done">
                {{ t('inbox.done') }}
              </span>
            </span>
          </span>

          <ChevronRight :size="16" class="inbox-item__chevron" aria-hidden="true" />
        </button>

        <div class="inbox-item__actions">
          <button
            class="inbox-item__action"
            type="button"
            data-testid="inbox-mark-read"
            :aria-label="t('inbox.action_mark_read_for', { title: item.title })"
            :disabled="item.read"
            @click="$emit('markRead', item)"
          >
            <Check :size="14" aria-hidden="true" />
            <span>{{ t('inbox.mark_read') }}</span>
          </button>
          <button
            class="inbox-item__action"
            type="button"
            data-testid="inbox-mark-done"
            :aria-label="t('inbox.action_mark_done_for', { title: item.title })"
            :disabled="item.done"
            @click="$emit('markDone', item)"
          >
            <CheckCheck :size="14" aria-hidden="true" />
            <span>{{ t('inbox.mark_done') }}</span>
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { InboxItem } from '@/api/inbox'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import {
  AtSign,
  Check,
  CheckCheck,
  ChevronRight,
  Clock,
  GitPullRequest,
  Inbox as InboxIcon,
  ShieldAlert,
  Undo2
} from '@lucide/vue'

withDefaults(
  defineProps<{
    items?: InboxItem[]
    selectedIndex?: number
    loading?: boolean
    error?: string | null
  }>(),
  { items: () => [], selectedIndex: 0, loading: false, error: null }
)

defineEmits<{
  open: [item: InboxItem]
  markRead: [item: InboxItem]
  markDone: [item: InboxItem]
  retry: []
}>()

const { t } = useI18n()

function kindLabel(kind: InboxItem['kind']): string {
  if (kind === 'mention') return t('inbox.kind_mention')
  if (kind === 'returned') return t('inbox.kind_returned')
  if (kind === 'failed_validation') return t('inbox.kind_failed_validation')
  if (kind === 'waiting_for_me') return t('inbox.kind_waiting_for_me')
  return t('inbox.kind_review_requested')
}

function kindIcon(kind: InboxItem['kind']) {
  if (kind === 'mention') return AtSign
  if (kind === 'returned') return Undo2
  if (kind === 'failed_validation') return ShieldAlert
  if (kind === 'waiting_for_me') return Clock
  return GitPullRequest
}

function formatDate(value: string): string {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}
</script>

<style scoped>
.inbox-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.inbox-list__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.inbox-list__loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.inbox-skeleton {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  animation: inbox-pulse 1.5s ease-in-out infinite;
}

.inbox-skeleton__icon {
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--muted);
  flex-shrink: 0;
}

.inbox-skeleton__body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.inbox-skeleton__line {
  height: 10px;
  border-radius: var(--radius-sm);
  background: var(--muted);
}

.inbox-skeleton__line--short {
  width: 32%;
}

@keyframes inbox-pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 0.8;
  }
}

.inbox-list__error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-8) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
  text-align: center;
}

.inbox-list__error-text {
  margin: 0;
}

.inbox-list__retry {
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
}

.inbox-list__retry:hover {
  background: var(--surface-hover);
  border-color: var(--primary-border);
}

.inbox-list__empty {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.inbox-list__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.inbox-item {
  display: flex;
  align-items: stretch;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.inbox-item:hover {
  border-color: var(--primary-border);
}

.inbox-item--unread {
  background: var(--inbox-unread-bg);
}

.inbox-item--selected {
  border-color: var(--primary-border);
  box-shadow: inset 3px 0 0 var(--primary);
}

.inbox-item--done {
  opacity: 0.72;
}

.inbox-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.inbox-item__main:focus-visible,
.inbox-item__action:focus-visible,
.inbox-list__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.inbox-item__leading {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--primary-text);
  flex-shrink: 0;
}

.inbox-item__dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--primary);
  box-shadow: 0 0 0 2px var(--card);
}

.inbox-item__content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.inbox-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.inbox-item__kind {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--text-muted);
}

.inbox-item__top time {
  flex-shrink: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  white-space: nowrap;
}

.inbox-item__title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.inbox-item__subtitle {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.inbox-item__meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1);
}

.inbox-item__badge {
  padding: 1px 8px;
  border-radius: var(--radius-full);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-medium);
}

.inbox-item__badge--unread {
  background: var(--primary-muted);
  color: var(--primary-text);
}

.inbox-item__badge--done {
  background: var(--status-success-bg);
  color: var(--text-primary);
}

.inbox-item__chevron {
  flex-shrink: 0;
  align-self: center;
  color: var(--text-muted);
}

.inbox-item__actions {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--space-1);
  padding: var(--space-2);
  border-left: 1px solid var(--border-subtle);
  background: var(--surface-sunken);
}

.inbox-item__action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  white-space: nowrap;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.inbox-item__action:hover:not(:disabled) {
  background: var(--surface-hover);
  border-color: var(--primary-border);
  color: var(--text-primary);
}

.inbox-item__action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 768px) {
  .inbox-item {
    flex-direction: column;
  }

  .inbox-item__actions {
    flex-direction: row;
    border-left: 0;
    border-top: 1px solid var(--border-subtle);
  }

  .inbox-item__action {
    flex: 1;
    justify-content: center;
    min-height: var(--touch-target);
  }
}

@media (prefers-reduced-motion: reduce) {
  .inbox-skeleton {
    animation: none;
  }
}
</style>
