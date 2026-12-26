<!-- @ctx: Metrics page per design/gui-tree.yaml MetricsPage -->
<!-- @m4 — Wired to ONTOLOGY_METRICS_QUERY via Apollo GraphQL -->
<template>
  <PageShell class="metrics-page" :aria-label="t('metrics.page_label')">
    <PageHeader
      :icon="ChartColumn"
      :title="t('metrics.title')"
      :hint="t('metrics.page_hint')"
      :breadcrumbs="breadcrumbs"
    />

    <section class="metrics-context">
      <Folder :size="14" class="muted" />
      <span class="context-label">{{ t('metrics.analyzing_ontology') }}</span>
      <span class="context-badge context-badge--primary">{{
        ontologyId || t('metrics.landing_title')
      }}</span>
      <template v-if="ontologyId">
        <GitBranch :size="14" class="muted" />
        <span class="context-badge">main</span>
        <Calendar :size="14" class="muted" />
        <span class="context-time">{{ t('metrics.last_updated', { date: lastUpdated }) }}</span>
      </template>
    </section>

    <!-- Invalid project context -->
    <section v-if="hasInvalidContext" class="metrics-content card" data-testid="metrics-invalid-context">
      <ErrorState
        :title="t('metrics.invalid_context')"
        :message="t('metrics.invalid_context_hint')"
        :retry-label="t('common.retry')"
        @retry="resetContext"
      />
    </section>

    <!-- Landing / list state: no project context -->
    <section v-else-if="!ontologyId" class="metrics-content card" data-testid="metrics-landing">
      <header class="landing-header">
        <h2 class="landing-title">{{ t('metrics.landing_title') }}</h2>
        <p class="landing-hint">{{ t('metrics.landing_hint') }}</p>
      </header>
      <div
        v-if="landingLoading"
        class="kpi-grid"
        role="status"
        aria-busy="true"
        data-testid="metrics-landing-loading"
      >
        <span class="sr-only">{{ t('common.loading') }}</span>
        <article v-for="n in 4" :key="n" class="kpi-card skeleton">
          <Skeleton :lines="3" :height="12" :width="60" />
        </article>
      </div>
      <ErrorState
        v-else-if="landingError"
        :title="t('metrics.list_load_error')"
        :message="landingError"
        :retry-label="t('common.retry')"
        retry-testid="metrics-landing-retry"
        @retry="fetchLanding"
      />
      <EmptyState
        v-else-if="landingMetrics.length === 0"
        :title="t('metrics.landing_empty')"
        :description="t('metrics.landing_hint')"
      >
        <template #actions>
          <RouterLink class="landing-row__link" :to="{ name: 'projects' }">
            {{ t('metrics.landing_empty_cta') }}
          </RouterLink>
        </template>
      </EmptyState>
      <ul v-else class="landing-list">
        <li v-for="entry in landingMetrics" :key="entry.ontologyId || entry.name || 'metrics'" class="landing-row">
          <div class="landing-row__info">
            <strong class="landing-row__name">{{
              entry.name || entry.ontologyId || t('metrics.landing_title')
            }}</strong>
            <span class="landing-row__counts">
              {{ t('metrics.kpi_classes') }}: {{ entry.counters.classCount }} ·
              {{ t('metrics.kpi_properties') }}: {{ entry.counters.propertyCount }} ·
              {{ t('metrics.kpi_individuals') }}: {{ entry.counters.individualCount }}
            </span>
          </div>
          <RouterLink
            v-if="entry.ontologyId"
            class="landing-row__link"
            :to="{ name: 'metrics', query: { ontologyId: entry.ontologyId } }"
          >
            {{ t('metrics.open_metrics') }}
          </RouterLink>
        </li>
      </ul>
    </section>

    <!-- @m4 Loading state -->
    <section
      v-else-if="loading"
      class="metrics-content card"
      role="status"
      aria-busy="true"
      data-testid="metrics-loading"
    >
      <span class="sr-only">{{ t('common.loading') }}</span>
      <div class="kpi-grid">
        <article v-for="n in 4" :key="n" class="kpi-card skeleton">
          <Skeleton :lines="3" :height="12" :width="60" />
        </article>
      </div>
    </section>

    <!-- @m4 Error state -->
    <section v-else-if="error" class="metrics-content card" data-testid="metrics-error">
      <ErrorState
        :title="t('metrics.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="metrics-retry"
        @retry="fetchMetrics"
      />
    </section>

    <!-- @m4 Data state — KPI counters from ONTOLOGY_METRICS_QUERY -->
    <section v-else class="metrics-content card">
      <div class="kpi-grid">
        <article class="kpi-card">
          <span class="kpi-label">{{ t('metrics.kpi_classes') }}</span>
          <strong class="kpi-value">{{ counters.classCount }}</strong>
          <span class="kpi-sub">{{ trendSummary.classCount }}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">{{ t('metrics.kpi_properties') }}</span>
          <strong class="kpi-value">{{ counters.propertyCount }}</strong>
          <span class="kpi-sub">{{ trendSummary.propertyCount }}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">{{ t('metrics.kpi_individuals') }}</span>
          <strong class="kpi-value">{{ counters.individualCount }}</strong>
          <span class="kpi-sub">{{ trendSummary.individualCount }}</span>
        </article>
        <article class="kpi-card">
          <span class="kpi-label">{{ t('metrics.kpi_axioms') }}</span>
          <strong class="kpi-value">{{ counters.axiomCount }}</strong>
          <span class="kpi-sub">{{ t('metrics.axioms_sub') }}</span>
        </article>
      </div>

      <div class="charts-grid">
        <article class="chart-card">
          <h2>{{ t('metrics.trend_overview') }}</h2>
          <div class="chart-placeholder metrics-chart">{{ t('metrics.activity_chart_placeholder') }}</div>
        </article>
        <article class="chart-card">
          <h2>{{ t('metrics.validation_distribution') }}</h2>
          <div class="chart-placeholder metrics-chart">{{ t('metrics.distribution_chart') }}</div>
        </article>
      </div>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import {
  type MetricsTrendPoint,
  type OntologyMetrics,
  getOntologyMetrics,
  listAllMetrics
} from '@/api/metrics'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Calendar, ChartColumn, Folder, GitBranch } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const PROJECT_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/

