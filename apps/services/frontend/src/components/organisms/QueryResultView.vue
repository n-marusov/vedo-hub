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

		<div v-if="loading" class="query-result-view__state" role="status" aria-busy="true">
			<span>{{ t("query_results.loading") }}</span>
			<Skeleton :lines="3" :height="12" :width="70" />
		</div>
		<div v-else-if="error" class="query-result-view__state query-result-view__state--error" data-testid="query-results-error">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="query-results-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="!columns.length || rows.length === 0" class="query-result-view__state" data-testid="query-results-empty">
			<EmptyState :title="t('query_results.empty')" />
		</div>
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

			<QueryResultGraph v-else-if="canRenderGraph" :columns="columns" :rows="rows" />
			<table v-else class="query-result-view__table" data-testid="query-results-table">
				<thead>
					<tr>
						<th v-for="col in columns" :key="col" scope="col">{{ col }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(row, rowIndex) in rows" :key="rowIndex">
						<td v-for="(col, colIndex) in columns" :key="col">{{ display(row[colIndex]) }}</td>
					</tr>
				</tbody>
			</table>

			<footer class="query-result-view__summary spq-results-summary" data-testid="query-results-summary">
				{{ t("query_results.summary", { total: String(total), ms: String(executionTimeMs) }) }}
			</footer>
		</template>
	</section>
</template>

<script setup lang="ts">
import QueryResultGraph from '@/components/organisms/QueryResultGraph.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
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
const canRenderGraph = computed(() => {
  const columns = props.columns.map((column) => column.toLowerCase())
  const hasSubject = columns.some((column) => ['s', 'subject', 'n', 'node'].includes(column))
  const hasObject = columns.some((column) => ['o', 'object', 'm', 'target'].includes(column))
  return hasSubject && hasObject
})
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
	gap: var(--space-2);
}

.query-result-view__toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-2);
}

.query-result-view__views,
.query-result-view__exports {
	display: flex;
	gap: var(--space-1);
}

.query-result-view__view-btn,
.query-result-view__export-btn,
.query-result-view__retry {
	padding: var(--space-1) var(--space-2);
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
	padding: var(--space-3);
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
	padding: var(--space-1) var(--space-2);
	border-bottom: 1px solid var(--border-default);
	text-align: left;
}

.query-result-view__graph {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: 0;
	list-style: none;
	font-size: var(--font-size-sm);
}

.query-result-view__edge {
	display: flex;
	align-items: center;
	gap: var(--space-2);
}

.query-result-view__node {
	padding: var(--space-1) var(--space-2);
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
