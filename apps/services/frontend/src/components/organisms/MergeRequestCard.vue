<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/MergeRequestCard — collapsible section with real MR rows -->
<template>
  <div class="mr-card" :class="{ 'mr-card--closed': !open }">
    <button class="mrc-header" type="button" :aria-expanded="open" @click="$emit('toggle')">
      <span class="mrc-left">
        <ChevronDown :size="14" :class="['mrc-chevron', { 'mrc-chevron--closed': !open }]" aria-hidden="true" />
        <span class="mrc-title">{{ title }}</span>
      </span>
      <Badge v-if="count !== undefined" class="mrc-badge" :text="String(count)" variant="default" />
    </button>
    <div v-if="open" class="mrc-body">
      <div v-if="mergeRequests.length" class="mrc-rows">
        <button
          v-for="mr in mergeRequests"
          :key="mr.id"
          class="mr-row ui-list-row"
          type="button"
          :data-testid="`mr-row-${mr.iid}`"
          @click="$emit('select', mr)"
        >
          <span class="ui-list-row-icon" aria-hidden="true">
            <GitMerge :size="16" />
          </span>
          <span class="ui-list-row-main">
            <span class="ui-list-row-name mr-row__title">!{{ mr.iid }} {{ mr.title }}</span>
            <span class="ui-list-row-desc mr-row__meta">
              <code>{{ mr.sourceBranch }}</code>
              <ArrowRight :size="11" aria-hidden="true" />
              <code>{{ mr.targetBranch }}</code>
              <span>{{ mr.authorName }}</span>
            </span>
          </span>
          <span class="ui-list-row-meta">
            <Badge
              :text="mergeRequestStateLabel(mr.state ?? mr.status, t)"
              :variant="statusVariant(mr.state ?? mr.status)"
            />
          </span>
        </button>
      </div>
      <span v-else class="mrc-empty">{{ emptyText }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { MergeRequestInfo } from '@/api/merge-requests'
import Badge from '@/components/ui-kit/Badge.vue'
import { useI18n } from '@/composables/useI18n'
import { mergeRequestStateLabel } from '@/utils/presentation'
import { ArrowRight, ChevronDown, GitMerge } from '@lucide/vue'

withDefaults(
  defineProps<{
    title: string
    open: boolean
    count?: number
    emptyText?: string
    mergeRequests?: MergeRequestInfo[]
  }>(),
  { mergeRequests: () => [], emptyText: '' }
)

defineEmits<{
  toggle: []
  select: [mr: MergeRequestInfo]
}>()

const { t } = useI18n()

function statusVariant(status: string): 'success' | 'error' | 'info' | 'default' {
  if (status === 'merged') return 'success'
  if (status === 'closed') return 'error'
  if (status === 'open' || status === 'opened') return 'info'
  return 'default'
}
</script>

<style scoped>
.mr-card {
  width: 100%;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--border-subtle);
}

.mr-card:last-child {
  border-bottom: 0;
}

.mrc-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  background: color-mix(in srgb, var(--surface-sunken) 42%, var(--card));
  border: 0;
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
}

.mrc-header:hover {
  background: var(--surface-hover);
}

.mrc-header:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.mrc-left {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.mrc-chevron {
  color: var(--text-muted);
  transition: transform var(--transition-fast);
  flex-shrink: 0;
}

.mrc-chevron--closed {
  transform: rotate(-90deg);
}

.mrc-title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.mrc-body {
  padding: 0;
}

.mrc-rows {
  display: flex;
  flex-direction: column;
}

.mr-row {
  width: 100%;
  border: 0;
  border-top: 1px solid var(--border-subtle);
  background: transparent;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.mr-row:hover,
.mr-row:focus-visible {
  background: var(--surface-hover);
}

.mr-row:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.mr-row__title {
  white-space: normal;
}

.mr-row__meta {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
  white-space: normal;
}

.mr-row__meta code {
  font-family: var(--font-family-mono);
}

.mrc-empty {
  display: block;
  padding: var(--space-3) var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
</style>
