<!-- @ctx: Inbox list — actionable notification cards with kind icons, unread state and contextual actions -->
<template>
  <div class="inbox-list" role="region" :aria-label="t('inbox.list_label')">
    <div
      v-if="loading"
      class="ui-list-state inbox-list__loading"
      role="status"
      aria-busy="true"
      aria-live="polite"
    >
      <span class="inbox-list__state">{{ t('inbox.loading') }}</span>
      <Skeleton :lines="3" :height="16" :width="70" />
    </div>

    <div v-else-if="error" class="ui-list-state inbox-list__error" data-testid="inbox-error-state">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="inbox-retry"
        @retry="$emit('retry')"
      />
    </div>

    <div v-else-if="items.length === 0" class="ui-list-state inbox-list__empty" data-testid="inbox-empty">
      <EmptyState :title="t('inbox.empty_title')" :description="t('inbox.empty_hint')">
        <template #icon>
          <InboxIcon :size="32" />
        </template>
        <template #actions>
          <GhostButton size="sm" class="inbox-list__retry" data-testid="inbox-empty-refresh" @click="$emit('retry')">
            {{ t('inbox.empty_cta') }}
          </GhostButton>
        </template>
      </EmptyState>
    </div>

    <ul v-else class="ui-list inbox-list__items">
      <li
        v-for="(item, index) in items"
        :key="item.id"
        :class="[
          'ui-list-row',
          'inbox-item',
          {
            'ui-list-row--selected': index === selectedIndex,
            'inbox-item--selected': index === selectedIndex,
            'ui-list-row--unread': !item.read,
            'inbox-item--unread': !item.read,
            'ui-list-row--done': item.done,
            'inbox-item--done': item.done
          }
        ]"
        :data-testid="`inbox-item-${item.id}`"
      >
        <button
          class="inbox-item__main"
          type="button"
          :aria-current="index === selectedIndex ? 'true' : undefined"
          @click="$emit('open', item)"
        >
          <span class="inbox-item__leading ui-list-row-icon" aria-hidden="true">
            <component :is="kindIcon(item.kind)" :size="16" />
            <span v-if="!item.read" class="inbox-item__dot"></span>
          </span>

          <span class="inbox-item__content ui-list-row-main">
            <span class="inbox-item__top ui-list-row-top">
              <span class="ui-list-row-name inbox-item__title">{{ item.title }}</span>
              <Badge :text="kindLabel(item.kind)" variant="default" />
              <Badge v-if="!item.read" :text="t('inbox.unread')" variant="info" />
              <Badge v-if="item.done" :text="t('inbox.done')" variant="success" />
            </span>
            <span class="ui-list-row-desc inbox-item__subtitle">{{ item.subtitle }}</span>
          </span>

          <time class="ui-list-row-created inbox-item__time" :datetime="item.createdAt">
            {{ formatDate(item.createdAt) }}
          </time>
        </button>

        <div class="ui-list-row-actions inbox-item__actions">
          <IconButton
            size="sm"
            data-testid="inbox-mark-read"
            :label="t('inbox.action_mark_read_for', { title: item.title })"
            :disabled="item.read"
            @click="$emit('markRead', item)"
          >
            <Check :size="15" aria-hidden="true" />
          </IconButton>
          <IconButton
            size="sm"
            data-testid="inbox-mark-done"
            :label="t('inbox.action_mark_done_for', { title: item.title })"
            :disabled="item.done"
            @click="$emit('markDone', item)"
          >
            <CheckCheck :size="15" aria-hidden="true" />
          </IconButton>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import type { InboxItem } from '@/api/inbox'
import Badge from '@/components/ui-kit/Badge.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import {
  AtSign,
  Check,
  CheckCheck,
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
  width: 100%;
}

.inbox-list__loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.inbox-list__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.inbox-item__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.inbox-item__main:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.inbox-item__leading {
  position: relative;
  background: var(--surface-sunken);
}

.inbox-item__dot {
  position: absolute;
  top: 3px;
  right: 3px;
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--primary);
  box-shadow: 0 0 0 2px var(--card);
}

.inbox-item__time {
  flex-shrink: 0;
  padding-left: var(--space-3);
}

.inbox-item__actions {
  align-self: center;
}

@media (max-width: 768px) {
  .inbox-item {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .inbox-item__main {
    flex-basis: 100%;
    flex-wrap: wrap;
  }

  .inbox-item__time {
    padding-left: 44px;
    text-align: left;
  }

  .inbox-item__actions {
    margin-left: auto;
  }
}
</style>
