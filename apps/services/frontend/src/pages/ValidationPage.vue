<!-- @ctx: Validation page per design/gui-tree.yaml ValidationPage -->
<!-- @m4 — Wired to RUN_VALIDATION_MUTATION via Apollo GraphQL -->
<template>
  <ProjectPage
    class="validation-page"
    :aria-label="t('validation.page_label')"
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
      <PrimaryButton
        class="run-btn"
        type="button"
        :loading="loading"
        :disabled="loading"
        @click="runValidation"
      >
        <Play v-if="!loading" :size="14" aria-hidden="true" />
        {{ loading ? t('validation.running') : t('validation.run') }}
      </PrimaryButton>
    </template>

    <ProjectContextBar
      class="validation-context"
      :items="contextItems"
    />

    <div v-if="error" class="validation-error" data-testid="validation-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="validation-retry"
        @retry="runValidation"
      />
    </div>

    <Panel class="validation-card" flush>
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
    </Panel>
  </ProjectPage>
</template>

<script setup lang="ts">
import {
  type ValidationHistoryEntry,
  runValidation as apiRunValidation,
  getValidationHistory
} from '@/api/validation'
import type { ValidationReport as ValidationReportPayload } from '@/api/validation'
import ProjectContextBar, { type ContextBarItem } from '@/components/layout/ProjectContextBar.vue'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import ValidationReport from '@/components/organisms/ValidationReport.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { useVersionContext } from '@/composables/useVersionContext'
import { formatDateTimeValue } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Calendar, Folder, GitBranch, Play, Shield } from '@lucide/vue'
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
const contextItems = computed<ContextBarItem[]>(() => [
  { icon: Folder, text: t('validation.validating_ontology') },
  { badge: projectLabel.value, primary: true },
  { icon: GitBranch, badge: branchLabel.value, testid: 'validation-branch' },
  {
    icon: Calendar,
    text: t('validation.last_validation', { date: lastValidatedAt.value }),
    muted: true
  }
])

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

.validation-loading {
  padding: var(--space-4);
}

.warning { color: var(--warning); }
.muted { color: var(--text-muted); }


</style>
