<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Molecule/MergeRequestCard — collapsible section with real MR rows -->
<template>
  <div class="mr-card" :class="{ 'mr-card--closed': !open }">
    <button class="mrc-header" type="button" :aria-expanded="open" @click="$emit('toggle')">
      <span class="mrc-left">
        <ChevronDown :size="14" :class="['mrc-chevron', { 'mrc-chevron--closed': !open }]" aria-hidden="true" />
        <span class="mrc-title">{{ title }}</span>
      </span>
      <span v-if="count !== undefined" class="mrc-badge">{{ count }}</span>
    </button>
    <div v-if="open" class="mrc-body">
      <div v-if="mergeRequests.length" class="mrc-rows">
        <button
          v-for="mr in mergeRequests"
          :key="mr.id"
          class="mr-row"
          type="button"
          :data-testid="`mr-row-${mr.iid}`"
          @click="$emit('select', mr)"
        >
          <span class="mr-row__title">!{{ mr.iid }} {{ mr.title }}</span>
          <span class="mr-row__meta">
            <code>{{ mr.sourceBranch }}</code>
            <ArrowRight :size="11" aria-hidden="true" />
            <code>{{ mr.targetBranch }}</code>
            <span>{{ mr.authorName }}</span>
          </span>
          <Badge
            :text="mergeRequestStateLabel(mr.state ?? mr.status, t)"
            :variant="statusVariant(mr.state ?? mr.status)"
          />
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
import { ArrowRight, ChevronDown } from '@lucide/vue'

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
  background: var(--card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  overflow: hidden;
}

.mrc-header {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-3) var(--space-4);
  background: transparent;
  border: 0;
  color: var(--foreground);
  cursor: pointer;
}

.mrc-header:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: -2px;
}

.mrc-left {
  display: flex;
  align-items: center;
  gap: var(--space-2);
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
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
}

.mrc-badge {
  min-width: 20px;
  height: 20px;
  border-radius: 10px;
  background: var(--muted);
  padding: 1px 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.mrc-body {
  padding: 0 var(--space-4) var(--space-3);
}

.mrc-rows {
  display: flex;
  flex-direction: column;
}

.mr-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  width: 100%;
  padding: var(--space-2);
  border: 0;
  border-top: 1px solid var(--border-default);
  background: transparent;
  color: var(--foreground);
  text-align: left;
  cursor: pointer;
}

.mr-row:hover,
.mr-row:focus-visible {
  background: var(--surface-hover);
  outline: none;
}

.mr-row:focus-visible {
  box-shadow: inset 0 0 0 2px var(--ring);
}

.mr-row__title {
  font-weight: var(--font-weight-medium);
  font-size: var(--font-size-sm);
}

.mr-row__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.mr-row__meta code {
  font-family: var(--font-family-mono);
}

.mrc-empty {
  display: block;
  padding: var(--space-2) 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
</style>
