<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared metric tile — label and value for project overview and metrics surfaces -->
<template>
  <article class="ui-stat-card">
    <span class="ui-stat-card__label">{{ label }}</span>
    <span class="ui-stat-card__value">{{ value }}</span>
    <span v-if="sub" class="ui-stat-card__sub">{{ sub }}</span>
  </article>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string
    value: string | number
    sub?: string
  }>(),
  { sub: undefined }
)
</script>

<style scoped>
.ui-stat-card {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--card);
}

.ui-stat-card__label {
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}

.ui-stat-card__value {
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
}

.ui-stat-card__sub {
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}
</style>
