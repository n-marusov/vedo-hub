<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Merge Requests page — aligned to design/gui-tree.yaml MergeRequestsPage -->
<!-- @m4 — Wired to LIST_MERGE_REQUESTS_QUERY via Apollo GraphQL, filtered by tab -->
<template>
  <ProjectPage
    class="mr-page"
    :aria-label="t('merge_requests.page_label')"
    :icon="GitMerge"
    title-class="mr-title"
    :title="t('merge_requests.title')"
    :hint="t('merge_requests.page_hint')"
    :breadcrumbs="breadcrumbs"
  >
    <ListPagePanel
      class="mr-section"
      testid="mr-panel"
      :aria-label="t('merge_requests.title')"
      :tabs-label="t('merge_requests.tab_label')"
    >
      <template #tabs>
        <Tab v-model="activeTab" :tabs="tabs" :label="t('merge_requests.tab_label')" />
      </template>

      <template #toolbar>
        <Select
          v-model="selectedProjectId"
          class="mr-project-select"
          data-testid="mr-project-select"
          :label="t('merge_requests.select_project')"
          :data-tooltip="t('ui_tooltips.mr_project_select')"
          hide-label
          :options="[
            { value: '', label: t('merge_requests.all_projects') },
            ...projects.map((project) => ({ value: project.id, label: project.name }))
          ]"
          @update:model-value="handleProjectChange"
        />
      </template>

      <div
        v-if="loading"
        class="ui-list mr-list"
        role="status"
        aria-busy="true"
        data-testid="mr-loading"
      >
        <span class="sr-only">{{ t('common.loading') }}</span>
        <div v-for="n in 3" :key="n" class="ui-list-skeleton-row skeleton-card">
          <Skeleton :lines="2" :height="14" :width="65" />
        </div>
      </div>

      <div v-else-if="planned" class="ui-list-state" data-testid="mr-planned">
        <EmptyState :title="t('merge_requests.planned_notice')">
          <template #actions>
            <GhostButton size="sm" type="button" :data-tooltip="t('ui_tooltips.mr_retry')" @click="fetchMRs">{{ t('common.retry') }}</GhostButton>
          </template>
        </EmptyState>
      </div>

      <div v-else-if="error" class="ui-list-state" data-testid="mr-error-state">
        <ErrorState
          :title="t('merge_requests.load_error')"
          :message="error"
          :retry-label="t('common.retry')"
          retry-testid="mr-retry"
          @retry="fetchMRs"
        />
      </div>

      <div v-else-if="filteredMRs.length === 0" class="ui-list-state" data-testid="mr-empty">
        <EmptyState :title="t('merge_requests.empty')">
          <template #actions>
            <GhostButton size="sm" type="button" :data-tooltip="t('ui_tooltips.mr_refresh')" @click="fetchMRs">
              {{ t('common.refresh') }}
            </GhostButton>
          </template>
        </EmptyState>
      </div>

      <MergeRequests
        v-else
        :merge-requests="filteredMRs"
        :project-id="effectiveProjectId"
      />
    </ListPagePanel>
  </ProjectPage>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { listMergeRequests } from '@/api/merge-requests'
import type { MergeRequestInfo } from '@/api/merge-requests'
import { type ProjectInfo, listProjects } from '@/api/org'
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import ProjectPage from '@/components/layout/ProjectPage.vue'
import MergeRequests from '@/components/organisms/MergeRequests.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectBreadcrumbs } from '@/composables/useProjectBreadcrumbs'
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
const { projectBreadcrumbs } = useProjectBreadcrumbs(effectiveProjectId)

const breadcrumbs = computed(() => [
  ...projectBreadcrumbs.value,
  { label: t('merge_requests.title') }
])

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
  min-width: 240px;
}

.mr-list {
  display: flex;
  flex-direction: column;
}
</style>
