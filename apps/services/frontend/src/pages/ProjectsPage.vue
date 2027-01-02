<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects catalog — Lattice data list with semantic rows, toolbar, and explicit states -->
<template>
  <PageShell class="projects-page" :aria-label="t('projects.page_label')">
    <PageHeader
      :icon="Folder"
      class="pp-top"
      :title="t('projects.title')"
      :hint="t('projects.page_hint')"
      :breadcrumbs="[
        { label: t('projects.breadcrumb_workspace'), to: '/dashboard/home' },
        { label: t('projects.breadcrumb_projects') }
      ]"
    >
      <template #actions>
        <GhostButton
          :disabled="!canForkProjects"
          :title="!canForkProjects ? t('permissions.read_only_hint') : undefined"
          :data-tooltip="canForkProjects ? t('ui_tooltips.projects_fork') : t('permissions.read_only_hint')"
          @click="openForkDialog"
        >
          <GitFork :size="14" aria-hidden="true" />{{ t('projects.fork_demo') }}
        </GhostButton>
        <PrimaryButton
          class="pp-new-btn"
          :disabled="!canCreateProjects"
          :title="!canCreateProjects ? t('permissions.read_only_hint') : undefined"
          :data-tooltip="canCreateProjects ? t('ui_tooltips.projects_new') : t('permissions.read_only_hint')"
          @click="navigateToCreateProject"
        >
          <Plus :size="14" aria-hidden="true" />{{ t('projects.new_project') }}
        </PrimaryButton>
      </template>
    </PageHeader>

    <ListPagePanel
      testid="projects-panel"
      :aria-label="t('projects.page_label')"
      :tabs-label="t('projects.tabs_label')"
    >
      <template #tabs>
        <Tab
          :model-value="activeTab"
          :tabs="tabItems"
          :label="t('projects.tabs_label')"
          @update:model-value="setActiveTab"
        />
      </template>

      <template #toolbar>
        <ProjectToolbar
          :search-query="searchQuery"
          :sort-field="sortField"
          :sort-dir="sortDir"
          @update:search-query="searchQuery = $event"
          @toggle-field="toggleSortField"
          @toggle-dir="toggleSortDir"
        />
      </template>

      <div
        v-if="loading"
        class="ui-list pp-list"
        role="status"
        aria-busy="true"
        data-testid="projects-loading"
      >
        <span class="sr-only">{{ t('common.loading') }}</span>
        <article v-for="n in 3" :key="n" class="ui-list-skeleton-row pp-skeleton-row">
          <Skeleton :lines="2" :height="14" :width="50" />
        </article>
      </div>

      <ProjectEmptyState
        v-else-if="error"
        tone="error"
        :description="error ?? undefined"
        @retry="fetchProjects"
      />

      <ProjectEmptyState v-else-if="projects.length === 0" @retry="fetchProjects">
        <template #actions>
          <PrimaryButton
            :disabled="!canCreateProjects"
            data-testid="projects-empty-create"
            :data-tooltip="canCreateProjects ? t('ui_tooltips.projects_new') : t('permissions.read_only_hint')"
            @click="navigateToCreateProject"
          >
            <Plus :size="14" aria-hidden="true" />{{ t('projects.new_project') }}
          </PrimaryButton>
        </template>
      </ProjectEmptyState>

      <ProjectEmptyState
        v-else-if="filteredProjects.length === 0"
        :title="t('projects.empty_starred')"
        :description="t('projects.empty_starred_hint')"
        @retry="fetchProjects"
      />

      <section v-else class="ui-list pp-list">
        <ProjectRow
          v-for="p in filteredProjects"
          :key="p.id || p.name"
          :project="p"
          @open="openProject(p)"
          @action="onProjectAction(p, $event)"
        />
      </section>
    </ListPagePanel>

    <ForkDemoDialog v-model="showForkDialog" />
  </PageShell>
</template>

<script setup lang="ts">
import { listMergeRequests } from '@/api/merge-requests'
import { listProjects } from '@/api/org'
import { getStarState } from '@/api/social'
import ListPagePanel from '@/components/layout/ListPagePanel.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ForkDemoDialog from '@/components/projects/ForkDemoDialog.vue'
import ProjectEmptyState from '@/components/projects/ProjectEmptyState.vue'
import ProjectRow, { type ProjectRowModel } from '@/components/projects/ProjectRow.vue'
import ProjectToolbar from '@/components/projects/ProjectToolbar.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { usePermissions } from '@/composables/usePermissions'
import { rememberProjectOrigin } from '@/composables/useProjectOrigin'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Folder, GitFork, Plus } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const { canCreateProjects, canForkProjects } = usePermissions()

const showForkDialog = ref(false)
const searchQuery = ref('')
type ProjectSortField = 'name' | 'updated_at'
const sortField = ref<ProjectSortField>('name')
const sortDir = ref('ASC')
const activeTab = ref<'all' | 'starred'>('all')
const starredIds = ref<Record<string, boolean>>({})

const sortByMap: Record<ProjectSortField, string> = {
  name: 'name',
  updated_at: 'updatedAt'
}

