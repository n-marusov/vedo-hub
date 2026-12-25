<!-- SPARQLQueryEditor.vue -->
<template>
  <div class="sparql-editor" role="region" :aria-label="t('sparql.editor_label')">
    <div class="sparql-editor__toolbar">
      <PrimaryButton :disabled="!query || loading" :loading="loading" @click="query && $emit('run', query)">
        ▶ {{ loading ? t('sparql.running') : t('sparql.run') }}
      </PrimaryButton>
      <GhostButton :disabled="!query" @click="query && $emit('format', query)">{{ t('sparql.format') }}</GhostButton>
      <GhostButton :disabled="!results || loading" @click="onExport">{{ t('sparql.export') }}</GhostButton>
      <span class="sparql-editor__format-label">{{ t('sparql.result_format') }}</span>
      <Select
        v-model="format"
        class="sparql-editor__format-select"
        :options="formatOptions"
        :label="t('sparql.result_format')"
        hide-label
      />
    </div>
    <textarea
      :value="query"
      class="sparql-editor__textarea"
      :aria-label="t('sparql.query_input')"
      placeholder="SELECT ?s ?p ?o WHERE { ?s ?p ?o } LIMIT 10"
      :disabled="loading"
      @input="$emit('update:query', ($event.target as HTMLTextAreaElement).value)"
      @keydown.ctrl.enter="query && $emit('run', query)"
    />
    <p v-if="error" class="sparql-editor__error" role="alert">{{ error }}</p>
    <div v-if="results && showResults !== false" class="sparql-editor__results">
      <table class="sparql-editor__table">
        <thead>
          <tr>
            <th v-for="var_ in results.head.vars" :key="var_" scope="col">{{ var_ }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(binding, i) in results.results.bindings" :key="i">
            <td v-for="var_ in results.head.vars" :key="var_">{{ binding[var_]?.value || '—' }}</td>
          </tr>
        </tbody>
      </table>
      <div class="sparql-editor__summary">
        {{ t('sparql.results_summary', { total: String(results.total_results), ms: String(results.execution_time_ms) }) }}
      </div>
    </div>
    <div v-else-if="!query && !loading && !error" class="sparql-editor__empty">
      {{ t('sparql.empty_hint') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import PrimaryButton from '../ui-kit/PrimaryButton.vue'
import Select from '../ui-kit/Select.vue'

const { t } = useI18n()

const props = defineProps<{
  query?: string
  results?: {
    head: { vars: string[] }
    results: { bindings: Record<string, { value: string }>[] }
    total_results: number
    execution_time_ms: number
  }
  loading?: boolean
  error?: string | null
  showResults?: boolean
}>()

const emit = defineEmits<{
  'update:query': [v: string]
  run: [q: string]
  format: [q: string]
  export: [q: string, format: 'csv' | 'json' | 'turtle']
}>()

const format = ref<'csv' | 'json' | 'turtle'>('csv')
const formatOptions = [
  { value: 'csv', label: 'CSV' },
  { value: 'json', label: 'JSON' },
  { value: 'turtle', label: 'Turtle' }
]

function onExport(): void {
  if (!props.query || !props.results) return
  emit('export', props.query, format.value)
}
</script>

<style scoped>
.sparql-editor { display: flex; flex-direction: column; height: 100%; }
.sparql-editor__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3);
  border-bottom: 1px solid var(--border-default);
}
.sparql-editor__format-label {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  white-space: nowrap;
}
.sparql-editor__format-select {
  min-width: 120px;
}
.sparql-editor__textarea { flex: 1; padding: var(--space-4); font-family: var(--font-family-mono); font-size: var(--font-size-sm); background: var(--surface-secondary); color: var(--text-primary); border: none; resize: none; min-height: 200px; }
.sparql-editor__error { margin: 0; padding: var(--space-2) var(--space-4); color: var(--status-error); font-size: var(--font-size-sm); }
.sparql-editor__results { flex: 1; overflow: auto; padding: var(--space-4); }
.sparql-editor__table { font-size: var(--font-size-sm); }
.sparql-editor__table th, .sparql-editor__table td { padding: var(--space-1) var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; }
.sparql-editor__summary { margin-top: var(--space-2); font-size: var(--font-size-xs); color: var(--text-muted); }
.sparql-editor__empty { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-muted); }
</style>
