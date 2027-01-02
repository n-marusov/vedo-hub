<!-- @ctx: SPARQL page per design/gui-tree.yaml SPARQLPage -->
<template>
  <ProjectPage
    class="spq-page"
    :aria-label="pageLabel"
    :icon="Search"
    :title="pageTitle"
    :hint="pageHint"
    :breadcrumbs="breadcrumbs"
  >
    <template #actions>
      <StatusBadge :label="t('sparql.readonly_note')" tone="info" />
    </template>

    <ProjectContextBar
      class="spq-context"
      :aria-label="t('sparql.ontology_context')"
      :items="contextItems"
    />

    <div class="spq-controls">
      <SegmentedControl
        v-model="queryLanguage"
        data-testid="query-language-switch"
        :label="t('sparql.language_label')"
        :options="languageOptions"
      />
      <LlmPolicyIndicator
        v-if="nlPolicy"
        :external-provider="nlPolicy.external_provider"
        :visibility="nlPolicy.ontology_visibility"
        :provider-name="activeProvider || nlPolicy.provider_name"
        :blocked="nlBlocked || !nlPolicy.available"
      />
      <Select
        v-if="showProviderSelector"
        v-model="selectedProvider"
        data-testid="llm-provider-selector"
        :label="t('sparql.llm_provider_label')"
        :data-tooltip="t('ui_tooltips.sparql_provider')"
        hide-label
        :options="providerOptions"
      />
      <div class="spq-nl ui-form-inline">
        <input
          v-model="nlQuestion"
          class="ui-input spq-nl__input"
          type="text"
          data-testid="sparql-nl-question"
          :aria-label="t('sparql.nl_placeholder')"
          :data-tooltip="t('ui_tooltips.sparql_nl_question')"
          :placeholder="t('sparql.nl_placeholder')"
          :disabled="nlDisabled"
        />
        <GhostButton
          data-testid="sparql-nl-button"
          :disabled="nlDisabled"
          :data-tooltip="t('ui_tooltips.sparql_nl_button')"
          @click="onNlClick"
        >
          🎤 {{ t('sparql.nl_button') }}
        </GhostButton>
        <GhostButton
          v-if="nlConsent.granted.value"
          data-testid="sparql-nl-withdraw"
          :data-tooltip="t('ui_tooltips.sparql_withdraw_consent')"
          @click="onWithdrawConsent"
        >
          {{ t('sparql.nl_dialog_withdraw') }}
        </GhostButton>
      </div>
    </div>
    <p v-if="nlError" class="spq-nl-error" role="alert" data-testid="sparql-nl-error">{{ nlError }}</p>

    <div class="spq-workspace">
      <aside class="spq-side">
        <SparqlBuilder
          v-if="queryLanguage === 'sparql'"
          :classes="classes"
          :properties="properties"
          :disabled="schemaLoading"
          @update:query="onBuilderQuery"
        />
        <CypherBuilder
          v-else
          :classes="classes"
          :relationship-types="relationshipTypes"
          :disabled="schemaLoading"
          @update:query="onBuilderQuery"
        />
        <div v-if="schemaError" class="spq-schema-error" data-testid="spq-schema-error">
          <ErrorState
            :title="t('common.load_error')"
            :message="schemaError"
            :retry-label="t('common.retry')"
            retry-testid="spq-schema-retry"
            @retry="loadSchema"
          />
        </div>
        <SavedQueryLibrary
          :queries="savedQueries"
          :loading="savedLoading"
          :error="savedError"
          :saving="savedSaving"
          @load="onLoadSavedQuery"
          @save="onSaveQuery"
          @remove="onRemoveSavedQuery"
          @retry="loadSavedQueries"
        />
      </aside>

      <Panel class="spq-editor" flush>
        <SPARQLQueryEditor
          :query="queryText"
          :loading="loading"
          :results="resultsData"
          :show-results="false"
          @update:query="queryText = $event"
          @run="onRunQuery"
          @format="onFormatQuery"
          @export="onExportQuery"
        />
      </Panel>
    </div>

    <div v-if="loading" class="spq-loading" role="status" aria-live="polite" aria-busy="true">
      <span class="spq-loading-text">{{ t('sparql.executing') }}</span>
      <Skeleton :lines="1" :height="12" :width="35" />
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

    <NlQueryOptInDialog
      :open="nlDialogOpen"
      :ontology-name="projectLabel"
      :visibility="nlPolicy?.ontology_visibility || 'private'"
      :provider-name="activeProvider"
      @allow="onAllowNl"
      @cancel="onCancelNl"
    />

    <div v-if="error" class="spq-error" data-testid="spq-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="spq-retry"
        @retry="onRunQuery()"
      />
    </div>
  </ProjectPage>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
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
import type { QueryResult } from '@/api/query-result'
import {
  type NlQueryPolicy,
  executeCypher,
  executeSparql,
  fetchNlQueryPolicy,
  generateNlQuery
} from '@/api/sparql'
import { getSession } from '@/auth/session'
import ProjectContextBar, { type ContextBarItem } from '@/components/layout/ProjectContextBar.vue'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import SegmentedControl from '@/components/layout/SegmentedControl.vue'
import CypherBuilder from '@/components/organisms/CypherBuilder.vue'
import LlmPolicyIndicator from '@/components/organisms/LlmPolicyIndicator.vue'
import NlQueryOptInDialog from '@/components/organisms/NlQueryOptInDialog.vue'
import QueryResultView from '@/components/organisms/QueryResultView.vue'
import SPARQLQueryEditor from '@/components/organisms/SPARQLQueryEditor.vue'
import SavedQueryLibrary from '@/components/organisms/SavedQueryLibrary.vue'
import SparqlBuilder from '@/components/organisms/SparqlBuilder.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import StatusBadge from '@/components/ui-kit/StatusBadge.vue'
import { useI18n } from '@/composables/useI18n'
import { useNlQueryConsent } from '@/composables/useNlQueryConsent'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
import { type SparqlExportFormat, downloadSparqlResults } from '@/utils/sparql-export'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Folder, GitBranch, Search } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const projectId = computed(() => String(route.params.id ?? ''))
const { projectLabel, projectBreadcrumbs } = useProjectBreadcrumbs(projectId)
const pageTitle = computed(() =>
  queryLanguage.value === 'cypher' ? t('sparql.cypher_title') : t('sparql.title')
)
const pageHint = computed(() =>
  queryLanguage.value === 'cypher' ? t('sparql.cypher_page_hint') : t('sparql.page_hint')
)
const pageLabel = computed(() =>
  queryLanguage.value === 'cypher' ? t('sparql.cypher_page_label') : t('sparql.page_label')
)
const breadcrumbs = computed(() => [...projectBreadcrumbs.value, { label: pageTitle.value }])
const branch = computed(() => String(route.query.branch ?? route.query.ref ?? 'main'))
const commit = computed(() => (route.query.commit ? String(route.query.commit) : ''))
const contextItems = computed<ContextBarItem[]>(() => {
  const items: ContextBarItem[] = [
    { icon: Folder, text: t('sparql.querying_ontology') },
    { badge: projectLabel.value, primary: true, testid: 'spq-project-id' },
    { icon: GitBranch, badge: branch.value, testid: 'spq-branch' }
  ]
  if (commit.value) items.push({ badge: commit.value, testid: 'spq-commit' })
  return items
})

