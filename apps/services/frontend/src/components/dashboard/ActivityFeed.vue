<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Activity feed widget grouped by period with semantic tone classes -->
<template>
  <article class="card activity-card">
    <header class="activity-header">
      <h2>{{ title }}</h2>
      <div class="activity-toggle">
        <button
          type="button"
          :class="['toggle-btn', { 'toggle-btn--active': filter === allLabel }]"
          :aria-pressed="filter === allLabel"
          @click="$emit('update:filter', allLabel)"
        >
          {{ allLabel }}
        </button>
        <button
          type="button"
          :class="['toggle-btn', { 'toggle-btn--active': filter === mineLabel }]"
          :aria-pressed="filter === mineLabel"
          @click="$emit('update:filter', mineLabel)"
        >
          {{ mineLabel }}
        </button>
      </div>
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
import type { LucideIcon } from "@lucide/vue";

export interface DashboardActivityItem {
	id: string;
	icon: LucideIcon;
	tone: "info" | "success" | "warning" | "error";
	text: string;
	user: string;
	time: string;
}

export interface DashboardActivityGroup {
	label: string;
	items: DashboardActivityItem[];
}

defineProps<{
	title: string;
	filter: string;
	allLabel: string;
	mineLabel: string;
	groups: DashboardActivityGroup[];
}>();

defineEmits<{ "update:filter": [value: string] }>();
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border);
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
.activity-toggle {
  display: inline-flex;
  gap: var(--space-1);
}
.toggle-btn {
  min-height: 28px;
  padding: 0 var(--space-2);
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}
.toggle-btn:hover {
  background: var(--surface-hover);
}
.toggle-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
}
.toggle-btn--active {
  background: var(--primary-muted);
  border-color: var(--primary-border);
  color: var(--primary-text);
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
  min-height: 28px;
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
}
.activity-user,
.activity-time {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  white-space: nowrap;
}
</style>
