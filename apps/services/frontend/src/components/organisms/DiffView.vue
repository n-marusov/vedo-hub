<!-- DiffView.vue -->
<template>
  <div class="diff-view" role="region" data-testid="legacy-diff-view" :aria-label="t('versioning.revision_comparison')">
    <div class="diff-view__selectors">
      <template v-if="commitOptions.length">
        <Select v-model="base" :options="commitOptions" :label="t('versioning.base')" />
        <span class="diff-view__arrow">→</span>
        <Select v-model="target" :options="commitOptions" :label="t('versioning.target')" />
      </template>
      <span v-else class="diff-view__refs">{{ baseRef || '—' }} → {{ targetRef || '—' }}</span>
    </div>
    <div class="diff-view__content">
      <div v-for="change in changes" :key="change.path" class="diff-view__change">
        <span :class="['diff-view__indicator', `diff-view__indicator--${change.type}`]">
          {{ change.type === 'added' ? '+' : change.type === 'removed' ? '−' : '~' }}
        </span>
        <code class="diff-view__path">{{ change.path }}</code>
        <pre class="diff-view__diff">{{ change.diff }}</pre>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'
import Select from '../ui-kit/Select.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    changes: Array<{
      path: string
      type: 'added' | 'removed' | 'modified'
      diff: string
    }>
    commitOptions?: Array<{ value: string; label: string }>
    baseRef?: string
    targetRef?: string
  }>(),
  { commitOptions: () => [], baseRef: '', targetRef: '' }
)

const base = ref(props.baseRef)
const target = ref(props.targetRef)
</script>

<style scoped>
.diff-view { padding: var(--space-4); }
.diff-view__selectors { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-4); }
.diff-view__arrow { font-size: var(--font-size-lg); color: var(--text-muted); }
.diff-view__refs { font-family: var(--font-family-mono); font-size: var(--font-size-xs); color: var(--text-secondary); }
.diff-view__change { display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-2) 0; border-bottom: 1px solid var(--border-default); }
.diff-view__indicator { font-family: var(--font-family-mono); font-weight: var(--font-weight-bold); }
.diff-view__indicator--added { color: var(--status-success); }
.diff-view__indicator--removed { color: var(--status-error); }
.diff-view__indicator--modified { color: var(--status-warning); }
.diff-view__path { font-family: var(--font-family-mono); font-size: var(--font-size-xs); }
.diff-view__diff { flex: 1; font-family: var(--font-family-mono); font-size: var(--font-size-xs); background: var(--surface-secondary); padding: var(--space-2); border-radius: var(--radius-sm); overflow-x: auto; }
</style>
