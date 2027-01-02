<!-- @ctx: Semantic diff entity detail — IRI, field values, status, viewed and comments slot -->
<template>
  <section
    v-if="change"
    class="diff-detail"
    :class="`diff-detail--${normalizeType(change.changeType)}`"
    data-testid="diff-detail"
    :aria-label="t('diff.detail_label')"
  >
    <header class="diff-detail__header">
      <div class="diff-detail__title-wrap">
        <h3 class="diff-detail__title">{{ change.entityLabel || change.entityId }}</h3>
        <Badge :text="change.entityType || 'entity'" variant="info" />
      </div>
      <span class="diff-detail__status">
        <component :is="statusIcon(change.changeType)" :size="14" aria-hidden="true" />
        {{ statusLabel(change.changeType) }}
      </span>
    </header>

    <dl class="diff-detail__meta">
      <div class="diff-detail__row">
        <dt>{{ t('diff.iri') }}</dt>
        <dd><code>{{ change.entityIri || change.entityId }}</code></dd>
      </div>
      <div class="diff-detail__row">
        <dt>{{ t('diff.field') }}</dt>
        <dd><code>{{ change.field || '—' }}</code></dd>
      </div>
      <div class="diff-detail__row">
        <dt>{{ t('diff.old_value') }}</dt>
        <dd class="diff-detail__old">{{ change.oldValue ?? '—' }}</dd>
      </div>
      <div class="diff-detail__row">
        <dt>{{ t('diff.new_value') }}</dt>
        <dd class="diff-detail__new">{{ change.newValue ?? '—' }}</dd>
      </div>
    </dl>

    <ul v-if="change.details?.length" class="diff-detail__details">
      <li v-for="(detail, index) in change.details" :key="index">{{ detail }}</li>
    </ul>

    <label v-if="showViewed" class="diff-detail__viewed">
      <input
        type="checkbox"
        :checked="viewed"
        :data-testid="`diff-viewed-${change.entityId}`"
        :data-tooltip="t('editor_tooltips.diff_viewed')"
        @change="$emit('toggleViewed', change)"
      />
      <span>{{ t('diff.viewed') }}</span>
    </label>

    <slot name="comments" />
  </section>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import { useI18n } from '@/composables/useI18n'
import type { SemanticChange } from '@/types/diff'
import { Minus, Pencil, Plus } from '@lucide/vue'

defineProps<{
  change: SemanticChange | null
  viewed?: boolean
  showViewed?: boolean
}>()

defineEmits<{
  toggleViewed: [change: SemanticChange]
}>()

const { t } = useI18n()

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
.diff-detail {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.diff-detail--added {
  border-left: 3px solid var(--diff-added-border);
}

.diff-detail--removed {
  border-left: 3px solid var(--diff-removed-border);
}

.diff-detail--modified {
  border-left: 3px solid var(--diff-modified-border);
}

.diff-detail__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.diff-detail__title-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.diff-detail__title {
  margin: 0;
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
}

.diff-detail__status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
}

.diff-detail__meta {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.diff-detail__row {
  display: grid;
  grid-template-columns: 110px 1fr;
  gap: var(--space-2);
  align-items: start;
}

.diff-detail__row dt {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.diff-detail__row dd {
  margin: 0;
  font-size: var(--font-size-sm);
  word-break: break-word;
}

.diff-detail__old {
  color: var(--status-error);
  text-decoration: line-through;
}

.diff-detail__new {
  color: var(--status-success);
}

.diff-detail__details {
  margin: 0;
  padding-left: var(--space-4);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.diff-detail__viewed {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.diff-detail__viewed input:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .diff-detail__row {
    grid-template-columns: 1fr;
    gap: var(--space-1);
  }
}
</style>
