<!-- @m4 — SHACL Rule Builder page -->
<!-- @hlv:artifact shacl-page implements GUI-OW-001 -->
<template>
  <PageShell class="shacl-page" :aria-label="t('shacl.title')">
    <PageHeader
      :icon="Shield"
      :title="t('shacl.title')"
      :hint="t('shacl.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: { name: 'ontology-workspace', params: { id: ontologyId } } },
        { label: ontologyName || ontologyId, to: { name: 'ontology-workspace', params: { id: ontologyId } } },
        { label: t('shacl.title') }
      ]"
    />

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
    <div v-if="loading" class="shacl-loading" role="status" aria-busy="true">
      <span class="sr-only">{{ t('common.loading') }}</span>
      <div v-for="n in 3" :key="n" class="skeleton-rule">
        <Skeleton :lines="3" :height="12" :width="70" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="shacl-error" data-testid="shacl-error">
      <ErrorState
        :title="t('shacl.validation_failed')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="shacl-retry"
        @retry="runValidation"
      />
    </div>

    <!-- Empty state -->
    <div v-else-if="rules.length === 0" class="shacl-empty" data-testid="shacl-empty">
      <EmptyState :title="t('shacl.no_rules')" :description="t('shacl.no_rules_hint')">
        <template #icon>
          <FileText :size="32" class="empty-icon" />
        </template>
        <template #actions>
          <PrimaryButton
            :loading="validating"
            data-testid="shacl-empty-run"
            @click="runValidation"
          >
            {{ t('shacl.run_validation') }}
          </PrimaryButton>
        </template>
      </EmptyState>
    </div>

    <!-- Data state -->
    <div v-else class="shacl-content">
      <SHACLRuleBuilder :rules="rules" @run-validation="runValidation" />
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import { runValidation as apiRunValidation } from '@/api/validation'
import type { ValidationViolation } from '@/api/validation'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import SHACLRuleBuilder from '@/components/organisms/SHACLRuleBuilder.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { logUiEvent } from '@/utils/structured-logger'
import { FileText, Shield } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const ontologyId = computed(() => (route.params.id as string) || '')
const { label: projectLabel } = useProjectContext(ontologyId)
const ontologyName = computed(
  () => projectLabel.value || (route.query.name as string) || ontologyId.value
)

const { addApiError } = useErrorPresentation()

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
    error.value = addApiError(e, t, 'shacl')
    logUiEvent('shacl.validation.failed', { errorCode: 'validation_failed' }, 'debug')
  } finally {
    validating.value = false
    loading.value = false
  }
}
</script>

<style scoped>
.shacl-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.shacl-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.shacl-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
}

.shacl-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.breadcrumb-link {
  color: var(--primary-text);
  text-decoration: none;
}

.breadcrumb-link:hover {
  text-decoration: underline;
}

.breadcrumb-sep {
  color: var(--text-muted);
}

.breadcrumb-current {
  color: var(--text-primary);
  font-weight: var(--font-weight-medium);
}

.shacl-loading {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.skeleton-rule {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.skeleton-line {
  height: 12px;
  border-radius: var(--radius-sm);
  background: var(--muted);
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-line--title { width: 40%; height: 16px; }
.skeleton-line--detail { width: 70%; }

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

.shacl-error,
.shacl-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-12) var(--space-6);
  text-align: center;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.error-icon { color: var(--destructive-text); }
.empty-icon { color: var(--text-muted); }

.error-message,
.empty-message {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
  max-width: 48ch;
}

.shacl-content {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}

@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.8; }
}

.warning { color: var(--warning); }

</style>