const error = ref<string | null>(null)
const queryText = ref('')
const queryLanguage = ref<'sparql' | 'cypher'>('sparql')
const results = ref<QueryResult | null>(null)
const loading = ref(false)
const languageOptions = computed(() => [
  {
    value: 'sparql',
    label: t('sparql.language_sparql'),
    tooltip: t('ui_tooltips.sparql_language_sparql')
  },
  {
    value: 'cypher',
    label: t('sparql.language_cypher'),
    tooltip: t('ui_tooltips.sparql_language_cypher')
  }
])
watch(
  queryLanguage,
  (language, previous) => {
    if (language === previous) return
    queryText.value = ''
    results.value = null
    error.value = null
    logUiEvent('query.language.changed', { dialect: language }, 'debug')
  },
  { flush: 'sync' }
)

const classes = ref<IntrospectionClass[]>([])
const properties = ref<IntrospectionProperty[]>([])
const relationshipTypes = ref<string[]>([])
const schemaLoading = ref(false)
const schemaError = ref<string | null>(null)

const nlPolicy = ref<NlQueryPolicy | null>(null)
const nlQuestion = ref('')
const nlDialogOpen = ref(false)
const nlGenerating = ref(false)
const nlError = ref<string | null>(null)
const selectedProvider = ref('')
const session = getSession()
const nlConsentUser = session
  ? `${session.tenantId || 'tenant'}:${session.userId || 'user'}`
  : 'anon'
const consentOntologyId = ref(projectId.value)
const nlConsent = useNlQueryConsent(projectId, consentOntologyId, nlConsentUser)
const activeProvider = computed(() => selectedProvider.value || nlPolicy.value?.provider_name || '')
const nlBlocked = computed(() =>
  Boolean(nlPolicy.value?.external_provider && !nlPolicy.value.external_allowed)
)
const nlDisabled = computed(
  () => !nlPolicy.value?.available || nlBlocked.value || nlGenerating.value
)
const showProviderSelector = computed(() => {
  const providers = nlPolicy.value?.providers ?? []
  return Boolean(
    nlPolicy.value?.external_provider && nlPolicy.value.external_allowed && providers.length > 1
  )
})
const providerOptions = computed(() =>
  (nlPolicy.value?.providers ?? []).map((provider) => ({
    value: provider.id,
    label: provider.label
  }))
)

