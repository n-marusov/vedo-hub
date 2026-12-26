<!-- @ctx: Versioning page per design/gui-tree.yaml VersioningPage (Commits/Branches/Compare/Tags/Repository Graph/Merge Requests) -->
<template>
  <PageShell class="version-page" :aria-label="t('versioning.page_label')">
    <PageHeader
      :icon="GitBranch"
      :title="titles[view] || t('versioning.title_commits')"
      :hint="t('versioning.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: { name: 'ontology-workspace', params: { id: ontologyId } } },
        { label: titles[view] || t('versioning.title_commits') }
      ]"
    >
      <template v-if="view === 'commits'" #actions>
        <span class="branch-badge">{{ currentBranch }}</span>
      </template>
    </PageHeader>

    <section class="version-tabs ver-tabs" role="tablist" :aria-label="t('versioning.tabs_label')">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        :class="['tab', { 'tab--active': tab.id === view }]"
        type="button"
        role="tab"
        :aria-selected="tab.id === view"
        @click="go(tab.id)"
        @keydown.left.prevent="onArrowLeft($event)"
        @keydown.right.prevent="onArrowRight($event)"
      >
        {{ tab.label }}
        </button>
      </section>

      <!-- Loading state -->
    <div
      v-if="loading"
      class="version-loading loading-indicator"
      role="status"
      aria-busy="true"
      data-testid="versioning-loading"
    >
      <span class="sr-only">{{ t('common.loading') }}</span>
      <Skeleton v-for="n in 3" :key="n" :lines="1" :height="16" :width="80" />
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="version-error" data-testid="versioning-error">
      <ErrorState
        :title="error === t('merge_requests.planned_notice') ? t('merge_requests.title') : t('versioning.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="versioning-retry"
        @retry="refetchAll"
      />
    </div>

    <!-- Empty states per view -->
    <div v-else-if="view === 'commits' && commits.length === 0" class="version-empty" data-testid="versioning-commits-empty">
      <EmptyState :title="t('commits.no_commits')" :description="t('versioning.no_commits_hint')">
        <template #actions>
          <router-link
            class="version-empty__link"
            :to="{ name: 'ontology-workspace', params: { id: ontologyId } }"
          >
            {{ t('overview.open_workspace') }}
          </router-link>
        </template>
      </EmptyState>
    </div>
    <div v-else-if="view === 'branches' && branches.length === 0" class="version-empty" data-testid="versioning-branches-empty">
      <EmptyState :title="t('versioning.empty_branches')" :description="t('versioning.empty_branches_hint')">
        <template #actions>
          <button class="retry-btn" type="button" @click="refetchAll">{{ t('common.refresh') }}</button>
        </template>
      </EmptyState>
    </div>
    <div v-else-if="view === 'tags' && tags.length === 0" class="version-empty" data-testid="versioning-tags-empty">
      <EmptyState :title="t('versioning.empty_tags')" :description="t('versioning.empty_tags_hint')">
        <template #actions>
          <button class="retry-btn" type="button" @click="refetchAll">{{ t('common.refresh') }}</button>
        </template>
      </EmptyState>
    </div>
    <div v-else-if="view === 'graph' && graphNodes.length === 0" class="version-empty" data-testid="versioning-graph-empty">
      <EmptyState :title="t('versioning.empty_graph')" :description="t('versioning.empty_graph_hint')">
        <template #actions>
          <button class="retry-btn" type="button" @click="refetchAll">{{ t('common.refresh') }}</button>
        </template>
      </EmptyState>
    </div>
    <div v-else-if="view === 'merge_requests' && mrData.length === 0" class="version-empty" data-testid="versioning-mr-empty">
      <EmptyState
        :title="t('versioning.empty_merge_requests')"
        :description="t('versioning.empty_merge_requests_hint')"
      >
        <template #actions>
          <button class="retry-btn" type="button" @click="refetchAll">{{ t('common.refresh') }}</button>
        </template>
      </EmptyState>
    </div>

    <!-- Data state -->
    <template v-else>
      <section v-if="view === 'commits'" class="filter-row">
        <div class="filter-box">
          <GitBranch :size="14" class="muted" aria-hidden="true" />
          <Select
            v-model="commitBranchFilter"
            class="filter-select"
            hide-label
            :label="t('versioning.branch_filter_label')"
            :options="[
              { value: '', label: t('versioning.all_branches') },
              ...branchesData.map((branch) => ({ value: branch.id, label: branch.name }))
            ]"
          />
        </div>
        <span class="fill"></span>
        <div class="filter-box">
          <User :size="14" class="muted" aria-hidden="true" />
          <Select
            v-model="commitAuthorFilter"
            class="filter-select"
            hide-label
            :label="t('versioning.author_filter_label')"
            :options="[
              { value: '', label: t('versioning.all_authors') },
              ...commitAuthors.map((author) => ({ value: author, label: author }))
            ]"
          />
        </div>
        <div class="filter-box filter-box--wide">
          <Search :size="14" class="muted" aria-hidden="true" />
          <input
            v-model="commitSearch"
            class="filter-input"
            type="search"
            :placeholder="t('versioning.search_message')"
            :aria-label="t('versioning.search_message')"
          />
        </div>
      </section>

      <section class="version-card">
        <CommitHistory v-if="view === 'commits'" :commits="commits" />
        <BranchList v-else-if="view === 'branches'" :branches="branches" />
        <SemanticDiffView
          v-else-if="view === 'compare'"
          :changes="semanticChanges"
          :base-ref="compareBase"
          :target-ref="compareTarget"
          :loading="compareLoading"
          :error="compareError"
          :compare-id="`${compareBase}..${compareTarget}`"
          :ontology-id="String(ontologyId)"
          :show-create-mr="true"
          @swap="handleCompareSwap"
          @retry="fetchCompare"
          @create-mr="handleCreateMr"
        />
        <TagList v-else-if="view === 'tags'" :tags="tags" />
        <RepositoryGraph v-else-if="view === 'graph'" :nodes="graphNodes" />
        <MergeRequests v-else :merge-requests="mrData" />
      </section>
    </template>
  </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { type MergeRequestInfo, listMergeRequests } from '@/api/merge-requests'
