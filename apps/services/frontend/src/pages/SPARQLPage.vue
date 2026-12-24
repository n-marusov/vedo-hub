<!-- @ctx: SPARQL page per design/gui-tree.yaml SPARQLPage -->
<template>
  <div class="spq-page" role="main" :aria-label="t('sparql.page_label')">
    <section class="spq-title-row">
      <div class="spq-title-wrap">
        <Search :size="20" class="spq-title-icon" />
        <h1 class="spq-title">{{ t('sparql.title') }}</h1>
      </div>
      <span class="spq-readonly">{{ t('sparql.readonly_note') }}</span>
    </section>

    <section class="spq-context" :aria-label="t('sparql.ontology_context')">
      <Folder :size="14" class="muted" />
      <span class="context-label">{{ t('sparql.querying_ontology') }}</span>
      <span class="context-badge context-badge--primary" data-testid="spq-project-id">{{ projectId }}</span>
      <GitBranch :size="14" class="muted" />
      <span class="context-badge" data-testid="spq-branch">{{ branch }}</span>
      <span v-if="commit" class="context-badge" data-testid="spq-commit">{{ commit }}</span>
    </section>

    <div class="spq-workspace">
      <aside class="spq-side">
        <SparqlBuilder
          :classes="classes"
          :properties="properties"
          :disabled="schemaLoading"
          @update:query="onBuilderQuery"
        />
        <p v-if="schemaError" class="spq-schema-error" role="alert">{{ schemaError }}</p>
        <SavedQueryLibrary
          :queries="savedQueries"
          :loading="savedLoading"
          :error="savedError"
          :saving="savedSaving"
          @load="onLoadSavedQuery"
          @save="onSaveQuery"
          @remove="onRemoveSavedQuery"
        />
      </aside>

      <section class="spq-editor card">
        <SPARQLQueryEditor
          :query="queryText"
          :loading="loading"
          :error="error"
          :results="resultsData"
          :show-results="false"
          @update:query="queryText = $event"
          @run="onRunQuery"
          @format="onFormatQuery"
          @export="onExportQuery"
        />
      </section>
    </div>

    <div v-if="loading" class="spq-loading" role="status" aria-live="polite">
      <span class="spq-loading-text">{{ t('sparql.executing') }}</span>
    </div>

    <div v-if="results" class="query-results-table">
      <QueryResultView
        :columns="results.columns"
        :rows="results.rows"
        :total="results.total"
        :execution-time-ms="results.executionTimeMs"
        :loading="loading"
        :error="error"
        @export="onExportResults"
        @retry="onRunQuery()"
      />
    </div>

    <p v-if="error && !results" class="spq-error" role="alert" aria-live="assertive">{{ error }}</p>
  </div>
</template>

<script setup lang="ts">
// @aif — Migrated from Apollo GraphQL `SPARQL_EXECUTE_QUERY` (sparqlQuery resolver)
// to REST `POST /api/v1/sparql`. Per ADR-DES.API.rest-graphql-mutation-boundary.md,
// SPARQL execution is REST-only so it goes through the gateway DoS defenses
// (CircuitBreakerMiddleware, rate limiting, query complexity checks).
import {
  type IntrospectionClass,
  type IntrospectionProperty,
  type SavedQuery,
  createSavedQuery,
  deleteSavedQuery,
  fetchIntrospection,
  listSavedQueries
} from '@/api/query-library'
import { executeSparql } from '@/api/sparql'
import QueryResultView from '@/components/organisms/QueryResultView.vue'
import SPARQLQueryEditor from '@/components/organisms/SPARQLQueryEditor.vue'
import SavedQueryLibrary from '@/components/organisms/SavedQueryLibrary.vue'
import SparqlBuilder from '@/components/organisms/SparqlBuilder.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { type SparqlExportFormat, downloadSparqlResults } from '@/utils/sparql-export'
import { logUiEvent } from '@/utils/structured-logger'
import { Folder, GitBranch, Search } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const projectId = computed(() => String(route.params.id ?? ''))
const branch = computed(() => String(route.query.branch ?? route.query.ref ?? 'main'))
const commit = computed(() => (route.query.commit ? String(route.query.commit) : ''))

