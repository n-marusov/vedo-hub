<!-- @hlv:artifact code-frontend implements spec-gui-ticket-001 -->
<!-- @ctx: Ticket detail — full ticket view with comments, close/reopen actions -->
<!-- @hlv:sec [AUTH_BOUNDARY] — users can only close/reopen their own tickets -->

<template>
  <div class="ticket-detail" v-if="ticket" aria-labelledby="ticket-detail-title">
    <!-- Header -->
    <div class="ticket-detail__header">
      <h2 id="ticket-detail-title" class="ticket-detail__title">{{ ticket.title }}</h2>
      <div class="ticket-detail__badges">
        <span class="badge" :class="`badge--${ticket.status}`">{{ statusLabel(ticket.status) }}</span>
        <span class="badge badge--priority">{{ ticket.system_priority?.toUpperCase() }}</span>
        <span class="badge badge--category">{{ catLabel(ticket.category) }}</span>
      </div>
    </div>

    <!-- Meta info -->
    <div class="ticket-detail__meta">
      <span class="ticket-detail__id">ID: {{ ticket.id }}</span>
      <time class="ticket-detail__date" :datetime="ticket.created_at">
        {{ t('tickets.detail_created', { date: formatDate(ticket.created_at) }) }}
      </time>
    </div>

    <!-- Description -->
    <div class="ticket-detail__section">
      <h3 class="ticket-detail__section-title">{{ t('tickets.detail_description') }}</h3>
      <p class="ticket-detail__description">{{ ticket.description }}</p>
    </div>

    <!-- Conditional fields -->
    <div v-if="ticket.steps_to_reproduce" class="ticket-detail__section">
      <h3 class="ticket-detail__section-title">{{ t('tickets.detail_steps') }}</h3>
      <pre class="ticket-detail__pre">{{ ticket.steps_to_reproduce }}</pre>
    </div>

    <div v-if="ticket.expected_behavior" class="ticket-detail__section">
      <h3 class="ticket-detail__section-title">{{ t('tickets.detail_expected') }}</h3>
      <p class="ticket-detail__description">{{ ticket.expected_behavior }}</p>
    </div>

    <!-- Metadata -->
    <MetadataPreview
      v-if="ticket.metadata"
      :version="ticket.metadata.vedo_version"
      :environment="ticket.metadata.environment"
      :user-agent="ticket.metadata.user_agent ?? undefined"
      :trace-id="ticket.metadata.trace_id ?? undefined"
      :page-url="ticket.metadata.page_url ?? undefined"
    />

    <!-- Comments -->
    <TicketComments
      :comments="ticket.comments || []"
      :ticket-status="ticket.status"
      @comment="onComment"
    />

    <!-- Actions -->
    <!-- @ctx: users can close their own tickets at any time -->
    <!-- @hlv atomicity — close own ticket -->
    <!-- @ctx: users can reopen their own closed tickets -->
    <!-- @hlv atomicity — reopen closed ticket -->
    <div class="ticket-detail__actions">
      <button
        v-if="ticket.status !== 'closed' && ticket.status !== 'resolved'"
        class="btn btn--ghost btn--danger"
        @click="onClose"
      >
        {{ t('tickets.detail_close') }}
      </button>
      <button
        v-if="ticket.status === 'closed'"
        class="btn btn--primary"
        @click="onReopen"
      >
        {{ t('tickets.detail_reopen') }}
      </button>
    </div>

    <!-- Confirmation dialog for close -->
    <Dialog
      :open="showCloseConfirm"
      :title="t('tickets.detail_confirm_close_title')"
      size="sm"
      :modal="true"
      @close="showCloseConfirm = false"
    >
      <p>{{ t('tickets.detail_confirm_close_text') }}</p>
      <div class="ticket-detail__dialog-actions">
        <button class="btn btn--ghost" @click="showCloseConfirm = false">{{ t('common.cancel') }}</button>
        <button class="btn btn--primary" @click="confirmClose">{{ t('tickets.detail_confirm_close') }}</button>
      </div>
    </Dialog>

    <!-- Confirmation dialog for reopen -->
    <Dialog
      :open="showReopenConfirm"
      :title="ticket?.system_priority === 'p0' ? t('tickets.detail_reopen_p0_title') : t('tickets.detail_reopen_title')"
      size="sm"
      :modal="true"
      @close="showReopenConfirm = false"
    >
      <p v-if="ticket?.system_priority === 'p0'">
        {{ t('tickets.detail_reopen_p0_text') }}
      </p>
      <p v-else>{{ t('tickets.detail_confirm_reopen_text') }}</p>
      <div class="ticket-detail__dialog-actions">
        <button class="btn btn--ghost" @click="showReopenConfirm = false">{{ t('common.cancel') }}</button>
        <button class="btn btn--primary" @click="confirmReopen">{{ t('tickets.detail_confirm_reopen') }}</button>
      </div>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'
