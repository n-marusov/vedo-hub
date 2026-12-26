<!-- MetricsDashboard.vue -->
<template>
  <div class="metrics-dashboard" role="region" :aria-label="t('metrics.dashboard_label')">
    <div class="metrics-dashboard__counters">
      <div v-for="(counter, key) in counters" :key="key" class="metrics-dashboard__card">
        <span class="metrics-dashboard__label">{{ counterLabels[key] }}</span>
        <span class="metrics-dashboard__value">{{ counter }}</span>
      </div>
    </div>
    <div v-if="trends?.dates" class="metrics-dashboard__chart">
      <h3>{{ t('metrics.trend_overview') }}</h3>
      <div class="metrics-dashboard__chart-area">
        <!-- Chart placeholder — integrates with charting library -->
        <div class="metrics-dashboard__chart-placeholder">
          {{ t('metrics.chart_placeholder', { count: String(trends.dates.length) }) }}
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const { t } = useI18n()

defineProps<{
  counters?: { classes: number; properties: number; individuals: number; axioms: number }
  trends?: {
    dates: string[]
    class_counts: number[]
    property_counts: number[]
    individual_counts: number[]
  }
}>()

const counterLabels = computed<Record<string, string>>(() => ({
  classes: t('metrics.kpi_classes'),
  properties: t('metrics.kpi_properties'),
  individuals: t('metrics.kpi_individuals'),
  axioms: t('metrics.kpi_axioms')
}))
</script>

<style scoped>
.metrics-dashboard { padding: var(--space-6); }
.metrics-dashboard__counters { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-4); margin-bottom: var(--space-8); }
.metrics-dashboard__card { padding: var(--space-4); background: var(--card); color: var(--card-foreground); border-radius: var(--radius-lg); border: 1px solid var(--border-default); }
.metrics-dashboard__label { display: block; font-size: var(--font-size-xs); color: var(--text-secondary); margin-bottom: var(--space-1); }
.metrics-dashboard__value { display: block; font-size: var(--font-size-3xl); font-weight: var(--font-weight-bold); }
.metrics-dashboard__chart h3 { font-size: var(--font-size-lg); margin-bottom: var(--space-4); }
.metrics-dashboard__chart-placeholder { height: 200px; display: flex; align-items: center; justify-content: center; background: var(--surface-secondary); border-radius: var(--radius-lg); color: var(--text-muted); }
</style>