const error = ref<string | null>(null)
const queryText = ref('')
const results = ref<{
  columns: string[]
  rows: unknown[][]
  total: number
  executionTimeMs: number
} | null>(null)
const loading = ref(false)

const classes = ref<IntrospectionClass[]>([])
const properties = ref<IntrospectionProperty[]>([])
const schemaLoading = ref(false)
const schemaError = ref<string | null>(null)

const savedQueries = ref<SavedQuery[]>([])
const savedLoading = ref(false)
const savedError = ref<string | null>(null)
const savedSaving = ref(false)

const { addError } = useErrorPresentation()

// Transform REST columns/rows format → SPARQL JSON format (head.vars / results.bindings)
const resultsData = computed(() => {
  if (!results.value) return undefined
  const r = results.value
  return {
    head: { vars: r.columns },
    results: {
      bindings: r.rows.map((row) => {
        const binding: Record<string, { value: string }> = {}
        r.columns.forEach((col, idx) => {
          binding[col] = {
            value: row[idx] !== null && row[idx] !== undefined ? String(row[idx]) : ''
          }
        })
        return binding
      })
    },
    total_results: r.total,
    execution_time_ms: r.executionTimeMs
  }
})

async function loadSchema(): Promise<void> {
  if (!projectId.value) return
  schemaLoading.value = true
  schemaError.value = null
  try {
    const fragment = await fetchIntrospection(projectId.value, branch.value)
    classes.value = fragment.classes
    properties.value = fragment.properties
  } catch (err) {
    schemaError.value = err instanceof Error ? err.message : String(err)
    logUiEvent('sparql.schema.failed', { projectId: projectId.value })
  } finally {
    schemaLoading.value = false
  }
}

async function loadSavedQueries(): Promise<void> {
  if (!projectId.value) return
  savedLoading.value = true
  savedError.value = null
  try {
    savedQueries.value = await listSavedQueries(projectId.value)
  } catch (err) {
    savedError.value = err instanceof Error ? err.message : String(err)
  } finally {
    savedLoading.value = false
  }
}

onMounted(() => {
  void loadSchema()
  void loadSavedQueries()
})

function onBuilderQuery(q: string): void {
  queryText.value = q
  error.value = null
  logUiEvent('sparql.builder.generated', { length: q.length })
}

function onLoadSavedQuery(item: {
  id: string
  name: string
  query_text: string
}): void {
  queryText.value = item.query_text
  error.value = null
  logUiEvent('sparql.saved_query.loaded', { id: item.id })
}

async function onSaveQuery(name: string): Promise<void> {
  if (!queryText.value.trim()) {
    savedError.value = t('sparql.save_requires_query')
    return
  }
  savedSaving.value = true
  savedError.value = null
  try {
    const created = await createSavedQuery(projectId.value, {
      name,
      dialect: 'sparql',
      query_text: queryText.value,
      visibility: 'private'
    })
    savedQueries.value = [...savedQueries.value, created]
    logUiEvent('sparql.saved_query.created', { id: created.id })
  } catch (err) {
    savedError.value = err instanceof Error ? err.message : String(err)
  } finally {
    savedSaving.value = false
  }
}

async function onRemoveSavedQuery(id: string): Promise<void> {
  savedError.value = null
  try {
    await deleteSavedQuery(projectId.value, id)
    savedQueries.value = savedQueries.value.filter((q) => q.id !== id)
  } catch (err) {
    savedError.value = err instanceof Error ? err.message : String(err)
  }
}

async function onRunQuery(q?: string): Promise<void> {
  const sparqlQuery = q || queryText.value
  if (!sparqlQuery || !sparqlQuery.trim()) return

  error.value = null
  loading.value = true

  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'sparql.query.executing',
      ontologyId: projectId.value,
      branch: branch.value,
      queryLength: sparqlQuery.length,
      ts: new Date().toISOString()
    })
  )

  try {
    // REST call — goes through API Gateway DoS protection (CircuitBreakerMiddleware).
    const data = await executeSparql({
      ontologyId: projectId.value,
      query: sparqlQuery,
      limit: 100,
      offset: 0
    })

    results.value = {
      columns: data.columns || [],
      rows: data.rows || [],
      total: data.total || 0,
      executionTimeMs: data.executionTimeMs || 0
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    error.value = message
    addError('SPARQL_EXECUTION_ERROR', message)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'sparql.query.failed',
        ontologyId: projectId.value,
        error: message,
        ts: new Date().toISOString()
      })
    )
  } finally {
    loading.value = false
  }
}