import {
  type BranchInfo,
  type CommitSummary,
  type TagInfo,
  compareRevisions,
  listBranches,
  listCommits,
  listTags
} from '@/api/versioning'
import { GRAPH_NEIGHBORHOOD_QUERY } from '@/apollo/queries'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import BranchList from '@/components/organisms/BranchList.vue'
import CommitHistory from '@/components/organisms/CommitHistory.vue'
import MergeRequests from '@/components/organisms/MergeRequests.vue'
import RepositoryGraph from '@/components/organisms/RepositoryGraph.vue'
import SemanticDiffView from '@/components/organisms/SemanticDiffView.vue'
import TagList from '@/components/organisms/TagList.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import type { SemanticChange } from '@/types/diff'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { GitBranch, Search, User } from '@lucide/vue'
import { useQuery } from '@vue/apollo-composable'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const view = computed(() => String(route.params.view || 'commits'))
const ontologyId = computed(() => String(route.params.id))
const { label: projectLabel } = useProjectContext(ontologyId)

const tabs = [
  { id: 'commits', label: t('versioning.tab_commits') },
  { id: 'branches', label: t('versioning.tab_branches') },
  { id: 'compare', label: t('versioning.tab_compare') },
  { id: 'tags', label: t('versioning.tab_tags') },
  { id: 'graph', label: t('versioning.tab_graph') },
  { id: 'merge_requests', label: t('versioning.tab_merge_requests') }
]

function onArrowRight(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  const parent = target?.closest('.ver-tabs')
  if (!parent) return
  const buttons = Array.from(parent.querySelectorAll('button'))
  const idx = buttons.indexOf(target as HTMLButtonElement)
  if (idx < buttons.length - 1) buttons[idx + 1]?.focus()
}

