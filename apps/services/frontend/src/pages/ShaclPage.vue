<!-- @m4 — SHACL Rule Builder page -->
<!-- @hlv:artifact shacl-page implements GUI-OW-001 -->
<template>
  <div class="shacl-page" role="main" :aria-label="t('shacl.title')">
    <section class="shacl-title-row">
      <div class="shacl-title-wrap">
        <Shield :size="20" class="warning" />
        <h1 class="shacl-title">{{ t('shacl.title') }}</h1>
      </div>
    </section>

    <nav class="shacl-breadcrumbs" :aria-label="t('shacl.breadcrumbs')">
      <router-link
        :to="{ name: 'ontology-workspace', params: { id: ontologyId } }"
        class="breadcrumb-link"
      >
        {{ t('nav.workspace') }}
      </router-link>
      <ChevronRight :size="12" class="breadcrumb-sep" />
      <span class="breadcrumb-current">{{ ontologyName || ontologyId }}</span>
      <ChevronRight :size="12" class="breadcrumb-sep" />
      <span class="breadcrumb-current">{{ t('shacl.title') }}</span>
    </nav>

    <!-- Loading state -->
    <div v-if="loading" class="shacl-loading">
      <div v-for="n in 3" :key="n" class="skeleton-rule">
        <div class="skeleton-line skeleton-line--title" />
        <div class="skeleton-line skeleton-line--detail" />
        <div class="skeleton-line skeleton-line--detail" />
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="shacl-error">
      <AlertTriangle :size="24" class="error-icon" />
      <p class="error-message">{{ error }}</p>
      <PrimaryButton @click="retry">{{ t('common.retry') }}</PrimaryButton>
    </div>

    <!-- Empty state -->
    <div v-else-if="rules.length === 0" class="shacl-empty">
      <FileText :size="32" class="empty-icon" />
      <p class="empty-message">{{ t('shacl.no_rules') }}</p>
    </div>

    <!-- Data state -->
    <div v-else class="shacl-content">
      <SHACLRuleBuilder :rules="rules" @run-validation="runValidation" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { runValidation as apiRunValidation } from '@/api/validation'
import type { ValidationViolation } from '@/api/validation'
import SHACLRuleBuilder from '@/components/organisms/SHACLRuleBuilder.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { AlertTriangle, ChevronRight, FileText, Shield } from '@lucide/vue'
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const ontologyId = computed(() => (route.params.id as string) || '')
const ontologyName = computed(() => (route.query.name as string) || '')

const { addError } = useErrorPresentation()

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

function retry(): void {
  // No remote source to retry — rules are empty until post-M4 storage lands.
}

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
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    addError('SHACL-VALIDATION-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'Shacl.page.validation_failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    validating.value = false
  }
}
</script>

<style scoped>
.shacl-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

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

@media (max-width: 768px) {
  .shacl-page { padding: var(--space-4); }
}
</style>
