<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Activity feed widget grouped by period with semantic tone classes -->
<template>
  <article class="card activity-card">
    <header class="activity-header">
      <h2>{{ title }}</h2>
      <SegmentedControl
        :model-value="filter"
        :options="filterOptions"
        :label="title"
        @update:model-value="$emit('update:filter', $event)"
      />
    </header>
    <div class="sep" role="separator"></div>
    <template v-for="(group, gi) in groups" :key="group.label">
      <p class="activity-group-title">{{ group.label }}</p>
      <ul class="activity-list">
        <li v-for="item in group.items" :key="item.id" class="activity-item">
          <span class="activity-icon" :class="`activity-icon--${item.tone}`" aria-hidden="true">
            <component :is="item.icon" :size="12" />
          </span>
          <span class="activity-text">{{ item.text }}</span>
          <span v-if="item.user" class="activity-user">{{ item.user }}</span>
          <span class="activity-time">{{ item.time }}</span>
        </li>
      </ul>
      <div v-if="gi < groups.length - 1" class="sep" role="separator"></div>
    </template>
  </article>
</template>

<script setup lang="ts">
import SegmentedControl from '@/components/layout/SegmentedControl.vue'
import type { LucideIcon } from '@lucide/vue'
import { computed } from 'vue'

export interface DashboardActivityItem {
  id: string
  icon: LucideIcon
  tone: 'info' | 'success' | 'warning' | 'error'
  text: string
  user: string
  time: string
}

export interface DashboardActivityGroup {
  label: string
  items: DashboardActivityItem[]
}

const props = defineProps<{
  title: string
  filter: string
  allLabel: string
  mineLabel: string
  groups: DashboardActivityGroup[]
}>()

const filterOptions = computed(() => [
  { value: props.allLabel, label: props.allLabel },
  { value: props.mineLabel, label: props.mineLabel }
])

defineEmits<{ 'update:filter': [value: string] }>()
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: var(--space-4);
}
.activity-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.activity-header h2 {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
}
.sep {
  height: 1px;
  background: var(--border);
  margin: var(--space-3) 0;
}
.activity-group-title {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.activity-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.activity-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
}
.activity-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
}
.activity-icon--info {
  background: var(--status-info-bg);
  color: var(--status-info);
}
.activity-icon--success {
  background: var(--status-success-bg);
  color: var(--status-success);
}
.activity-icon--warning {
  background: var(--status-warning-bg);
  color: var(--status-warning);
}
.activity-icon--error {
  background: var(--status-error-bg);
  color: var(--status-error);
}
.activity-text {
  flex: 1;
  min-width: 0;
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  overflow-wrap: anywhere;
}
.activity-user,
.activity-time {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  white-space: nowrap;
  flex-shrink: 0;
  max-width: 45%;
  overflow: hidden;
  text-overflow: ellipsis;
}
</style>
