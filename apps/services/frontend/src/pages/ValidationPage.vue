<!-- @ctx: Validation page per design/gui-tree.yaml ValidationPage -->
<!-- @m4 — Wired to RUN_VALIDATION_MUTATION via Apollo GraphQL -->
<template>
  <PageShell class="validation-page" :aria-label="t('validation.page_label')">
    <PageHeader
      :icon="Shield"
      :title="t('validation.title')"
      :hint="t('validation.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: { name: 'ontology-workspace', params: { id: ontologyId } } },
        { label: t('validation.title') }
      ]"
    >
      <template #actions>
        <button class="run-btn" type="button" :disabled="loading" @click="runValidation">
          <Loader v-if="loading" :size="14" class="spinning spinner" />
          <Play v-else :size="14" aria-hidden="true" />
          {{ loading ? t('validation.running') : t('validation.run') }}
        </button>
      </template>
    </PageHeader>

    <section class="validation-context">
      <Folder :size="14" class="muted" />
      <span class="context-label">{{ t('validation.validating_ontology') }}</span>
      <span class="context-badge context-badge--primary">{{ projectLabel }}</span>
      <GitBranch :size="14" class="muted" aria-hidden="true" />
      <span class="context-badge" data-testid="validation-branch">{{ branchLabel }}</span>
      <Calendar :size="14" class="muted" />
      <span class="context-time validation-timestamp">{{ t('validation.last_validation', { date: lastValidatedAt }) }}</span>
    </section>

    <div v-if="error" class="validation-error" data-testid="validation-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="validation-retry"
        @retry="runValidation"
      />
    </div>

    <section class="validation-card">
      <div
        v-if="loading"
        class="validation-loading"
        role="status"
        aria-busy="true"
        data-testid="validation-loading"
      >
        <span>{{ t('validation.running') }}</span>
        <Skeleton :lines="3" :height="12" :width="70" />
      </div>
      <ValidationReport
        v-else-if="validationResult"
        :summary="summary"
        :results="(validationResult.violations as unknown as Array<{ rule_id: string; rule_name: string; severity: string; focus_node: string; message: string }>)"
      />
      <EmptyState
        v-else
        :title="t('validation.empty_title')"
        :description="t('validation.empty_hint')"
        data-testid="validation-empty"
      />
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import {
  type ValidationHistoryEntry,
  runValidation as apiRunValidation,
  getValidationHistory
} from '@/api/validation'
import type { ValidationReport as ValidationReportPayload } from '@/api/validation'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ValidationReport from '@/components/organisms/ValidationReport.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { useVersionContext } from '@/composables/useVersionContext'
import { formatDateTimeValue } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Calendar, Folder, GitBranch, Loader, Play, Shield } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t, locale } = useI18n()
const route = useRoute()
const { ref: currentRef, workingBranch } = useVersionContext()
const ontologyId = computed(
  () =>
    (route.params.id as string) ||
    (route.params.ontologyId as string) ||
    (route.query.ontologyId as string) ||
    ''
)
const { label: projectLabel } = useProjectContext(ontologyId)
const branchLabel = computed(() => currentRef.value || workingBranch.value || 'main')

// @m4 — Validation migrated from GraphQL to REST
const loading = ref(false)
const error = ref<string | null>(null)

const validationResult = ref<ValidationReportPayload | null>(null)
const validationHistory = ref<ValidationHistoryEntry[]>([])

async function loadHistory(): Promise<void> {
  if (!ontologyId.value) return
  try {
    validationHistory.value = await getValidationHistory(ontologyId.value)
  } catch {
    // History is supplementary; a failed load must not mask the report view.
  }
}

onMounted(() => {
  void loadHistory()
  if (!validationResult.value) {
    logUiEvent('validation.empty', { projectId: ontologyId.value }, 'debug')
  }
})

const summary = computed(() => {
  if (!validationResult.value) return { total_rules: 0, passed: 0, failed: 0, warnings: 0 }
  const violations = validationResult.value.violations || []
  const errors = violations.filter((v) => v.severity === 'error').length
  const warnings = violations.filter((v) => v.severity === 'warning').length
  const total = violations.length
  return {
    total_rules: total + errors + warnings + 1,
    passed: Math.max(0, total + errors + warnings + 1 - errors - warnings),
    failed: errors,
    warnings
  }
})

const lastValidatedAt = computed(() => {
  const timestamp =
    validationResult.value?.validatedAt || validationHistory.value[0]?.createdAt || ''
  if (!timestamp) return t('validation.never')
  return formatDateTimeValue(timestamp, locale.value)
})

async function runValidation(): Promise<void> {
  loading.value = true
  error.value = null
  logUiEvent('review.action', { action: 'validate', projectId: ontologyId.value }, 'debug')
  try {
    const res = await apiRunValidation(ontologyId.value || 'default', currentRef.value ?? undefined)
    validationResult.value = res || {
      status: 'ok',
      violations: [],
      validatedAt: new Date().toISOString()
    }
    void loadHistory()
  } catch (e) {
    error.value = describeApiError(e, t, 'validation')
    logUiEvent('review.action_failed', { action: 'validate', errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped>
.validation-context {
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-secondary);
  padding: var(--space-3) var(--space-4);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.context-label,
.context-time {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.context-badge {
  border-radius: var(--radius-full);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  padding: 2px var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.context-badge--primary {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.validation-actions {
  display: flex;
  justify-content: flex-end;
  padding-right: var(--space-2);
}

.run-btn {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  border: 1px solid var(--primary-border);
  padding: 0 var(--space-4);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.run-btn:hover:not(:disabled) {
  background: var(--primary-hover);
}

.run-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.run-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.validation-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-md);
  color: var(--destructive-text);
  background: var(--status-error-bg);
}

.validation-card {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

.warning { color: var(--warning); }
.muted { color: var(--text-muted); }

@media (prefers-reduced-motion: reduce) {
  .spinning { animation: none; }
}

</style>
