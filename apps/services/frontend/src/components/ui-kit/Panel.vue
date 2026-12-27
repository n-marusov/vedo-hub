<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared flat content panel — workspace-style surface for project page sections -->
<template>
  <section class="ui-panel">
    <header v-if="title || $slots.header || $slots.actions" class="ui-panel__header">
      <slot name="header">
        <h2 v-if="title" class="ui-panel__title">{{ title }}</h2>
      </slot>
      <div v-if="$slots.actions" class="ui-panel__actions">
        <slot name="actions" />
      </div>
    </header>
    <div class="ui-panel__body" :class="{ 'ui-panel__body--flush': flush }">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    title?: string
    flush?: boolean
  }>(),
  { title: undefined, flush: false }
)
</script>

<style scoped>
.ui-panel {
  min-width: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--card);
}

.ui-panel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
}

.ui-panel__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.ui-panel__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.ui-panel__body {
  min-width: 0;
  padding: var(--space-4);
}

.ui-panel__body--flush {
  padding: 0;
}

@media (max-width: 640px) {
  .ui-panel__header {
    padding: var(--space-3);
  }

  .ui-panel__body {
    padding: var(--space-3);
  }
}
</style>
