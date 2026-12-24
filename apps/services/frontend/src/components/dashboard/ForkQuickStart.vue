<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Fork quick-start demo project cards -->
<template>
  <section class="dash-fork card">
    <div class="fork-header">
      <GitFork :size="24" class="fork-head-icon" aria-hidden="true" />
      <div>
        <h2 class="fork-title">{{ title }}</h2>
        <p class="fork-desc">{{ description }}</p>
      </div>
    </div>
    <div class="fork-cards">
      <article v-for="proj in projects" :key="proj.name" class="fork-card">
        <h3 class="fork-card-name">{{ proj.name }}</h3>
        <p class="fork-card-desc">{{ proj.desc }}</p>
        <div class="fork-card-stats">
          <span class="fork-stat">{{ proj.classes }}</span>
          <span class="fork-stat">{{ proj.properties }}</span>
        </div>
        <span class="fork-card-domain">{{ proj.domain }}</span>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { GitFork } from '@lucide/vue'

export interface DashboardDemoProject {
  name: string
  desc: string
  classes: string
  properties: string
  domain: string
}

defineProps<{
  title: string
  description: string
  projects: DashboardDemoProject[]
}>()
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-sm);
}
.dash-fork {
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.fork-header {
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
}
.fork-head-icon {
  color: var(--primary-text);
  flex-shrink: 0;
  margin-top: 2px;
}
.fork-title {
  margin: 0;
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
}
.fork-desc {
  margin: var(--space-1) 0 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}
.fork-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-3);
}
.fork-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface-sunken) 68%, var(--card));
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast),
    transform var(--transition-fast);
}
.fork-card:hover {
  border-color: var(--border-strong);
  box-shadow: var(--shadow-sm);
  transform: translateY(-1px);
}
.fork-card-name {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}
.fork-card-desc {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
.fork-card-stats {
  display: flex;
  gap: var(--space-3);
}
.fork-stat {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}
.fork-card-domain {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-3xs);
  color: var(--primary-text);
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
</style>
