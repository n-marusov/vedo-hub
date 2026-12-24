<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit BadgeInfo — information chip with icon and text -->
<template>
  <span class="badge-info" :aria-label="text">
    <Info :size="12" class="badge-info__icon" aria-hidden="true" />
    {{ text }}
  </span>
</template>
<script setup lang="ts">
import { Info } from "@lucide/vue";

defineProps<{ text: string }>();
</script>
<style scoped>
.badge-info {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  background-color: var(--status-info-bg);
  color: var(--status-info);
  border: 1px solid color-mix(in srgb, var(--status-info) 30%, transparent);
  border-radius: var(--radius-sm);
}
.badge-info__icon { flex-shrink: 0; }
</style>