function onArrowLeft(e: KeyboardEvent) {
  const target = e.target as HTMLElement
  const parent = target?.closest('.ver-tabs')
  if (!parent) return
  const buttons = Array.from(parent.querySelectorAll('button'))
  const idx = buttons.indexOf(target as HTMLButtonElement)
  if (idx > 0) buttons[idx - 1]?.focus()
}

const titles: Record<string, string> = {
  commits: t('versioning.title_commits'),
  branches: t('versioning.title_branches'),
  compare: t('versioning.title_compare'),
  tags: t('versioning.title_tags'),
  graph: t('versioning.title_graph'),
  merge_requests: t('versioning.title_merge_requests')
}

// ── REST Data (migrated from Apollo) ─────────────────────────────────────────────

const commitsLoading = ref(false)
const commitsError = ref<string | null>(null)
const commitsData = ref<CommitSummary[]>([])

const branchesLoading = ref(false)
const branchesError = ref<string | null>(null)
const branchesData = ref<BranchInfo[]>([])

const tagsLoading = ref(false)
const tagsError = ref<string | null>(null)
const tagsData = ref<TagInfo[]>([])

const mrLoading = ref(false)
const mrError = ref<string | null>(null)
const mrData = ref<MergeRequestInfo[]>([])
const commitBranchFilter = ref('')
const commitAuthorFilter = ref('')
const commitSearch = ref('')

const compareLoading = ref(false)
const compareError = ref<string | null>(null)
const compareBase = ref(typeof route.query.from === 'string' ? route.query.from : '')
const compareTarget = ref(typeof route.query.to === 'string' ? route.query.to : '')
const compareData = ref<{
  changes: Array<{
    entityLabel?: string
    entityId?: string
    entityType?: string
    changeType: string
    field?: string
    oldValue?: string | null
    newValue?: string | null
  }>
} | null>(null)

async function fetchCompare() {
  if (!compareBase.value || !compareTarget.value) return
  compareLoading.value = true
  compareError.value = null
  try {
    const result = await compareRevisions(ontologyId.value, compareBase.value, compareTarget.value)
    compareData.value = { changes: result.changes }
  } catch (e: unknown) {
    compareError.value = describeApiError(e, t, 'versioning')
    logUiEvent(
      'review.action_failed',
      { action: 'compare', errorKind: mapApiError(e).code },
      'warn'
    )
  } finally {
    compareLoading.value = false
  }
}

async function fetchCommits() {
  commitsLoading.value = true
  commitsError.value = null
  try {
    const result = await listCommits(ontologyId.value, undefined, 0, 50)
    commitsData.value = result.items
  } catch (e: unknown) {
    commitsError.value = describeApiError(e, t, 'versioning')
    logUiEvent(
      'review.action_failed',
      { action: 'load_commits', errorKind: mapApiError(e).code },
      'warn'
    )
  } finally {
    commitsLoading.value = false
  }
}

async function fetchBranches() {
  branchesLoading.value = true
  branchesError.value = null
  try {
    const result = await listBranches(ontologyId.value)
    branchesData.value = result.items
  } catch (e: unknown) {
    branchesError.value = describeApiError(e, t, 'versioning')
    logUiEvent(
      'review.action_failed',
      { action: 'load_branches', errorKind: mapApiError(e).code },
      'warn'
    )
  } finally {
    branchesLoading.value = false
  }
}

async function fetchTags() {
  tagsLoading.value = true
  tagsError.value = null
  try {
    tagsData.value = await listTags(ontologyId.value)
  } catch (e: unknown) {
    tagsError.value = describeApiError(e, t, 'versioning')
    logUiEvent(
      'review.action_failed',
      { action: 'load_tags', errorKind: mapApiError(e).code },
      'warn'
    )
  } finally {
    tagsLoading.value = false
  }
}

async function fetchMergeRequests() {
  mrLoading.value = true
  mrError.value = null
  try {
    mrData.value = await listMergeRequests({ projectId: ontologyId.value })
  } catch (e: unknown) {
    const mapped = mapApiError(e)
    mrError.value =
      mapped.code === 'unavailable'
        ? t('merge_requests.planned_notice')
        : describeApiError(e, t, 'versioning')
    logUiEvent(
      'review.action_failed',
      { action: 'load_merge_requests', errorKind: mapped.code },
      'warn'
    )
  } finally {
    mrLoading.value = false
  }
}

