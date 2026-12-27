<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared empty state primitive with optional action slot -->
<template>
  <div
    class="empty-state"
    :class="{ 'empty-state--with-cta': Boolean($slots.actions) }"
    role="status"
    data-testid="ui-kit-empty-state"
    :data-state="$slots.actions ? 'with-cta' : 'default'"
  >
    <div v-if="$slots.icon" class="empty-state__icon" aria-hidden="true"><slot name="icon" /></div>
    <p class="empty-state__title">{{ title }}</p>
    <p v-if="description" class="empty-state__description">{{ description }}</p>
    <div v-if="$slots.actions" class="empty-state__actions"><slot name="actions" /></div>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  padding: var(--space-8) var(--space-4);
  text-align: center;
  color: var(--text-secondary);
}
.empty-state__icon {
  color: var(--text-muted);
}
.empty-state__title {
  margin: 0;
  color: var(--text-primary);
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-base);
}
.empty-state__description {
  margin: 0;
  max-width: 48ch;
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}
.empty-state__actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
</style>
