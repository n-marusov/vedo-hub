<!-- @ctx: Metrics page per design/gui-tree.yaml MetricsPage -->
<!-- @m4 — Wired to ONTOLOGY_METRICS_QUERY via Apollo GraphQL -->
<template>
  <div class="metrics-page" role="main" :aria-label="t('metrics.page_label')">
    <section class="metrics-title-row">
      <div class="metrics-title-wrap">
        <ChartColumn :size="20" class="primary" />
        <h1 class="metrics-title">{{ t('metrics.title') }}</h1>
      </div>
    </section>

    <section class="metrics-context">
      <Folder :size="14" class="muted" />
      <span class="context-label">{{ t('metrics.analyzing_ontology') }}</span>
      <span class="context-badge context-badge--primary">{{ ontologyId || '—' }}</span>
      <GitBranch :size="14" class="muted" />
      <span class="context-badge">main</span>
      <Calendar :size="14" class="muted" />
      <span class="context-time">{{ t('metrics.last_updated', { date: lastUpdated }) }}</span>
    </section>

    <!-- @m4 Loading state -->
    <section v-if="loading" class="metrics-content card">
      <div class="kpi-grid">
        <article v-for="n in 4" :key="n" class="kpi-card skeleton">
          <div class="skeleton-line skeleton-line--label"></div>
          <div class="skeleton-line skeleton-line--value"></div>
          <div class="skeleton-line skeleton-line--sub"></div>
        </article>
      </div>
    </section>

    <!-- @m4 Error state -->
    <section v-else-if="error" class="metrics-content card">
      <div class="error-state">
        <p>{{ t('metrics.load_error') }}</p>
        <button class="retry-btn" type="button" @click="fetchMetrics">{{ t('common.retry') }}</button>
      </div>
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
  </div>
</template>

<script setup lang="ts">
import { type MetricsTrendPoint, type OntologyMetrics, getOntologyMetrics } from '@/api/metrics'
import { useI18n } from '@/composables/useI18n'
import { Calendar, ChartColumn, Folder, GitBranch } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t, locale } = useI18n()
const route = useRoute()
const ontologyId = computed(
  () => (route.params.ontologyId as string) || (route.query.ontologyId as string) || ''
)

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

async function fetchMetrics() {
  loading.value = true
  error.value = null
  try {
    const data = await getOntologyMetrics(ontologyId.value || 'default')
    metricsData.value = data
    counters.value = data.counters
    trends.value = data.trends
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchMetrics()
})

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
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'metrics.counters.loaded',
      classCount: val.classCount,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'metrics.query.error',
        error: String(err),
        ts: new Date().toISOString()
      })
    )
  }
})
</script>

<style scoped>
.metrics-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.metrics-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.metrics-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.metrics-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
}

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
  .metrics-page { padding: var(--space-4); }
  .kpi-grid { grid-template-columns: 1fr; }
}
</style>
