<!-- @m4 — SHACL Rule Builder page -->
<!-- @hlv:artifact shacl-page implements GUI-OW-001 -->
<template>
  <ProjectPage
    class="shacl-page"
    :aria-label="t('shacl.title')"
    :icon="Shield"
    :title="t('shacl.title')"
    :hint="t('shacl.page_hint')"
    :breadcrumbs="breadcrumbs"
  >

    <p
      v-if="validationResult"
      class="shacl-result"
      role="status"
      data-testid="shacl-validation-result"
    >
      {{
        validationResult.status === 'ok' && validationResult.violations.length === 0
          ? t('shacl.validation_passed')
          : t('shacl.validation_violations', { count: String(validationResult.violations.length) })
      }}
    </p>

    <!-- Loading state -->
    <Panel v-if="loading" class="shacl-loading" flush>
      <div class="ui-list-state shacl-loading__body" role="status" aria-busy="true">
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-for="n in 3" :key="n" class="ui-list-skeleton-row skeleton-rule">
          <Skeleton :lines="3" :height="12" :width="70" />
        </div>
      </div>
    </Panel>

    <!-- Error state -->
    <Panel v-else-if="error" class="shacl-error" flush data-testid="shacl-error">
      <div class="ui-list-state">
        <ErrorState
          :title="t('shacl.validation_failed')"
          :message="error"
          :retry-label="t('common.retry')"
          retry-testid="shacl-retry"
          @retry="runValidation"
        />
      </div>
    </Panel>

    <!-- Empty state -->
    <Panel v-else-if="rules.length === 0" class="shacl-empty" flush data-testid="shacl-empty">
      <div class="ui-list-state">
        <EmptyState :title="t('shacl.no_rules')" :description="t('shacl.no_rules_hint')">
          <template #icon>
            <FileText :size="32" class="empty-icon" />
          </template>
          <template #actions>
            <PrimaryButton
              :loading="validating"
              data-testid="shacl-empty-run"
              :data-tooltip="t('ui_tooltips.shacl_run')"
              @click="runValidation"
            >
              {{ t('shacl.run_validation') }}
            </PrimaryButton>
          </template>
        </EmptyState>
      </div>
    </Panel>

    <!-- Data state -->
    <Panel v-else class="shacl-content" flush>
      <SHACLRuleBuilder :rules="rules" @run-validation="runValidation" />
    </Panel>
  </ProjectPage>
</template>

<script setup lang="ts">
import { runValidation as apiRunValidation } from '@/api/validation'
import type { ValidationViolation } from '@/api/validation'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import SHACLRuleBuilder from '@/components/organisms/SHACLRuleBuilder.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { FileText, Shield } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const ontologyId = computed(() => (route.params.id as string) || '')
const { projectLabel } = useProjectBreadcrumbs(ontologyId)
const ontologyName = computed(
  () => projectLabel.value || (route.query.name as string) || ontologyId.value
)
const { projectBreadcrumbs } = useProjectBreadcrumbs(ontologyId, { label: ontologyName })
const breadcrumbs = computed(() => [...projectBreadcrumbs.value, { label: t('shacl.title') }])

// ── SHACL rules state ───────────────────────────────────────────────────────
// Real SHACL rule storage is post-M4; the GraphQL `shaclRules` field does not
// exist in the graph-navigation-only schema, so the rules list stays empty and
// the page renders its "no rules" empty state. Validation itself is REST
// (POST /api/v1/ontologies/{id}/validate via @/api/validation).
const rules = ref<
  Array<{
    id: string
    name: string
    severity: string
    target: string
    condition: string
    action: string
  }>
>([])
const loading = ref(false)
const error = ref<string | null>(null)

// ── Validation handler ───────────────────────────────────────────────────────

const validationResult = ref<{
  status: string
  violations: ValidationViolation[]
  validatedAt: string
} | null>(null)

const validating = ref(false)

async function runValidation(): Promise<void> {
  if (validating.value) return
  validating.value = true
  loading.value = true
  error.value = null
  logUiEvent('shacl.validation.start', { projectId: ontologyId.value }, 'debug')
  try {
    const report = await apiRunValidation(ontologyId.value || 'default')
    const { status, validatedAt, violations } = report
    console.debug(
      JSON.stringify({
        level: 'debug',
        msg: 'Shacl.page.validation_completed',
        status,
        validatedAt,
        violationsCount: violations?.length || 0,
        ts: new Date().toISOString()
      })
    )
    if (status === 'ok' && (!violations || violations.length === 0)) {
      validationResult.value = {
        status: 'ok',
        violations: [],
        validatedAt: validatedAt ?? new Date().toISOString()
      }
    } else {
      validationResult.value = {
        status: status ?? 'error',
        violations: violations ?? [],
        validatedAt: validatedAt ?? new Date().toISOString()
      }
    }
    logUiEvent('shacl.validation.done', { status: validationResult.value.status }, 'debug')
  } catch (e) {
    error.value = describeApiError(e, t, 'shacl')
    logUiEvent('shacl.validation.failed', { errorCode: 'validation_failed' }, 'debug')
  } finally {
    validating.value = false
    loading.value = false
  }
}
</script>

<style scoped>
.shacl-loading__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.shacl-result {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.empty-icon { color: var(--text-muted); }

.warning { color: var(--warning); }
</style>
