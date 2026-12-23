<!-- SPARQLQueryEditor.vue -->
<template>
  <div class="sparql-editor" role="region" :aria-label="'SPARQL query editor'">
    <div class="sparql-editor__toolbar">
      <PrimaryButton :disabled="!query || loading" :loading="loading" @click="query && $emit('run', query)">
        ▶ {{ loading ? 'Running…' : 'Run' }}
      </PrimaryButton>
      <GhostButton :disabled="!query" @click="query && $emit('format', query)">Format</GhostButton>
      <GhostButton :disabled="!results || loading" @click="onExport">Export</GhostButton>
      <Select v-model="format" :options="formatOptions" label="Result format" />
    </div>
    <textarea
      :value="query"
      class="sparql-editor__textarea"
      :aria-label="'SPARQL query input'"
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
        {{ results.total_results }} results in {{ results.execution_time_ms }}ms
      </div>
    </div>
    <div v-else-if="!query && !loading && !error" class="sparql-editor__empty">
      Enter a SPARQL query and press Run
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import GhostButton from "../ui-kit/GhostButton.vue";
import PrimaryButton from "../ui-kit/PrimaryButton.vue";
import Select from "../ui-kit/Select.vue";

const props = defineProps<{
	query?: string;
	results?: {
		head: { vars: string[] };
		results: { bindings: Record<string, { value: string }>[] };
		total_results: number;
		execution_time_ms: number;
	};
	loading?: boolean;
	error?: string | null;
	showResults?: boolean;
}>();

const emit = defineEmits<{
	"update:query": [v: string];
	run: [q: string];
	format: [q: string];
	export: [q: string, format: "csv" | "json" | "turtle"];
}>();

const format = ref<"csv" | "json" | "turtle">("csv");
const formatOptions = [
	{ value: "csv", label: "CSV" },
	{ value: "json", label: "JSON" },
	{ value: "turtle", label: "Turtle" },
];

function onExport(): void {
	if (!props.query || !props.results) return;
	emit("export", props.query, format.value);
}
</script>

<style scoped>
.sparql-editor { display: flex; flex-direction: column; height: 100%; }
.sparql-editor__toolbar { display: flex; align-items: center; gap: var(--spacing-2); padding: var(--spacing-3); border-bottom: 1px solid var(--border-default); }
.sparql-editor__textarea { flex: 1; padding: var(--spacing-4); font-family: var(--font-family-mono); font-size: var(--font-size-sm); background: var(--surface-secondary); color: var(--text-primary); border: none; resize: none; min-height: 200px; }
.sparql-editor__error { margin: 0; padding: var(--spacing-2) var(--spacing-4); color: var(--status-error); font-size: var(--font-size-sm); }
.sparql-editor__results { flex: 1; overflow: auto; padding: var(--spacing-4); }
.sparql-editor__table { font-size: var(--font-size-sm); }
.sparql-editor__table th, .sparql-editor__table td { padding: var(--spacing-1) var(--spacing-2); border-bottom: 1px solid var(--border-default); text-align: left; }
.sparql-editor__summary { margin-top: var(--spacing-2); font-size: var(--font-size-xs); color: var(--text-muted); }
.sparql-editor__empty { flex: 1; display: flex; align-items: center; justify-content: center; color: var(--text-muted); }
</style>
