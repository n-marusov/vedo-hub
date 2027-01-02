<!-- @ctx: Semantic diff entity tree — grouped Classes/Properties/Individuals/Axioms -->
<template>
  <div class="diff-tree" role="tree" :aria-label="t('diff.entity_tree_label')">
    <section
      v-for="group in groups"
      :key="group.key"
      class="diff-tree__group"
      :data-testid="`diff-group-${group.key}`"
    >
      <header class="diff-tree__group-header">
        <h3 class="diff-tree__group-title">{{ group.label }}</h3>
        <span class="diff-tree__group-count" :data-testid="`diff-group-count-${group.key}`">
          {{ group.changes.length }}
        </span>
      </header>
      <div class="diff-tree__group-items" role="group" :aria-label="group.label">
        <button
          v-for="change in group.changes"
          :key="changeKey(change)"
          class="diff-tree__item"
          :class="[
            `diff-tree__item--${normalizeType(change.changeType)}`,
            { 'diff-tree__item--selected': changeKey(change) === selectedKey },
          ]"
          type="button"
          role="treeitem"
          :aria-selected="changeKey(change) === selectedKey"
          :data-testid="`diff-entity-${change.entityId}`"
          :data-tooltip="t('editor_tooltips.diff_entity_item', { label: change.entityLabel || change.entityId })"
          @click="$emit('select', change)"
        >
          <component :is="statusIcon(change.changeType)" :size="14" aria-hidden="true" />
          <span class="diff-tree__item-label">{{ change.entityLabel || change.entityId }}</span>
          <span class="diff-tree__item-status">{{ statusLabel(change.changeType) }}</span>
          <span v-if="change.conflict" class="diff-tree__flag">{{ t('diff.conflict') }}</span>
          <span v-if="change.error" class="diff-tree__flag diff-tree__flag--error">{{ t('diff.error') }}</span>
        </button>
      </div>
    </section>
    <p v-if="groups.length === 0" class="diff-tree__empty">{{ t('diff.empty') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import type { DiffGroup, SemanticChange } from '@/types/diff'
import { Minus, Pencil, Plus } from '@lucide/vue'

defineProps<{
  groups: DiffGroup[]
  selectedKey: string | null
}>()

defineEmits<{
  select: [change: SemanticChange]
}>()

const { t } = useI18n()

function changeKey(change: SemanticChange): string {
  return `${change.entityId}:${change.field}:${change.changeType}`
}

function normalizeType(type: string): 'added' | 'removed' | 'modified' {
  if (type === 'added') return 'added'
  if (type === 'removed') return 'removed'
  return 'modified'
}

function statusLabel(type: string): string {
  const normalized = normalizeType(type)
  if (normalized === 'added') return t('diff.added')
  if (normalized === 'removed') return t('diff.removed')
  return t('diff.modified')
}

function statusIcon(type: string) {
  const normalized = normalizeType(type)
  if (normalized === 'added') return Plus
  if (normalized === 'removed') return Minus
  return Pencil
}
</script>

<style scoped>
.diff-tree {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.diff-tree__group {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
}

.diff-tree__group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  background: var(--surface-secondary);
  border-bottom: 1px solid var(--border-default);
}

.diff-tree__group-title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.diff-tree__group-count {
  min-width: 24px;
  text-align: center;
  border-radius: var(--radius-full);
  padding: 1px 8px;
  background: var(--muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}

.diff-tree__group-items {
  display: flex;
  flex-direction: column;
}

.diff-tree__item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-bottom: 1px solid var(--border-default);
  background: transparent;
  color: var(--foreground);
  text-align: left;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  cursor: pointer;
}

.diff-tree__item:last-child {
  border-bottom: 0;
}

.diff-tree__item:hover,
.diff-tree__item:focus-visible {
  background: var(--surface-hover);
  outline: none;
}

.diff-tree__item:focus-visible {
  box-shadow: inset 0 0 0 2px var(--ring);
}

.diff-tree__item--selected {
  background: var(--surface-active);
}

.diff-tree__item--added {
  border-left: 3px solid var(--diff-added-border);
}

.diff-tree__item--removed {
  border-left: 3px solid var(--diff-removed-border);
}

.diff-tree__item--modified {
  border-left: 3px solid var(--diff-modified-border);
}

.diff-tree__item-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.diff-tree__item-status {
  color: var(--text-muted);
}

.diff-tree__flag {
  padding: 1px 6px;
  border-radius: var(--radius-full);
  background: var(--status-warning-bg);
  color: var(--foreground);
  font-size: var(--font-size-xs, 10px);
}

.diff-tree__flag--error {
  background: var(--status-error-bg);
}

.diff-tree__empty {
  margin: 0;
  padding: var(--space-4);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
  text-align: center;
}
</style>