const savedQueries = ref<SavedQuery[]>([])
const savedLoading = ref(false)
const savedError = ref<string | null>(null)
const savedSaving = ref(false)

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
    relationshipTypes.value = fragment.relationship_types
  } catch (err) {
    schemaError.value = describeApiError(err, t, 'sparql')
    logUiEvent(
      'sparql.schema.failed',
      { projectId: projectId.value, errorCode: errorCodeOf(err) },
      'warn'
    )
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
    savedError.value = describeApiError(err, t, 'sparql')
  } finally {
    savedLoading.value = false
  }
}

async function loadNlPolicy(): Promise<void> {
  if (!projectId.value) return
  try {
    const policy = await fetchNlQueryPolicy(projectId.value)
    consentOntologyId.value = policy.ontology_id || projectId.value
    nlPolicy.value = policy
    selectedProvider.value = policy.default_provider || policy.provider_name
  } catch (err) {
    nlPolicy.value = null
    logUiEvent(
      'sparql.nl_policy.failed',
      { projectId: projectId.value, errorCode: errorCodeOf(err) },
      'debug'
    )
  }
}

onMounted(() => {
  void loadSchema()
  void loadSavedQueries()
  void loadNlPolicy()
})

function onBuilderQuery(q: string): void {
  queryText.value = q
  error.value = null
  logUiEvent(
    queryLanguage.value === 'cypher' ? 'cypher.builder.generated' : 'sparql.builder.generated',
    { dialect: queryLanguage.value, length: q.length }
  )
}

function onLoadSavedQuery(item: {
  id: string
  name: string
  query_text: string
  dialect?: string
}): void {
  queryLanguage.value = item.dialect === 'cypher' ? 'cypher' : 'sparql'
  queryText.value = item.query_text
  error.value = null
  logUiEvent('sparql.saved_query.loaded', { id: item.id })
}

async function onSaveQuery(payload: {
  name: string
  visibility: 'private' | 'project'
}): Promise<void> {
  if (!queryText.value.trim()) {
    savedError.value = t('sparql.save_requires_query')
    return
  }
  savedSaving.value = true
  savedError.value = null
  try {
    const created = await createSavedQuery(projectId.value, {
      name: payload.name,
      dialect: queryLanguage.value,
      query_text: queryText.value,
      visibility: payload.visibility
    })
    savedQueries.value = [...savedQueries.value, created]
    logUiEvent('sparql.saved_query.created', { id: created.id })
  } catch (err) {
    savedError.value = describeApiError(err, t, 'sparql')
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
    savedError.value = describeApiError(err, t, 'sparql')
  }
}

async function onRunQuery(q?: string): Promise<void> {
  const sparqlQuery = q || queryText.value
  if (!sparqlQuery || !sparqlQuery.trim()) return

  error.value = null
  loading.value = true

  const dialect = queryLanguage.value
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: dialect === 'cypher' ? 'cypher.query.executing' : 'sparql.query.executing',
      ontologyId: projectId.value,
      branch: branch.value,
      queryLength: sparqlQuery.length,
      ts: new Date().toISOString()
    })
  )

  try {
    // REST call — goes through API Gateway DoS protection (CircuitBreakerMiddleware).
    const data =
      dialect === 'cypher'
        ? await executeCypher({
            ontologyId: projectId.value,
            query: sparqlQuery,
            limit: 100,
            offset: 0
          })
        : await executeSparql({
            ontologyId: projectId.value,
            query: sparqlQuery,
            limit: 100,
            offset: 0
          })

    results.value = data
    logUiEvent(
      dialect === 'cypher' ? 'cypher.query.executed' : 'sparql.query.executed',
      {
        ontologyId: projectId.value,
        dialect,
        queryLength: sparqlQuery.length,
        rowCount: data.total,
        executionTimeMs: data.executionTimeMs
      },
      'debug'
    )
  } catch (err) {
    const mapped = mapApiError(err)
    const message =
      mapped.domainCode === 'GATEWAY-QUERY-READONLY'
        ? t('sparql.readonly_error')
        : describeApiError(err, t, 'sparql')
    error.value = message
    results.value = null
    logUiEvent(
      dialect === 'cypher' ? 'cypher.query.failed' : 'sparql.query.failed',
      { ontologyId: projectId.value, dialect, errorCode: errorCodeOf(err) },
      'debug'
    )
  } finally {
    loading.value = false
  }
}

