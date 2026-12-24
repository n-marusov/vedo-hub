<!-- @hlv:artifact code-frontend implements spec-gui-ticket-001 -->
<!-- @ctx: Ticket list — user's own manual tickets with filtering and selection -->
<!-- @hlv:sec [AUTH_BOUNDARY] — row-level security: users only see their own manual tickets -->

<template>
  <div class="ticket-list" aria-labelledby="ticket-list-title">
    <h2 id="ticket-list-title" class="ticket-list__title">{{ t('tickets.my_tickets') }}</h2>

    <!-- Filters -->
    <TicketFilters v-model="filters" />

    <!-- Loading state -->
    <div v-if="loading" class="ticket-list__loading" role="status" aria-live="polite">
      {{ t('tickets.loading') }}
    </div>

    <!-- Empty state -->
    <div v-else-if="filteredTickets.length === 0" class="ticket-list__empty">
      <p>{{ t('tickets.empty') }}</p>
      <button class="btn btn--sm btn--primary" @click="$emit('create')">{{ t('tickets.create') }}</button>
    </div>

    <!-- Ticket table -->
    <table v-else class="ticket-list__table" role="grid" :aria-label="t('tickets.list_label')">
      <thead>
        <tr>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_id') }}</th>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_title') }}</th>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_status') }}</th>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_priority') }}</th>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_category') }}</th>
          <th scope="col" class="ticket-list__th">{{ t('tickets.col_created') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="ticket in filteredTickets"
          :key="ticket.id"
          class="ticket-list__row"
          :class="{ 'ticket-list__row--selected': selectedId === ticket.id }"
          @click="onSelect(ticket)"
          tabindex="0"
          role="row"
          :aria-selected="selectedId === ticket.id"
          @keydown.enter="onSelect(ticket)"
        >
          <td class="ticket-list__cell ticket-list__cell--id">{{ shortId(ticket.id) }}</td>
          <td class="ticket-list__cell">{{ ticket.title }}</td>
          <td class="ticket-list__cell">
            <span class="badge" :class="`badge--${ticket.status}`">{{ statusLabel(ticket.status) }}</span>
          </td>
          <td class="ticket-list__cell">
            <span class="badge badge--priority">{{ ticket.system_priority?.toUpperCase() }}</span>
          </td>
          <td class="ticket-list__cell">{{ catLabel(ticket.category) }}</td>
          <td class="ticket-list__cell ticket-list__cell--date">{{ formatDate(ticket.created_at) }}</td>
        </tr>
      </tbody>
    </table>

    <!-- Pagination info -->
    <div v-if="(total || 0) > (pageSize || 20)" class="ticket-list__pagination">
      <span>{{ t('tickets.showing', { shown: String(filteredTickets.length), total: String(total ?? 0) }) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'
import TicketFilters from './TicketFilters.vue'

interface TicketListItem {
  id: string
  title: string
  status: string
  system_priority: string
  category: string
  created_at: string
}

const { t } = useI18n()

const props = defineProps<{
  tickets: TicketListItem[]
  total?: number
  loading?: boolean
  pageSize?: number
}>()

const emit = defineEmits<{
  select: [ticket: TicketListItem]
  create: []
}>()

const selectedId = ref<string | null>(null)
const filters = ref({
  status: '',
  category: '',
  dateFrom: '',
  dateTo: ''
})

const statusLabels = computed<Record<string, string>>(() => ({
  new: t('tickets.status_new'),
  in_review: t('tickets.status_in_review'),
  in_progress: t('tickets.status_in_progress'),
  resolved: t('tickets.status_resolved'),
  closed: t('tickets.status_closed'),
  reopened: t('tickets.status_reopened')
}))

const catLabels = computed<Record<string, string>>(() => ({
  bug: t('tickets.cat_bug'),
  performance: t('tickets.cat_performance'),
  question: t('tickets.cat_question'),
  feature: t('tickets.cat_feature'),
  documentation: t('tickets.cat_documentation'),
  access: t('tickets.cat_access')
}))

// @ctx: client-side filtering by status, category, date range
// @hlv atomicity — ticket list filtering consistency
const filteredTickets = computed(() => {
  let result = [...props.tickets]

  if (filters.value.status) {
    result = result.filter((t) => t.status === filters.value.status)
  }

  if (filters.value.category) {
    result = result.filter((t) => t.category === filters.value.category)
  }

  if (filters.value.dateFrom) {
    const from = new Date(filters.value.dateFrom).getTime()
    result = result.filter((t) => new Date(t.created_at).getTime() >= from)
  }

  if (filters.value.dateTo) {
    const to = new Date(filters.value.dateTo).getTime() + 86400000 // end of day
    result = result.filter((t) => new Date(t.created_at).getTime() <= to)
  }

  return result
})

function statusLabel(status: string): string {
  return statusLabels.value[status] || status
}

function catLabel(category: string): string {
  return catLabels.value[category] || category
}

function shortId(uuid: string): string {
  return uuid.slice(0, 8)
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString()
  } catch {
    return iso
  }
}

function onSelect(ticket: TicketListItem) {
  selectedId.value = ticket.id
  emit('select', ticket)
}
</script>

<style scoped>
.ticket-list { display: flex; flex-direction: column; gap: var(--space-4); }
.ticket-list__title { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); margin: 0; }
.ticket-list__loading { padding: var(--space-6); text-align: center; color: var(--text-muted); }
.ticket-list__empty { padding: var(--space-6); text-align: center; color: var(--text-muted); display: flex; flex-direction: column; align-items: center; gap: var(--space-3); }
.ticket-list__table { width: 100%; border-collapse: collapse; font-size: var(--font-size-sm); }
.ticket-list__th { text-align: left; padding: var(--space-2) var(--space-3); border-bottom: 2px solid var(--border-default); font-weight: var(--font-weight-semibold); color: var(--text-muted); font-size: var(--font-size-xs); }
.ticket-list__row { cursor: pointer; transition: background 0.15s; }
.ticket-list__row:hover { background: var(--surface-hover); }
.ticket-list__row--selected { background: var(--surface-active); }
.ticket-list__cell { padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--border-default); }
.ticket-list__cell--id { font-family: var(--font-family-mono); font-size: var(--font-size-xs); }
.ticket-list__cell--date { color: var(--text-muted); font-size: var(--font-size-xs); }
.ticket-list__pagination { font-size: var(--font-size-xs); color: var(--text-muted); text-align: center; }
.badge { font-family: var(--font-family-sans); font-size: var(--font-size-xs); font-weight: var(--font-weight-medium); padding: 2px var(--space-2); border-radius: var(--radius-full); border: 1px solid transparent; }
.badge--new { background: var(--status-info-bg); color: var(--info); }
.badge--in_progress { background: var(--status-warning-bg); color: var(--warning); }
.badge--resolved { background: var(--status-success-bg); color: var(--success); }
.badge--closed { background: var(--muted); color: var(--text-secondary); }
.badge--reopened { background: var(--status-warning-bg); color: var(--warning); }
.badge--priority { background: var(--status-error-bg); color: var(--destructive-text); }
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  border: 1px solid transparent;
  transition: background-color var(--transition-fast);
}
.btn--primary { background: var(--primary); border-color: var(--primary-border); color: var(--primary-foreground); }
.btn--primary:hover:not(:disabled) { background: var(--primary-hover); }
.btn:focus-visible { outline: 2px solid var(--border-focus); outline-offset: 2px; }
.btn--sm { min-height: var(--control-height-sm); padding: 0 var(--space-3); font-size: var(--font-size-sm); }
</style>