const commitAuthors = computed(() =>
  Array.from(new Set(commitsData.value.map((commit) => commit.authorName))).filter(Boolean)
)

onMounted(() => {
  fetchCommits()
  fetchBranches()
  fetchTags()
  if (view.value === 'compare') void fetchCompare()
  if (view.value === 'merge_requests') void fetchMergeRequests()
})

watch(view, (next) => {
  if (next === 'compare' && !compareData.value) void fetchCompare()
  if (next === 'merge_requests' && mrData.value.length === 0) {
    void fetchMergeRequests()
  }
})

// ── GraphQL (graph navigation — kept as-is) ────────────────────────────────────

const {
  result: graphResult,
  loading: graphLoading,
  error: graphError,
  refetch: refetchGraph
} = useQuery(
  GRAPH_NEIGHBORHOOD_QUERY,
  () => ({
    ontologyId: ontologyId.value,
    classId: '',
    depth: 2
  }),
  {
    fetchPolicy: 'cache-and-network',
    enabled: computed(() => view.value === 'graph')
  }
)

// ── Computed Data ───────────────────────────────────────────────────────────────

const commits = computed(() => {
  const selectedBranch = branchesData.value.find((branch) => branch.id === commitBranchFilter.value)
  const term = commitSearch.value.trim().toLowerCase()
  return commitsData.value
    .filter(
      (c) =>
        !commitBranchFilter.value ||
        c.branchId === commitBranchFilter.value ||
        c.branchId === selectedBranch?.name
    )
    .filter((c) => !commitAuthorFilter.value || c.authorName === commitAuthorFilter.value)
    .filter(
      (c) => !term || c.message.toLowerCase().includes(term) || c.id.toLowerCase().includes(term)
    )
    .map((c) => ({
      author: c.authorName,
      message: c.message,
      sha: c.id,
      date: c.createdAt,
      branch: branchLabel(c.branchId)
    }))
})

function branchLabel(branchId: string | undefined): string {
  if (!branchId) return '—'
  const byId = branchesData.value.find((branch) => branch.id === branchId)
  if (byId) return byId.name
  const byName = branchesData.value.find((branch) => branch.name === branchId)
  return byName ? byName.name : '—'
}

const branches = computed(() =>
  branchesData.value.map((b) => ({
    name: b.name,
    status: b.isProtected ? ('active' as const) : ('default' as const),
    lastCommit: b.headCommitId ?? ''
  }))
)

const tags = computed(() =>
  tagsData.value.map((t) => ({
    name: t.name,
    commit: t.commitId,
    description: t.message,
    updated: t.createdAt
  }))
)

const currentBranch = computed(() => {
  if (branchesData.value.length) {
    const active = branchesData.value.find((b) => b.isProtected)
    return active?.name || 'main'
  }
  return 'main'
})

const semanticChanges = computed<SemanticChange[]>(() => {
  const data = compareData.value
  if (!data?.changes?.length) return []
  return data.changes.map((c) => ({
    entityId: String(c.entityId || c.entityLabel || ''),
    entityType: String(c.entityType || 'entity'),
    entityLabel: String(c.entityLabel || c.entityId || ''),
    changeType: c.changeType,
    field: String(c.field || ''),
    oldValue: c.oldValue ?? null,
    newValue: c.newValue ?? null
  }))
})

function handleCompareSwap(payload: { base: string; target: string }): void {
  compareBase.value = payload.base
  compareTarget.value = payload.target
  void router.replace({
    name: 'ontology-versioning',
    params: { id: route.params.id, view: 'compare' },
    query: { from: payload.base, to: payload.target }
  })
  void fetchCompare()
}

function handleCreateMr(): void {
  void router.replace({
    name: 'ontology-versioning',
    params: { id: route.params.id, view: 'merge_requests' }
  })
}

