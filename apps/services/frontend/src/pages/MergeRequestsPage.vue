<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Merge Requests page — aligned to design/gui-tree.yaml MergeRequestsPage -->
<!-- @m4 — Wired to LIST_MERGE_REQUESTS_QUERY via Apollo GraphQL, filtered by tab -->
<template>
    <PageShell class="mr-page" :aria-label="t('merge_requests.page_label')">
        <PageHeader
            :icon="GitMerge"
            title-class="mr-title"
            :title="t('merge_requests.title')"
            :hint="t('merge_requests.page_hint')"
            :breadcrumbs="breadcrumbs"
        >
            <template #actions>
                <Select
                    v-model="selectedProjectId"
                    class="mr-project-select"
                    data-testid="mr-project-select"
                    :label="t('merge_requests.select_project')"
                    hide-label
                    :options="[
                        { value: '', label: t('merge_requests.all_projects') },
                        ...projects.map((project) => ({ value: project.id, label: project.name }))
                    ]"
                    @update:model-value="handleProjectChange"
                />
            </template>
        </PageHeader>

        <Tab v-model="activeTab" :tabs="tabs" :label="t('merge_requests.tab_label')" />

        <!-- @m4 Loading state -->
        <div
            v-if="loading"
            class="mr-section"
            role="status"
            aria-busy="true"
            data-testid="mr-loading"
        >
            <span class="sr-only">{{ t('common.loading') }}</span>
            <div class="skeleton-card" v-for="n in 3" :key="n">
                <Skeleton :lines="2" :height="14" :width="65" />
            </div>
        </div>

        <!-- @m4 Planned state (M10 MR workflow not implemented yet) -->
        <div v-else-if="planned" class="mr-section" data-testid="mr-planned">
            <EmptyState :title="t('merge_requests.planned_notice')">
                <template #actions>
                    <button class="retry-btn" type="button" @click="fetchMRs">{{ t('common.retry') }}</button>
                </template>
            </EmptyState>
        </div>

        <!-- @m4 Error state -->
        <div v-else-if="error" class="mr-section" data-testid="mr-error-state">
            <ErrorState
                :title="t('merge_requests.load_error')"
                :message="error"
                :retry-label="t('common.retry')"
                retry-testid="mr-retry"
                @retry="fetchMRs"
            />
        </div>

        <!-- @m4 Empty state -->
        <div v-else-if="filteredMRs.length === 0" class="mr-section" data-testid="mr-empty">
            <EmptyState :title="t('merge_requests.empty')">
                <template #actions>
                    <button class="retry-btn" type="button" @click="fetchMRs">
                        {{ t('common.refresh') }}
                    </button>
                </template>
            </EmptyState>
        </div>

        <!-- @m4 Data state — pass filtered MRs to organism -->
        <MergeRequests
            v-else
            class="mr-section"
            :merge-requests="filteredMRs"
            :project-id="effectiveProjectId"
        />
    </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { listMergeRequests } from '@/api/merge-requests'
import type { MergeRequestInfo } from '@/api/merge-requests'
import { type ProjectInfo, listProjects } from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import MergeRequests from '@/components/organisms/MergeRequests.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { GitMerge } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const tabs = computed(() => [
  { value: 'active', label: t('merge_requests.tab_active') },
  { value: 'merged', label: t('merge_requests.tab_merged') },
  { value: 'all', label: t('merge_requests.tab_all') }
])

const activeTab = ref('all')

const loading = ref(false)
const error = ref<string | null>(null)
const planned = ref(false)
const mrData = ref<MergeRequestInfo[]>([])
const projects = ref<ProjectInfo[]>([])
const selectedProjectId = ref(String(route.params.id || route.query.projectId || ''))

const effectiveProjectId = computed(() => selectedProjectId.value || String(route.params.id || ''))
const { label: projectLabel } = useProjectContext(effectiveProjectId)

const breadcrumbs = computed(() => {
  const items: Array<{ label: string; to?: string }> = [
    { label: t('nav.workspace'), to: '/dashboard/home' },
    { label: t('nav.projects'), to: '/dashboard/projects' }
  ]
  if (effectiveProjectId.value) {
    items.push({
      label: projectLabel.value,
      to: `/project/${effectiveProjectId.value}/overview`
    })
  }
  items.push({ label: t('merge_requests.title') })
  return items
})

async function fetchProjects() {
  try {
    const result = await listProjects()
    projects.value = result.items
  } catch {
    projects.value = []
  }
}

async function fetchMRs() {
  loading.value = true
  error.value = null
  planned.value = false
  try {
    // Fetch every state once so the Open / Merged / Closed sections agree
    // with the project Overview; tabs filter client-side.
    mrData.value = await listMergeRequests({
      projectId: effectiveProjectId.value || undefined
    })
  } catch (e: unknown) {
    const mapped = mapApiError(e)
    if (mapped.code === 'unavailable') {
      planned.value = true
      mrData.value = []
    } else {
      error.value = describeApiError(e, t, 'merge-requests')
    }
    logUiEvent(
      'review.action_failed',
      { action: 'list_merge_requests', errorKind: mapped.code },
      'warn'
    )
  } finally {
    loading.value = false
  }
}

async function initPage() {
  await fetchProjects()
  if (!selectedProjectId.value) {
    selectedProjectId.value = String(route.params.id || route.query.projectId || '')
  }
  await fetchMRs()
}

function handleProjectChange(): void {
  void router.replace({
    query: {
      ...route.query,
      projectId: selectedProjectId.value || undefined
    }
  })
  void fetchMRs()
}

onMounted(() => {
  void initPage()
})

// Tabs filter the already-loaded project MR list client-side.

const filteredMRs = computed<MergeRequestInfo[]>(() => {
  const mrs = mrData.value
  if (!mrs) return []
  if (activeTab.value === 'all') return mrs
  return mrs.filter((mr) => {
    const state = (mr.state ?? mr.status ?? '').toLowerCase()
    if (activeTab.value === 'active') {
      return ['open', 'opened', 'active'].includes(state)
    }
    return state === activeTab.value
  })
})

// ── Logging ─────────────────────────────────────────────────────────────────

watch(filteredMRs, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'merge_requests.list.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    logUiEvent('merge_requests.query.error', { page: 'merge_requests' }, 'debug')
  }
})
</script>

<style scoped>
.mr-project-select {
  min-height: var(--control-height-md);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  background: var(--surface-sunken);
}

.mr-select-chevron {
  flex-shrink: 0;
  color: var(--text-muted);
}

.mr-section {
  width: 100%;
}

.skeleton-card {
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-default);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  animation: pulse 1.5s ease-in-out infinite;
}

.skeleton-line {
  height: 12px;
  border-radius: var(--radius-sm);
  background: var(--muted);
}
.skeleton-line--wide { width: 70%; }
.skeleton-line--med { width: 40%; }

@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.8; }
}

.error-state {
  padding: var(--space-8);
  text-align: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
}

.retry-btn {
  margin-top: var(--space-3);
  min-height: var(--control-height-sm);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  background: var(--card);
  color: var(--text-primary);
  cursor: pointer;
}

.retry-btn:hover { background: var(--surface-hover); }

.retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

</style>