import Dialog from '../ui-kit/Dialog.vue'
import MetadataPreview from './MetadataPreview.vue'
import TicketComments from './TicketComments.vue'

interface TicketDetailData {
  id: string
  title: string
  description: string
  status: string
  system_priority: string
  category: string
  created_at: string
  steps_to_reproduce?: string | null
  expected_behavior?: string | null
  metadata?: {
    vedo_version?: string
    environment?: string
    user_agent?: string | null
    trace_id?: string | null
    page_url?: string | null
  }
  comments?: Array<{ author: string; text: string; created_at: string }>
}

const { t } = useI18n()

const props = defineProps<{
  ticket: TicketDetailData | null
}>()

const _props = props
void _props

const emit = defineEmits<{
  close: []
  reopen: []
  comment: [text: string]
}>()

const showCloseConfirm = ref(false)
const showReopenConfirm = ref(false)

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

function statusLabel(status: string): string {
  return statusLabels.value[status] || status
}

function catLabel(category: string): string {
  return catLabels.value[category] || category
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString()
  } catch {
    return iso
  }
}

function onClose() {
  showCloseConfirm.value = true
}

function confirmClose() {
  showCloseConfirm.value = false
  emit('close')
}

function onReopen() {
  showReopenConfirm.value = true
}

function confirmReopen() {
  showReopenConfirm.value = false
  emit('reopen')
}

function onComment(text: string) {
  emit('comment', text)
}
</script>

<style scoped>
.ticket-detail { display: flex; flex-direction: column; gap: var(--space-4); }
.ticket-detail__header { display: flex; flex-direction: column; gap: var(--space-2); }
.ticket-detail__title { font-size: var(--font-size-lg); font-weight: var(--font-weight-semibold); margin: 0; }
.ticket-detail__badges { display: flex; gap: var(--space-2); }
.badge { font-family: var(--font-family-sans); font-size: var(--font-size-xs); font-weight: var(--font-weight-medium); padding: 2px var(--space-2); border-radius: var(--radius-full); border: 1px solid transparent; }
.badge--new { background: var(--status-info-bg); color: var(--info); }
.badge--in_progress { background: var(--status-warning-bg); color: var(--warning); }
.badge--resolved { background: var(--status-success-bg); color: var(--success); }
.badge--closed { background: var(--muted); color: var(--text-secondary); }
.badge--reopened { background: var(--status-warning-bg); color: var(--warning); }
.badge--priority { background: var(--status-error-bg); color: var(--destructive-text); }
.badge--category { background: var(--muted); color: var(--text-secondary); }
.ticket-detail__meta { display: flex; justify-content: space-between; font-size: var(--font-size-xs); color: var(--text-muted); }
.ticket-detail__section { display: flex; flex-direction: column; gap: var(--space-1); }
.ticket-detail__section-title { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); margin: 0; }
.ticket-detail__description { font-size: var(--font-size-sm); margin: 0; white-space: pre-wrap; }
.ticket-detail__pre { font-size: var(--font-size-sm); background: var(--surface-secondary); padding: var(--space-3); border-radius: var(--radius-md); white-space: pre-wrap; font-family: var(--font-family-mono); }
.ticket-detail__actions { display: flex; gap: var(--space-2); justify-content: flex-end; padding-top: var(--space-2); }
.ticket-detail__dialog-actions { display: flex; gap: var(--space-2); justify-content: flex-end; padding-top: var(--space-3); }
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
  transition: background-color var(--transition-fast), border-color var(--transition-fast);
}
.btn--primary { background: var(--primary); border-color: var(--primary-border); color: var(--primary-foreground); }
.btn--primary:hover:not(:disabled) { background: var(--primary-hover); }
.btn--ghost { background: transparent; color: var(--text-primary); border: 1px solid var(--border-default); }
.btn--ghost:hover:not(:disabled) { background: var(--surface-hover); }
.btn--danger { color: var(--destructive-text); border-color: var(--border-error); background: transparent; }
.btn--danger:hover:not(:disabled) { background: var(--status-error-bg); }
.btn:focus-visible { outline: 2px solid var(--border-focus); outline-offset: 2px; }
</style>