const graphNodes = computed(() => {
  const data = graphResult.value?.graphNeighborhood
  if (!data?.nodes) return []
  return data.nodes.map((n: Record<string, unknown>, i: number) => ({
    sha: n.id,
    message: n.label,
    type: 'commit' as const,
    x: 120 + i * 80,
    y: 100 + i * 40
  }))
})

// ── Combined Loading / Error ────────────────────────────────────────────────────

const loading = computed(() => {
  if (view.value === 'commits') return commitsLoading.value
  if (view.value === 'branches') return branchesLoading.value
  if (view.value === 'tags') return tagsLoading.value
  if (view.value === 'compare') return compareLoading.value
  if (view.value === 'graph') return graphLoading.value
  if (view.value === 'merge_requests') return mrLoading.value
  return false
})

const error = computed(() => {
  if (view.value === 'commits') return commitsError.value
  if (view.value === 'branches') return branchesError.value
  if (view.value === 'tags') return tagsError.value
  if (view.value === 'compare') return compareError.value
  if (view.value === 'graph') {
    return graphError.value ? describeApiError(graphError.value, t, 'versioning') : null
  }
  if (view.value === 'merge_requests') return mrError.value
  return null
})

function refetchAll(): void {
  fetchCommits()
  fetchBranches()
  fetchTags()
  if (view.value === 'compare') void fetchCompare()
  if (view.value === 'merge_requests') void fetchMergeRequests()
  refetchGraph()
}

// ── Navigation ───────────────────────────────────────────────────────────────────

function go(next: string): void {
  router.replace({
    name: 'ontology-versioning',
    params: { id: route.params.id, view: next }
  })
}

// ── Logging ──────────────────────────────────────────────────────────────────────

watch(commits, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'versioning.commits.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(tags, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'versioning.tags.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(semanticChanges, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'versioning.compare.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    logUiEvent('versioning.query.error', { view: view.value }, 'debug')
  }
})
</script>

<style scoped>
.version-error {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4);
  border: 1px solid var(--border-error);
  border-radius: var(--radius-lg);
  background: var(--status-error-bg);
  color: var(--foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.retry-btn {
  min-height: var(--control-height-sm);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  padding: 0 var(--space-3);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.retry-btn:hover {
  background: var(--surface-hover);
}

.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.branch-badge {
  border-radius: var(--radius-full);
  border: 1px solid var(--primary-border);
  color: var(--primary-text);
  padding: 2px var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
}

.version-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.tab {
  min-height: var(--control-height-sm);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  padding: 0 var(--space-3);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.tab:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.tab--active {
  border-color: var(--primary-border);
  color: var(--primary-text);
  background: var(--primary-muted);
}

.filter-row {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
  min-width: 0;
}

.fill { flex: 1; }

.filter-box {
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex: 0 1 240px;
  min-width: 0;
  background: var(--surface-sunken);
  transition: border-color var(--transition-fast);
}

.filter-box:focus-within {
  border-color: var(--border-focus);
  box-shadow: 0 0 0 3px var(--primary-muted);
}

.filter-box--wide {
  flex: 1 1 260px;
  width: auto;
  max-width: 520px;
  min-width: 0;
}

.filter-text {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.filter-select:focus-visible,
.filter-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.version-card {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  overflow: hidden;
  box-shadow: var(--shadow-sm);
}

.filter-select,
.filter-input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  outline: none;
}

.muted { color: var(--text-muted); }

.version-loading {
  padding: var(--space-4);
}

.version-loading :deep(.skeleton) {
  margin-bottom: var(--space-3);
}

.version-loading :deep(.skeleton:last-child) {
  margin-bottom: 0;
}

.version-empty {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  padding: var(--space-4);
}

.version-empty__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-decoration: none;
}

@media (max-width: 1000px) {
  .filter-row {
    gap: var(--space-2);
  }
  .fill { display: none; }
  .filter-box,
  .filter-box--wide {
    width: 100%;
    min-width: 0;
  }
}

</style>