function readOntologyId(): string {
  const param = route.params.ontologyId
  const paramValue = Array.isArray(param) ? param[0] : param
  if (paramValue) return String(paramValue)
  const query = route.query.ontologyId
  const queryValue = Array.isArray(query) ? query[0] : query
  return queryValue ? String(queryValue) : ''
}

const ontologyId = computed(() => readOntologyId())
const hasInvalidContext = computed(
  () => Boolean(ontologyId.value) && !PROJECT_ID_PATTERN.test(ontologyId.value)
)

const breadcrumbs = computed(() => {
  const crumbs: Array<{
    label: string
    to?: string | { name: string; params: Record<string, string> }
  }> = [{ label: t('nav.workspace'), to: '/dashboard/home' }]
  if (ontologyId.value && !hasInvalidContext.value) {
    crumbs.push({
      label: ontologyId.value,
      to: { name: 'ontology-workspace', params: { id: ontologyId.value } }
    })
  }
  crumbs.push({ label: t('metrics.title') })
  return crumbs
})

// @m4 — Wire metrics to ONTOLOGY_METRICS_QUERY
// @m4 — Metrics migrated from GraphQL to REST
const loading = ref(false)
const error = ref<string | null>(null)
const metricsData = ref<OntologyMetrics | null>(null)
const counters = ref({
  classCount: 0,
  propertyCount: 0,
  individualCount: 0,
  axiomCount: 0,
  commentCount: 0,
  mergeRequestCount: 0
})
const trends = ref<MetricsTrendPoint[]>([])

const landingLoading = ref(false)
const landingError = ref<string | null>(null)
const landingMetrics = ref<OntologyMetrics[]>([])

async function fetchMetrics() {
  if (!ontologyId.value || hasInvalidContext.value) return
  loading.value = true
  error.value = null
  logUiEvent('metrics.load.start', { ontologyId: ontologyId.value }, 'debug')
  try {
    const data = await getOntologyMetrics(ontologyId.value)
    metricsData.value = data
    counters.value = data.counters
    trends.value = data.trends
    logUiEvent('metrics.load.done', { ontologyId: ontologyId.value }, 'debug')
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'metrics')
    logUiEvent('metrics.load.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    loading.value = false
  }
}

