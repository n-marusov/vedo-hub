<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared loading skeleton primitive -->
<template>
  <div
    class="skeleton"
    :class="{ 'skeleton--circle': circle }"
    role="status"
    aria-busy="true"
    :aria-label="label || undefined"
    data-testid="ui-kit-skeleton"
    :data-state="circle ? 'circle' : 'lines'"
  >
    <span
      v-for="line in lines"
      :key="line"
      class="skeleton__line"
      aria-hidden="true"
      :style="{ height: `${height}px`, width: line === lines ? `${width}%` : '100%' }"
    />
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    lines?: number
    height?: number
    width?: number
    circle?: boolean
    label?: string
  }>(),
  { lines: 3, height: 12, width: 60, circle: false, label: '' }
)
</script>

<style scoped>
.skeleton {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: 100%;
}
.skeleton__line {
  display: block;
  border-radius: var(--radius-sm);
  background: linear-gradient(
    90deg,
    var(--surface-tertiary) 25%,
    var(--surface-hover) 50%,
    var(--surface-tertiary) 75%
  );
  background-size: 200% 100%;
  animation: skeleton-shimmer 1.4s ease-in-out infinite;
}
.skeleton--circle .skeleton__line {
  border-radius: var(--radius-full);
}
@keyframes skeleton-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .skeleton__line { animation: none; }
}
</style>