function toggleSortField(): void {
  sortField.value = sortField.value === 'name' ? 'updated_at' : 'name'
  logUiEvent('projects.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'ASC' ? 'DESC' : 'ASC'
  logUiEvent('projects.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

function openForkDialog(): void {
  if (!canForkProjects.value) {
    logUiEvent('ui.action.blocked', { action: 'projects.fork', reason: 'role_forbidden' }, 'debug')
    return
  }
  showForkDialog.value = true
}

function navigateToCreateProject(): void {
  if (!canCreateProjects.value) {
    logUiEvent(
      'ui.action.blocked',
      { action: 'projects.create', reason: 'role_forbidden' },
      'debug'
    )
    return
  }
  router.push({ name: 'project-create' })
}

const loading = ref(false)
const error = ref<string | null>(null)
const projectsData = ref<Record<string, unknown>[]>([])
const starCounts = ref<Record<string, number>>({})
const mergeRequestCounts = ref<Record<string, number>>({})

async function fetchProjects() {
  loading.value = true
  error.value = null
  try {
    const result = await listProjects({
      q: searchQuery.value || undefined,
      sortBy: sortByMap[sortField.value] || 'name',
      sortDir: sortDir.value,
      page: 1,
      perPage: 50
    })
    projectsData.value = result.items as unknown as Record<string, unknown>[]
    void loadStarCounts(result.items)
    void loadMergeRequestCounts()
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'projects')
    logUiEvent('projects.load.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    loading.value = false
  }
}

async function loadMergeRequestCounts(): Promise<void> {
  try {
    const items = await listMergeRequests({ perPage: 100 })
    const counts: Record<string, number> = {}
    for (const mr of items) {
      if (!mr.projectId) continue
      counts[mr.projectId] = (counts[mr.projectId] ?? 0) + 1
    }
    mergeRequestCounts.value = counts
  } catch {
    mergeRequestCounts.value = {}
  }
}

async function loadStarCounts(items: { id: string }[]): Promise<void> {
  if (items.length === 0) return
  const results = await Promise.allSettled(
    items.map(async (project) => ({
      id: project.id,
      state: await getStarState(project.id)
    }))
  )
  const nextCounts: Record<string, number> = {}
  const nextStarred: Record<string, boolean> = {}
  for (const result of results) {
    if (result.status === 'fulfilled') {
      nextCounts[result.value.id] = result.value.state.count
      nextStarred[result.value.id] = result.value.state.starred
    }
  }
  starCounts.value = nextCounts
  starredIds.value = nextStarred
}

onMounted(() => {
  fetchProjects()
})

const projects = computed<ProjectRowModel[]>(() => {
  const items = projectsData.value
  if (!items || items.length === 0) return []
  return items.map((p: Record<string, unknown>) => {
    const name = String(p.name || '')
    const id = String(p.id || '')
    const forkCount = items.filter(
      (candidate) =>
        String(candidate.upstreamProjectId ?? candidate.upstream_project_id ?? '') === id
    ).length
    return {
      id,
      slug: String(p.slug || ''),
      name,
      visibility: (String(p.visibility || 'public').toLowerCase() === 'private'
        ? 'private'
        : 'public') as 'public' | 'private',
      description: String(p.description || ''),
      tags: (p.tags as string[]) || [],
      stars: Number(starCounts.value[id] ?? p.stars ?? 0),
      forks: Number(p.forks || forkCount || 0),
      mergeRequests: Number(
        mergeRequestCounts.value[id] ?? p.mergeRequests ?? p.merge_requests ?? 0
      ),
      created: String(p.created || p.updatedAt || ''),
      verified: Boolean(p.verified),
      logoLetter: (name ? name[0] : '?').toUpperCase()
    }
  })
})

const tabItems = computed(() => [
  {
    value: 'all',
    label: t('projects.tab_all'),
    count: projects.value.length,
    testid: 'projects-tab-all'
  },
  {
    value: 'starred',
    label: t('projects.tab_starred'),
    count: projects.value.filter((p) => starredIds.value[p.id]).length,
    testid: 'projects-tab-starred'
  }
])

const filteredProjects = computed(() =>
  activeTab.value === 'starred'
    ? projects.value.filter((p) => starredIds.value[p.id])
    : projects.value
)

function setActiveTab(value: string): void {
  activeTab.value = value === 'starred' ? 'starred' : 'all'
}

function rememberProjectFromCatalog(projectId: string): void {
  rememberProjectOrigin(projectId, { type: 'projects' })
}

function openProject(project: ProjectRowModel): void {
  rememberProjectFromCatalog(project.id)
  logUiEvent('projects.action', { action: 'open', projectId: project.id })
  router.push({
    name: 'ontology-workspace',
    params: { id: project.id }
  })
}

function onProjectAction(project: ProjectRowModel, action = 'open-workspace'): void {
  rememberProjectFromCatalog(project.id)
  logUiEvent('projects.action', { action, projectId: project.id })
  if (action === 'open-overview') {
    void router.push({ name: 'project-overview', params: { id: project.id } })
    return
  }
  if (action === 'open-members') {
    void router.push({ name: 'ontology-members', params: { id: project.id } })
    return
  }
  openProject(project)
}

watch(projects, (val) => {
  logUiEvent('projects.list.loaded', { count: val.length }, 'debug')
})

watch(searchQuery, () => {
  fetchProjects()
})
</script>

<style scoped>
.pp-list {
  display: flex;
  flex-direction: column;
}

.pp-skeleton-row {
  opacity: 0.65;
}
</style>
