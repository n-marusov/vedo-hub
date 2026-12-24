<!-- @ctx: Unified query result view — table/graph toggle, export formats, loading/empty/error states -->
<template>
	<section
		class="query-result-view"
		data-testid="query-result-view"
		:aria-label="t('query_results.label')"
	>
		<header class="query-result-view__toolbar">
			<div class="query-result-view__views" role="group" :aria-label="t('query_results.view_label')">
				<button
					type="button"
					class="query-result-view__view-btn"
					:class="{ 'query-result-view__view-btn--active': view === 'table' }"
					data-testid="query-results-table-view"
					@click="view = 'table'"
				>
					{{ t("query_results.view_table") }}
				</button>
				<button
					type="button"
					class="query-result-view__view-btn"
					:class="{ 'query-result-view__view-btn--active': view === 'graph' }"
					data-testid="query-results-graph-view"
					@click="view = 'graph'"
				>
					{{ t("query_results.view_graph") }}
				</button>
			</div>
			<div class="query-result-view__exports" role="group" :aria-label="t('query_results.export_label')">
				<button
					v-for="fmt in exportFormats"
					:key="fmt"
					type="button"
					class="query-result-view__export-btn"
					:data-testid="`query-results-export-${fmt}`"
					:disabled="!canExport"
					@click="$emit('export', fmt)"
				>
					{{ t(`query_results.export_${fmt}`) }}
				</button>
			</div>
		</header>

		<p v-if="loading" class="query-result-view__state" role="status">{{ t("query_results.loading") }}</p>
		<div v-else-if="error" class="query-result-view__state query-result-view__state--error" role="alert">
			<span>{{ error }}</span>
			<button type="button" class="query-result-view__retry" @click="$emit('retry')">
				{{ t("common.retry") }}
			</button>
		</div>
		<p v-else-if="!columns.length || rows.length === 0" class="query-result-view__state" data-testid="query-results-empty">
			{{ t("query_results.empty") }}
		</p>
		<template v-else>
			<table v-if="view === 'table'" class="query-result-view__table" data-testid="query-results-table">
				<thead>
					<tr>
						<th v-for="col in columns" :key="col" scope="col">{{ col }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(row, rowIndex) in rows" :key="rowIndex">
						<td v-for="(col, colIndex) in columns" :key="col">
							{{ display(row[colIndex]) }}
						</td>
					</tr>
				</tbody>
			</table>

			<ul v-else class="query-result-view__graph" data-testid="query-results-graph" role="list">
				<li v-for="(row, rowIndex) in rows" :key="rowIndex" class="query-result-view__edge">
					<span class="query-result-view__node">{{ display(row[0]) }}</span>
					<span class="query-result-view__predicate">{{ display(row[1]) }}</span>
					<span class="query-result-view__node">{{ display(row[2]) }}</span>
				</li>
			</ul>

			<footer class="query-result-view__summary spq-results-summary" data-testid="query-results-summary">
				{{ t("query_results.summary", { total: String(total), ms: String(executionTimeMs) }) }}
			</footer>
		</template>
	</section>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    columns?: string[]
    rows?: unknown[][]
    total?: number
    executionTimeMs?: number
    loading?: boolean
    error?: string | null
  }>(),
  {
    columns: () => [],
    rows: () => [],
    total: 0,
    executionTimeMs: 0,
    loading: false,
    error: null
  }
)

defineEmits<{
  export: [format: string]
  retry: []
}>()

const view = ref<'table' | 'graph'>('table')
const exportFormats = ['csv', 'json', 'turtle'] as const
const canExport = computed(() => !props.loading && !props.error && props.rows.length > 0)

function display(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}
</script>

<style scoped>
.query-result-view {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-2);
}

.query-result-view__toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing-2);
}

.query-result-view__views,
.query-result-view__exports {
	display: flex;
	gap: var(--spacing-1);
}

.query-result-view__view-btn,
.query-result-view__export-btn,
.query-result-view__retry {
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-secondary);
	font-size: var(--font-size-xs);
	cursor: pointer;
}

.query-result-view__view-btn--active {
	background-color: var(--primary);
	color: var(--text-inverse);
}

.query-result-view__export-btn:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.query-result-view__state {
	margin: 0;
	padding: var(--spacing-3);
	text-align: center;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.query-result-view__state--error {
	color: var(--status-error);
}

.query-result-view__table {
	width: 100%;
	border-collapse: collapse;
	font-size: var(--font-size-sm);
}

.query-result-view__table th,
.query-result-view__table td {
	padding: var(--spacing-1) var(--spacing-2);
	border-bottom: 1px solid var(--border-default);
	text-align: left;
}

.query-result-view__graph {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-1);
	margin: 0;
	padding: 0;
	list-style: none;
	font-size: var(--font-size-sm);
}

.query-result-view__edge {
	display: flex;
	align-items: center;
	gap: var(--spacing-2);
}

.query-result-view__node {
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-full);
}

.query-result-view__predicate {
	color: var(--text-muted);
	font-size: var(--font-size-xs);
}

.query-result-view__summary {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}
</style>
