<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Dashboard KPI strip — widgets from dashboard REST with loading/error states -->
<template>
  <section class="dash-widgets" :aria-label="loading ? t('dashboard.widgets_loading_label') : t('dashboard.widgets_label')">
    <template v-if="loading">
      <article v-for="n in 3" :key="n" class="widget card">
        <Skeleton :lines="2" :height="14" :width="60" />
      </article>
    </template>
    <ErrorState
      v-else-if="error"
      :title="t('dashboard.widgets_load_error')"
      :message="error"
      :retry-label="t('common.retry')"
      @retry="$emit('retry')"
    />
    <template v-else>
      <button
        v-for="widget in widgets"
        :key="widget.title"
        type="button"
        class="widget card widget-card"
        @click="$emit('open', widget)"
      >
        <span class="widget-head">
          <span class="widget-title">{{ widget.title }}</span>
          <component :is="widget.icon" :size="20" :class="['widget-icon', `widget-icon--${widget.tone}`]" aria-hidden="true" />
        </span>
        <span class="widget-body">
          <span class="widget-value">{{ widget.value }}</span>
          <span class="widget-subtitle">{{ widget.subtitle }}</span>
          <span class="widget-time">{{ widget.time }}</span>
        </span>
      </button>
    </template>
  </section>
</template>

<script setup lang="ts">
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import type { LucideIcon } from '@lucide/vue'

export interface DashboardWidgetItem {
  title: string
  value: string
  subtitle: string
  time: string
  icon: LucideIcon
  tone: 'primary' | 'warning' | 'info'
  filter: string
}

defineProps<{
  widgets: DashboardWidgetItem[]
  loading: boolean
  error: string | null
}>()

defineEmits<{
  open: [widget: DashboardWidgetItem]
  retry: []
}>()

const { t } = useI18n()
</script>

<style scoped>
.dash-widgets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: var(--space-3);
}

.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-sm);
}

.widget {
  padding: var(--space-4);
  text-align: left;
  color: var(--text-primary);
}

.widget-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  background:
    linear-gradient(
      155deg,
      color-mix(in srgb, var(--card) 92%, var(--primary) 8%),
      var(--card)
    );
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
}

.widget-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-md);
  transform: translateY(-2px);
}

.widget-card:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.widget-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.widget-title {
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.01em;
  color: var(--text-secondary);
}

.widget-icon--primary { color: var(--primary-text); }
.widget-icon--warning { color: var(--warning); }
.widget-icon--info { color: var(--info); }

.widget-body {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.widget-value {
  font-size: 30px;
  font-weight: var(--font-weight-bold);
  line-height: 1;
  letter-spacing: -0.035em;
  font-variant-numeric: tabular-nums;
}

.widget-subtitle {
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.widget-time {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
</style>
