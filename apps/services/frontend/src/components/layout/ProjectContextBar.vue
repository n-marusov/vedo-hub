<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Project context bar — project, branch and revision context shared by project pages -->
<template>
  <div
    class="context-bar"
    :role="ariaLabel ? 'region' : undefined"
    :aria-label="ariaLabel"
  >
    <template v-for="(item, index) in items" :key="index">
      <component
        :is="item.icon"
        v-if="item.icon"
        :size="14"
        class="context-bar__icon"
        aria-hidden="true"
      />
      <span
        v-if="item.text"
        :class="['context-bar__text', { 'context-bar__text--muted': item.muted }, item.class]"
        :data-testid="item.testid"
      >
        {{ item.text }}
      </span>
      <span
        v-if="item.badge"
        :class="['context-bar__badge', { 'context-bar__badge--primary': item.primary }, item.class]"
        :data-testid="item.testid"
      >
        {{ item.badge }}
      </span>
    </template>

    <template v-if="hint">
      <component
        :is="hintIcon"
        v-if="hintIcon"
        :size="14"
        class="context-bar__icon"
        aria-hidden="true"
      />
      <span class="context-bar__hint">{{ hint }}</span>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { Component } from 'vue'

export interface ContextBarItem {
  icon?: Component
  text?: string
  badge?: string
  primary?: boolean
  muted?: boolean
  testid?: string
  class?: string
}

withDefaults(
  defineProps<{
    items?: ContextBarItem[]
    hint?: string
    hintIcon?: Component
    ariaLabel?: string
  }>(),
  {
    items: () => [],
    hint: undefined,
    hintIcon: undefined,
    ariaLabel: undefined
  }
)
</script>

<style scoped>
.context-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  font-family: var(--font-family-sans);
}

.context-bar__icon {
  flex-shrink: 0;
  color: var(--text-muted);
}

.context-bar__text,
.context-bar__hint {
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.context-bar__text--muted,
.context-bar__hint {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.context-bar__badge {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.context-bar__badge--primary {
  border-color: var(--primary-border);
  color: var(--primary-text);
}
</style>