function onExportQuery(_q: string, format: SparqlExportFormat): void {
  if (!results.value) return
  onExportResults(format)
}

function onExportResults(format: string): void {
  if (!results.value) return
  const normalized: SparqlExportFormat = format === 'json' || format === 'turtle' ? format : 'csv'
  downloadSparqlResults(results.value, normalized)
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'SPARQL.export',
      format: normalized,
      rows: results.value.total,
      ts: new Date().toISOString()
    })
  )
}

function onFormatQuery(q: string): void {
  if (!q || !q.trim()) return
  // Simple SPARQL formatting — uppercase keywords, normalize whitespace, newlines before clauses
  const formatted = q
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /\b(select|where|filter|limit|offset|order\s+by|group\s+by|having|optional|union|minus|bind|values|distinct|reduced|as|desc|asc|prefix|base|construct|describe|ask|from|named|graph|service|sameTerm|isIRI|isBlank|isLiteral|str|lang|datatype|bound|if|coalesce|exists|not\s+exists|in|not\s+in|replace|regex|substr|strlen|ucase|lcase|encode_for_uri|contains|strstarts|strends|abs|round|ceil|floor|rand|now|year|month|day|hours|minutes|seconds|timezone|tz|md5|sha1|sha256|sha384|sha512|true|false|a)\b/gi,
      (match: string) => match.toUpperCase()
    )
    .replace(
      /(SELECT|WHERE|FILTER|LIMIT|OFFSET|ORDER BY|GROUP BY|HAVING|OPTIONAL|UNION|MINUS|BIND|VALUES|DISTINCT|REDUCED|PREFIX|BASE|CONSTRUCT|DESCRIBE|ASK|FROM|NAMED|GRAPH|SERVICE)\s/g,
      '\n$1 '
    )
    .replace(/\n\s*\n/g, '\n')
  queryText.value = formatted
  error.value = null

  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'sparql.query.formatted',
      ts: new Date().toISOString()
    })
  )
}
</script>

<style scoped>
.spq-page {
  padding: 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.spq-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-bottom: 16px;
}

.spq-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.spq-title-icon { color: var(--primary); }

.spq-title {
  margin: 0;
  font-family: var(--font-family-mono);
  font-size: 20px;
  font-weight: 600;
}

.spq-readonly {
  border-radius: 999px;
  border: 1px solid var(--info);
  color: var(--info);
  font-family: var(--font-family-mono);
  font-size: 11px;
  padding: 4px 10px;
}

.spq-context {
  border-radius: 6px;
  background: var(--surface-hover);
  padding: 8px 12px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.context-label {
  color: var(--muted-foreground);
  font-family: var(--font-family-mono);
  font-size: 12px;
}

.context-badge {
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-sunken);
  padding: 2px 8px;
  font-family: var(--font-family-mono);
  font-size: 11px;
}

.context-badge--primary {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.spq-workspace {
  display: grid;
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
  gap: 16px;
  align-items: start;
}

.spq-side {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.spq-schema-error {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--status-error);
}

.spq-editor {
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--card);
  overflow: hidden;
}

.spq-error {
  margin: 0;
  color: var(--destructive);
  font-family: var(--font-family-mono);
  font-size: 13px;
}

.card {
  border-radius: 12px;
}

.muted { color: var(--muted-foreground); }

.spq-loading {
  padding: 12px 16px;
  border-radius: 8px;
  background: var(--primary-muted);
  border: 1px solid var(--primary-border);
  display: flex;
  align-items: center;
  gap: 8px;
}

.spq-loading-text {
  font-family: var(--font-family-mono);
  font-size: 13px;
  color: var(--info);
}

.query-results-table {
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--card);
  overflow: hidden;
  padding: 12px;
}

@media (max-width: 900px) {
  .spq-page { padding: 16px; }
  .spq-title-row { flex-direction: column; align-items: flex-start; gap: 10px; }
  .spq-context { flex-wrap: wrap; }
  .spq-workspace { grid-template-columns: 1fr; }
}
</style>
