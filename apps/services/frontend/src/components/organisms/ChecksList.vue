<!-- @ctx: MR checks list — pass/fail/warn icon+text, counts, rerun, history, aria-live -->
<template>
  <section class="checks-list" data-testid="checks-list" :aria-label="t('checks.title')">
    <div class="checks-list__header">
      <h2 class="checks-list__title">{{ t('checks.title') }}</h2>
      <button
        class="checks-list__btn"
        type="button"
        data-testid="mr-rerun-checks"
        :disabled="busy || loading"
        @click="$emit('rerun')"
      >
        {{ busy ? t('checks.rerunning') : t('checks.rerun') }}
      </button>
    </div>

    <div v-if="loading" class="checks-list__state" role="status" aria-busy="true">
      <span>{{ t('checks.loading') }}</span>
      <Skeleton :lines="2" :height="12" :width="60" />
    </div>
    <div v-else-if="error" class="checks-list__state checks-list__state--error" data-testid="checks-error-state">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="checks-retry"
        @retry="$emit('rerun')"
      />
    </div>

    <template v-else>
      <div class="checks-list__summary" aria-live="polite" data-testid="checks-summary">
        <span class="checks-list__count checks-list__count--passed">
          <CheckCircle2 :size="14" aria-hidden="true" />
          {{ t('checks.passed_count', { count: String(counts.passed) }) }}
        </span>
        <span class="checks-list__count checks-list__count--failed">
          <XCircle :size="14" aria-hidden="true" />
          {{ t('checks.failed_count', { count: String(counts.failed) }) }}
        </span>
        <span class="checks-list__count checks-list__count--warning">
          <AlertTriangle :size="14" aria-hidden="true" />
          {{ t('checks.warning_count', { count: String(counts.warning) }) }}
        </span>
      </div>

      <p v-if="blockingCount > 0" class="checks-list__blocked" role="status" data-testid="checks-blocking-note">
        {{ t('checks.blocking_note', { count: String(blockingCount) }) }}
      </p>
      <p v-else-if="counts.warning > 0" class="checks-list__note" role="status" data-testid="checks-warning-note">
        {{ t('checks.warnings_do_not_block') }}
      </p>

      <p v-if="checks.length === 0" class="checks-list__state" data-testid="checks-empty">
        {{ t('checks.empty') }}
      </p>
      <ul v-else class="checks-list__items">
        <li
          v-for="check in checks"
          :key="check.id"
          class="checks-list__item"
          :data-testid="`mr-check-${check.id}`"
        >
          <component :is="statusIcon(check.status)" :size="16" :class="`checks-list__icon--${check.status}`" aria-hidden="true" />
          <div class="checks-list__body">
            <div class="checks-list__item-head">
              <span class="checks-list__name">{{ check.name }}</span>
              <span class="checks-list__status">{{ statusLabel(check.status) }}</span>
              <span v-if="check.blocking" class="checks-list__blocking">{{ t('checks.blocking') }}</span>
            </div>
            <p v-if="check.message" class="checks-list__message">{{ check.message }}</p>
            <router-link
              v-if="detailsTarget(check)"
              :to="detailsTarget(check)!"
              class="checks-list__details"
              data-testid="checks-details-link"
            >
              {{ t('checks.details') }}
            </router-link>
          </div>
        </li>
      </ul>

      <div v-if="history.length" class="checks-list__history" data-testid="checks-history">
        <h3 class="checks-list__history-title">{{ t('checks.history_title') }}</h3>
        <ul class="checks-list__history-list">
          <li v-for="entry in history" :key="entry.id" class="checks-list__history-item">
            <span>{{ formatDate(entry.createdAt) }}</span>
            <span>{{ validationStatusLabel(entry.status, t) }}</span>
            <span>{{ t('checks.failed_count', { count: String(entry.blockingCount) }) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { MergeRequestCheck } from '@/api/merge-requests'
import type { ValidationHistoryEntry } from '@/api/validation'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { formatDateTimeValue, validationStatusLabel } from '@/utils/presentation'
import { AlertTriangle, CheckCircle2, Loader, XCircle } from '@lucide/vue'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    checks?: MergeRequestCheck[]
    loading?: boolean
    error?: string | null
    busy?: boolean
    validationUrl?: string
    history?: ValidationHistoryEntry[]
  }>(),
  {
    checks: () => [],
    loading: false,
    error: null,
    busy: false,
    validationUrl: '',
    history: () => []
  }
)

defineEmits<{
  rerun: []
}>()

const { t, locale } = useI18n()

const counts = computed(() => ({
  passed: props.checks.filter((check) => check.status === 'passed').length,
  failed: props.checks.filter((check) => check.status === 'failed').length,
  warning: props.checks.filter((check) => check.status === 'warning').length
}))

const blockingCount = computed(
  () => props.checks.filter((check) => check.status === 'failed' && check.blocking).length
)

function statusLabel(status: MergeRequestCheck['status']): string {
  if (status === 'passed') return t('checks.status_passed')
  if (status === 'failed') return t('checks.status_failed')
  if (status === 'warning') return t('checks.status_warning')
  if (status === 'running') return t('checks.status_running')
  return t('checks.status_pending')
}

function statusIcon(status: MergeRequestCheck['status']) {
  if (status === 'passed') return CheckCircle2
  if (status === 'failed') return XCircle
  if (status === 'running') return Loader
  return AlertTriangle
}

function detailsTarget(check: MergeRequestCheck): string | null {
  return check.detailsUrl || props.validationUrl || null
}

function formatDate(value: string): string {
  return formatDateTimeValue(value, locale.value)
}
</script>

<style scoped>
.checks-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.checks-list__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.checks-list__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.checks-list__btn {
  min-height: 32px;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.checks-list__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.checks-list__btn:focus-visible,
.checks-list__details:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.checks-list__state {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.checks-list__state--error {
  color: var(--destructive-text);
}

.checks-list__summary {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  font-size: var(--font-size-xs);
}

.checks-list__count {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.checks-list__count--passed {
  color: var(--status-success);
}

.checks-list__count--failed {
  color: var(--status-error);
}

.checks-list__count--warning {
  color: var(--status-warning);
}

.checks-list__blocked,
.checks-list__note {
  margin: 0;
  padding: var(--space-2);
  border-radius: var(--radius-md);
  font-size: var(--font-size-xs);
}

.checks-list__blocked {
  background: var(--status-error-bg);
  color: var(--foreground);
}

.checks-list__note {
  background: var(--status-warning-bg);
  color: var(--foreground);
}

.checks-list__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.checks-list__item {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
}

.checks-list__icon--passed {
  color: var(--check-passed);
}

.checks-list__icon--failed {
  color: var(--check-failed);
}

.checks-list__icon--warning {
  color: var(--check-warning);
}

.checks-list__icon--pending,
.checks-list__icon--running {
  color: var(--check-pending);
}

.checks-list__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.checks-list__item-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.checks-list__name {
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-sm);
}

.checks-list__status {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.checks-list__blocking {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--status-error-bg);
  color: var(--foreground);
  font-size: var(--font-size-xs, 10px);
}

.checks-list__message {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.checks-list__details {
  color: var(--primary-text);
  font-size: var(--font-size-xs);
}

.checks-list__history-title {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.checks-list__history-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
}

.checks-list__history-item {
  display: flex;
  gap: var(--space-2);
  color: var(--text-muted);
}
</style>
