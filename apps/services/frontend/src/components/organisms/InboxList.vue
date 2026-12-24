<!-- @ctx: Inbox list — filters, unread/done state, deep-link open, mark read/done, keyboard selection -->
<template>
  <div class="inbox-list" role="region" :aria-label="t('inbox.list_label')">
    <p v-if="loading" class="inbox-list__state" role="status">{{ t('inbox.loading') }}</p>
    <div v-else-if="error" class="inbox-list__state inbox-list__state--error" role="alert">
      <p class="inbox-list__error-text">{{ error }}</p>
      <button class="inbox-list__retry" type="button" data-testid="inbox-retry" @click="$emit('retry')">
        {{ t('common.retry') }}
      </button>
    </div>
    <p v-else-if="items.length === 0" class="inbox-list__state" data-testid="inbox-empty">
      {{ t('inbox.empty') }}
    </p>
    <ul v-else class="inbox-list__items">
      <li
        v-for="(item, index) in items"
        :key="item.id"
        class="inbox-item"
        :class="{
          'inbox-item--selected': index === selectedIndex,
          'inbox-item--unread': !item.read,
          'inbox-item--done': item.done,
        }"
        :data-testid="`inbox-item-${item.id}`"
      >
        <button
          class="inbox-item__main"
          type="button"
          :aria-current="index === selectedIndex ? 'true' : undefined"
          @click="$emit('open', item)"
        >
          <span class="inbox-item__kind">{{ kindLabel(item.kind) }}</span>
          <span class="inbox-item__title">{{ item.title }}</span>
          <span class="inbox-item__subtitle">{{ item.subtitle }}</span>
          <span class="inbox-item__meta">
            <span v-if="!item.read" class="inbox-item__unread">{{ t('inbox.unread') }}</span>
            <span v-if="item.done" class="inbox-item__done">{{ t('inbox.done') }}</span>
            <time :datetime="item.createdAt">{{ formatDate(item.createdAt) }}</time>
          </span>
        </button>
        <div class="inbox-item__actions">
          <button
            class="inbox-item__action"
            type="button"
            data-testid="inbox-mark-read"
            :disabled="item.read"
            @click="$emit('markRead', item)"
          >
            {{ t('inbox.mark_read') }}
          </button>
          <button
            class="inbox-item__action"
            type="button"
            data-testid="inbox-mark-done"
            :disabled="item.done"
            @click="$emit('markDone', item)"
          >
            {{ t('inbox.mark_done') }}
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { InboxItem } from '@/api/inbox'
import { useI18n } from '@/composables/useI18n'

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
  gap: var(--spacing-2);
}

.inbox-list__state {
  margin: 0;
  padding: var(--spacing-4);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  text-align: center;
}

.inbox-list__state--error {
  color: var(--destructive-text);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.inbox-list__error-text {
  margin: 0;
}

.inbox-list__retry {
  min-height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--foreground);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.inbox-list__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.inbox-list__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-2);
}

.inbox-item {
  display: flex;
  align-items: stretch;
  gap: var(--spacing-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
}

 .inbox-item--unread {
   background: var(--inbox-unread-bg);
 }

.inbox-item--unread .inbox-item__kind,
.inbox-item--unread .inbox-item__subtitle,
.inbox-item--unread .inbox-item__meta {
   color: var(--foreground);
 }

.inbox-item--selected {
  border-color: var(--primary-border);
  box-shadow: inset 3px 0 0 var(--primary);
}

.inbox-item--done {
  opacity: 0.75;
}

.inbox-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-1);
  padding: var(--spacing-3);
  border: 0;
  background: transparent;
  color: var(--foreground);
  text-align: left;
  cursor: pointer;
}

.inbox-item__main:focus-visible,
.inbox-item__action:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.inbox-item__kind {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-2xs, 10px);
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--text-secondary);
}

.inbox-item__title {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.inbox-item__subtitle {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.inbox-item__meta {
  display: flex;
  align-items: center;
  gap: var(--spacing-2);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.inbox-item__unread {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--status-info-bg);
  color: var(--foreground);
}

.inbox-item__done {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--status-success-bg);
  color: var(--foreground);
}

.inbox-item__actions {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: var(--spacing-1);
  padding: var(--spacing-2);
  border-left: 1px solid var(--border-default);
}

.inbox-item__action {
  min-height: 28px;
  padding: 0 var(--spacing-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--card);
  color: var(--foreground);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-2xs, 10px);
  cursor: pointer;
}

.inbox-item__action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

@media (max-width: 640px) {
  .inbox-item {
    flex-direction: column;
  }

  .inbox-item__actions {
    flex-direction: row;
    border-left: 0;
    border-top: 1px solid var(--border-default);
  }
}
</style>