async function fetchLanding() {
  if (ontologyId.value) return
  landingLoading.value = true
  landingError.value = null
  try {
    landingMetrics.value = (await listAllMetrics()) ?? []
  } catch (e: unknown) {
    landingError.value = describeApiError(e, t, 'metrics')
    logUiEvent('metrics.landing.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    landingLoading.value = false
  }
}

function resetContext(): void {
  router.replace({ name: 'metrics' })
}

function loadForContext(): void {
  if (hasInvalidContext.value) return
  if (ontologyId.value) {
    void fetchMetrics()
    return
  }
  void fetchLanding()
}

onMounted(loadForContext)
watch(ontologyId, loadForContext)

const trendSummary = computed(() => {
  const trends = metricsData.value?.trends
  if (!trends || trends.length < 2) {
    return { classCount: '', propertyCount: '', individualCount: '' }
  }
  const latest = trends[trends.length - 1]
  const previous = trends[trends.length - 2]
  type TrendField = 'classCount' | 'propertyCount' | 'individualCount'
  const diff = (field: TrendField) => {
    const d = (latest[field] || 0) - (previous[field] || 0)
    return t('metrics.this_period', { n: (d >= 0 ? '+' : '') + d })
  }
  return {
    classCount: diff('classCount'),
    propertyCount: diff('propertyCount'),
    individualCount: diff('individualCount')
  }
})

const lastUpdated = computed(() => {
  const trends = metricsData.value?.trends
  if (!trends?.length) return 'N/A'
  return new Date(trends[trends.length - 1].date).toLocaleDateString(locale.value, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  })
})

// ── Logging ─────────────────────────────────────────────────────────────────

watch(counters, (val) => {
  logUiEvent('metrics.counters.loaded', { classCount: val.classCount }, 'debug')
})

watch(error, (err) => {
  if (err) {
    logUiEvent('metrics.query.error', { errorCode: 'load_failed' }, 'debug')
  }
})
</script>

<style scoped>
.metrics-context {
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

.metrics-content {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
  box-shadow: var(--shadow-sm);
}

.landing-header {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.landing-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.landing-hint {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.landing-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.landing-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
}

.landing-row__info {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}

.landing-row__name {
  color: var(--text-primary);
  font-size: var(--font-size-base);
}

.landing-row__counts {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.landing-row__link {
  color: var(--primary-text);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-decoration: none;
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-sm);
}

.landing-row__link:hover {
  text-decoration: underline;
}

.landing-row__link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
}

.kpi-card {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-default);
  background: var(--surface-secondary);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.kpi-label {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.kpi-value {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-3xl);
  font-weight: var(--font-weight-semibold);
  line-height: var(--line-height-tight);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.kpi-sub {
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}

.charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}

.chart-card {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-default);
  background: var(--surface-secondary);
  padding: var(--space-4);
}

.chart-card h2 {
  margin: 0 0 var(--space-3);
  font-family: var(--font-family-heading);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
}

.chart-placeholder {
  height: 240px;
  border-radius: var(--radius-md);
  border: 1px dashed var(--border-default);
  color: var(--text-secondary);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.primary { color: var(--primary); }
.muted { color: var(--text-muted); }

.skeleton { animation: pulse 1.5s ease-in-out infinite; }
.skeleton-line { height: 14px; border-radius: var(--radius-sm); background: var(--muted); }
.skeleton-line--label { width: 50%; }
.skeleton-line--value { width: 35%; height: 28px; margin-top: var(--space-2); }
.skeleton-line--sub { width: 60%; margin-top: var(--space-1); }

@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.8; }
}

.error-state {
  grid-column: 1 / -1;
  padding: var(--space-8);
  text-align: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
}

.retry-btn {
  margin-top: var(--space-3);
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  background: var(--card);
  color: var(--text-primary);
  cursor: pointer;
}

.retry-btn:hover { background: var(--surface-hover); }

.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 1100px) {
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .charts-grid { grid-template-columns: 1fr; }
}

@media (max-width: 768px) {
  .kpi-grid { grid-template-columns: 1fr; }
}
</style>
