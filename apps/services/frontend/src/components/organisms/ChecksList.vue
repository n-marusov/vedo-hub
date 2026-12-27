<!-- @ctx: MR checks list — pass/fail/warn icon+text, counts, rerun, history, aria-live -->
<template>
  <section class="checks-list" data-testid="checks-list" :aria-label="t('checks.title')">
    <div class="ui-list-toolbar checks-list__header">
      <h2 class="checks-list__title">{{ t('checks.title') }}</h2>
      <GhostButton
        size="sm"
        data-testid="mr-rerun-checks"
        :disabled="busy || loading"
        :loading="busy"
        @click="$emit('rerun')"
      >
        {{ busy ? t('checks.rerunning') : t('checks.rerun') }}
      </GhostButton>
    </div>

    <div v-if="loading" class="ui-list-state checks-list__state" role="status" aria-busy="true">
      <span>{{ t('checks.loading') }}</span>
      <Skeleton :lines="2" :height="12" :width="60" />
    </div>
    <div v-else-if="error" class="ui-list-state checks-list__state" data-testid="checks-error-state">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="checks-retry"
        @retry="$emit('rerun')"
      />
    </div>

    <template v-else>
      <div class="ui-list-toolbar checks-list__summary" aria-live="polite" data-testid="checks-summary">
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

      <p v-if="blockingCount > 0" class="checks-list__notice checks-list__notice--error" role="status" data-testid="checks-blocking-note">
        {{ t('checks.blocking_note', { count: String(blockingCount) }) }}
      </p>
      <p v-else-if="counts.warning > 0" class="checks-list__notice checks-list__notice--warning" role="status" data-testid="checks-warning-note">
        {{ t('checks.warnings_do_not_block') }}
      </p>

      <p v-if="checks.length === 0" class="ui-list-state checks-list__state" data-testid="checks-empty">
        {{ t('checks.empty') }}
      </p>
      <ul v-else class="ui-list checks-list__items">
        <li
          v-for="check in checks"
          :key="check.id"
          class="ui-list-row checks-list__item"
          :data-testid="`mr-check-${check.id}`"
        >
          <span
            :class="['ui-list-row-icon', 'checks-list__icon', `checks-list__icon--${check.status}`]"
            aria-hidden="true"
          >
            <component :is="statusIcon(check.status)" :size="16" />
          </span>
          <span class="ui-list-row-main checks-list__body">
            <span class="ui-list-row-top checks-list__item-head">
              <span class="ui-list-row-name checks-list__name">{{ check.name }}</span>
              <Badge
                :text="statusLabel(check.status)"
                :variant="statusVariant(check.status)"
              />
              <Badge
                v-if="check.blocking"
                :text="t('checks.blocking')"
                variant="error"
                class="checks-list__blocking"
              />
            </span>
            <span v-if="check.message" class="ui-list-row-desc checks-list__message">{{ check.message }}</span>
            <router-link
              v-if="detailsTarget(check)"
              :to="detailsTarget(check)!"
              class="ui-link checks-list__details"
              data-testid="checks-details-link"
            >
              {{ t('checks.details') }}
            </router-link>
          </span>
        </li>
      </ul>

      <div v-if="history.length" class="checks-list__history" data-testid="checks-history">
        <h3 class="checks-list__history-title">{{ t('checks.history_title') }}</h3>
        <ul class="ui-list checks-list__history-list">
          <li v-for="entry in history" :key="entry.id" class="ui-list-row checks-list__history-item">
            <span class="ui-list-row-main">{{ formatDate(entry.createdAt) }}</span>
            <span class="ui-list-row-meta">{{ validationStatusLabel(entry.status, t) }}</span>
            <span class="ui-list-row-meta">{{ t('checks.failed_count', { count: String(entry.blockingCount) }) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import type { MergeRequestCheck } from '@/api/merge-requests'
import type { ValidationHistoryEntry } from '@/api/validation'
import Badge from '@/components/ui-kit/Badge.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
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

function statusVariant(
  status: MergeRequestCheck['status']
): 'success' | 'error' | 'warning' | 'info' {
  if (status === 'passed') return 'success'
  if (status === 'failed') return 'error'
  if (status === 'warning') return 'warning'
  return 'info'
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
  min-width: 0;
}

.checks-list__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.checks-list__state {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.checks-list__summary {
  gap: var(--space-3);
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

.checks-list__notice {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-primary);
}

.checks-list__notice--error {
  background: var(--status-error-bg);
}

.checks-list__notice--warning {
  background: var(--status-warning-bg);
}

.checks-list__items {
  display: flex;
  flex-direction: column;
}

.checks-list__item {
  align-items: flex-start;
}

.checks-list__icon {
  background: var(--surface-sunken);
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
  gap: var(--space-1);
}

.checks-list__message {
  white-space: normal;
}

.checks-list__details {
  align-self: flex-start;
}

.checks-list__history {
  border-top: 1px solid var(--border-subtle);
}

.checks-list__history-title {
  margin: 0;
  padding: var(--space-3) var(--space-4) var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-muted);
}

.checks-list__history-list {
  display: flex;
  flex-direction: column;
}

.checks-list__history-item {
  padding-top: var(--space-2);
  padding-bottom: var(--space-2);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.checks-list__history-item .ui-list-row-meta {
  flex-direction: row;
  align-items: center;
  gap: var(--space-2);
}
</style>
