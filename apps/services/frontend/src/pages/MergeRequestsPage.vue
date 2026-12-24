<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Merge Requests page — aligned to design/gui-tree.yaml MergeRequestsPage -->
<!-- @m4 — Wired to LIST_MERGE_REQUESTS_QUERY via Apollo GraphQL, filtered by tab -->
<template>
    <div class="mr-page" role="main" :aria-label="t('merge_requests.page_label')">
        <div class="mr-title-row">
            <div class="mr-title-left">
                <div class="mr-breadcrumbs">
                    <span class="mr-crumb">{{ t('nav.workspace') }}</span>
                    <ChevronRight :size="12" class="mr-crumb-sep" />
                    <span class="mr-crumb">{{ t('merge_requests.title') }}</span>
                </div>
                <h1 class="mr-title">{{ t('merge_requests.title') }}</h1>
            </div>
            <select
                v-model="selectedProjectId"
                class="mr-project-select"
                data-testid="mr-project-select"
                :aria-label="t('merge_requests.select_project')"
                @change="handleProjectChange"
            >
                <option value="">{{ t('merge_requests.all_projects') }}</option>
                <option v-for="project in projects" :key="project.id" :value="project.id">
                    {{ project.name }}
                </option>
            </select>
        </div>

        <Tab v-model="activeTab" :tabs="tabs" :label="t('merge_requests.tab_label')" />

        <!-- @m4 Loading state -->
        <div v-if="loading" class="mr-section">
            <div class="skeleton-card" v-for="n in 3" :key="n">
                <div class="skeleton-line skeleton-line--wide"></div>
                <div class="skeleton-line skeleton-line--med"></div>
            </div>
        </div>

        <!-- @m4 Planned state (M10 MR workflow not implemented yet) -->
        <div v-else-if="planned" class="mr-section" data-testid="mr-planned">
            <div class="error-state" role="status">
                <p>{{ t('merge_requests.planned_notice') }}</p>
                <button class="retry-btn" type="button" @click="fetchMRs">{{ t('common.retry') }}</button>
            </div>
        </div>

        <!-- @m4 Error state -->
        <div v-else-if="error" class="mr-section">
            <div class="error-state" role="alert">
                <p>{{ t('merge_requests.load_error') }}: {{ error }}</p>
                <button class="retry-btn" type="button" @click="fetchMRs">{{ t('common.retry') }}</button>
            </div>
        </div>

        <!-- @m4 Data state — pass filtered MRs to organism -->
        <MergeRequests
            v-else
            class="mr-section"
            :merge-requests="filteredMRs"
            :project-id="effectiveProjectId"
        />
    </div>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { listMergeRequests } from '@/api/merge-requests'
import type { MergeRequestInfo } from '@/api/merge-requests'
import { type ProjectInfo, listProjects } from '@/api/org'
import MergeRequests from '@/components/organisms/MergeRequests.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { ChevronRight } from '@lucide/vue'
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

const activeTab = ref('active')

const loading = ref(false)
const error = ref<string | null>(null)
const planned = ref(false)
const mrData = ref<MergeRequestInfo[]>([])
const projects = ref<ProjectInfo[]>([])
const selectedProjectId = ref(String(route.params.id || route.query.projectId || ''))

const effectiveProjectId = computed(() => selectedProjectId.value || String(route.params.id || ''))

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
    mrData.value = await listMergeRequests({
      projectId: effectiveProjectId.value || undefined,
      state: activeTab.value === 'all' ? undefined : activeTab.value
    })
  } catch (e: unknown) {
    const mapped = mapApiError(e)
    if (mapped.code === 'unavailable') {
      planned.value = true
      mrData.value = []
    } else {
      error.value = mapped.message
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
    selectedProjectId.value =
      String(route.params.id || route.query.projectId || '') || projects.value[0]?.id || ''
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

watch(activeTab, () => {
  fetchMRs()
})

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
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'merge_requests.query.error',
        error: String(err),
        ts: new Date().toISOString()
      })
    )
  }
})
</script>

<style scoped>
.mr-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.mr-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.mr-title-left {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.mr-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.mr-crumb {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.mr-crumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.mr-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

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

@media (max-width: 768px) {
  .mr-page { padding: var(--space-4); }
}
</style>