function onExportQuery(_q: string, format: SparqlExportFormat): void {
  if (!results.value) return
  onExportResults(format)
}

async function runNl(): Promise<void> {
  const question = nlQuestion.value.trim()
  if (!question || !nlPolicy.value?.available || nlBlocked.value) return
  if (question.length > (nlPolicy.value.max_length || 2000)) {
    nlError.value = t('sparql.nl_query_too_long')
    return
  }
  nlGenerating.value = true
  nlError.value = null
  try {
    const response = await generateNlQuery(projectId.value, {
      query: question,
      dialect: queryLanguage.value,
      provider: activeProvider.value,
      consent: !nlPolicy.value.external_provider || nlConsent.granted.value
    })
    queryText.value = response.query
    logUiEvent(
      'nl_query.generated',
      { dialect: response.dialect, length: response.query.length },
      'debug'
    )
  } catch (err) {
    nlError.value = describeApiError(err, t, 'sparql')
    logUiEvent('nl_query.failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    nlGenerating.value = false
  }
}

function onNlClick(): void {
  if (!nlPolicy.value?.available || nlBlocked.value) return
  if (nlPolicy.value.external_provider && !nlConsent.granted.value) {
    nlDialogOpen.value = true
    return
  }
  void runNl()
}

async function onAllowNl(): Promise<void> {
  await nlConsent.grant(activeProvider.value)
  nlDialogOpen.value = false
  logUiEvent('nl_query.opt_in', { provider: activeProvider.value }, 'debug')
  await runNl()
}

async function onCancelNl(): Promise<void> {
  await nlConsent.deny(activeProvider.value)
  nlDialogOpen.value = false
  logUiEvent('nl_query.opt_in', { decision: 'denied', provider: activeProvider.value }, 'debug')
}

async function onWithdrawConsent(): Promise<void> {
  await nlConsent.withdraw(activeProvider.value)
  logUiEvent('nl_query.withdrawn', { provider: activeProvider.value }, 'debug')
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
  const isCypher = queryLanguage.value === 'cypher'
  const keywordPattern = isCypher
    ? /\b(match|optional\s+match|where|return|order\s+by|limit|skip|with|unwind|distinct|as|desc|asc|and|or|not|in|is|null|true|false)\b/gi
    : /\b(select|where|filter|limit|offset|order\s+by|group\s+by|having|optional|union|minus|bind|values|distinct|reduced|as|desc|asc|prefix|base|construct|describe|ask|from|named|graph|service|sameTerm|isIRI|isBlank|isLiteral|str|lang|datatype|bound|if|coalesce|exists|not\s+exists|in|not\s+in|replace|regex|substr|strlen|ucase|lcase|encode_for_uri|contains|strstarts|strends|abs|round|ceil|floor|rand|now|year|month|day|hours|minutes|seconds|timezone|tz|md5|sha1|sha256|sha384|sha512|true|false|a)\b/gi
  const clausePattern = isCypher
    ? /(OPTIONAL MATCH|MATCH|WHERE|RETURN|ORDER BY|LIMIT|SKIP|WITH|UNWIND)\s/g
    : /(SELECT|WHERE|FILTER|LIMIT|OFFSET|ORDER BY|GROUP BY|HAVING|OPTIONAL|UNION|MINUS|BIND|VALUES|DISTINCT|REDUCED|PREFIX|BASE|CONSTRUCT|DESCRIBE|ASK|FROM|NAMED|GRAPH|SERVICE)\s/g
  const formatted = q
    .replace(/\s+/g, ' ')
    .trim()
    .replace(keywordPattern, (match: string) => match.toUpperCase())
    .replace(clausePattern, '\n$1 ')
    .replace(/\n\s*\n/g, '\n')
  queryText.value = formatted
  error.value = null

  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: isCypher ? 'cypher.query.formatted' : 'sparql.query.formatted',
      ts: new Date().toISOString()
    })
  )
}
</script>

<style scoped>
.spq-workspace {
  display: grid;
  grid-template-columns: minmax(240px, 320px) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}

.spq-side {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-width: 0;
}

.spq-schema-error {
  margin: 0;
}

.spq-editor {
  overflow: hidden;
  min-width: 0;
}

.spq-error {
  margin: 0;
}

.muted { color: var(--text-muted); }

.spq-loading {
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--primary-muted);
  border: 1px solid var(--primary-border);
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.spq-loading :deep(.skeleton) {
  width: 140px;
}

.spq-loading-text {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--primary-text);
}

.query-results-table {
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-default);
  background: var(--card);
  overflow: hidden;
  padding: var(--space-3);
}

@media (max-width: 1023px) {
  .spq-workspace { grid-template-columns: minmax(0, 1fr); }
}
</style>
