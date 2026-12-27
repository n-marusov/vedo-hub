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
          @click="openForkDialog"
        >
          <GitFork :size="14" aria-hidden="true" />{{ t('projects.fork_demo') }}
        </GhostButton>
        <PrimaryButton
          class="pp-new-btn"
          :disabled="!canCreateProjects"
          :title="!canCreateProjects ? t('permissions.read_only_hint') : undefined"
          @click="navigateToCreateProject"
        >
          <Plus :size="14" aria-hidden="true" />{{ t('projects.new_project') }}
        </PrimaryButton>
      </template>
    </PageHeader>

    <ProjectToolbar
      :search-query="searchQuery"
      :sort-field="sortField"
      :sort-dir="sortDir"
      @update:search-query="searchQuery = $event"
      @toggle-field="toggleSortField"
      @toggle-dir="toggleSortDir"
    />

    <div
      v-if="loading"
      class="pp-list"
      role="status"
      aria-busy="true"
      data-testid="projects-loading"
    >
      <span class="sr-only">{{ t('common.loading') }}</span>
      <article v-for="n in 3" :key="n" class="pp-row pp-skeleton-row">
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
          @click="navigateToCreateProject"
        >
          <Plus :size="14" aria-hidden="true" />{{ t('projects.new_project') }}
        </PrimaryButton>
      </template>
    </ProjectEmptyState>

    <section v-else class="pp-list">
      <ProjectRow
        v-for="p in projects"
        :key="p.id || p.name"
        :project="p"
        @open="openProject(p)"
        @action="onProjectAction(p, $event)"
      />
    </section>

    <ForkDemoDialog v-model="showForkDialog" />
  </PageShell>
</template>

<script setup lang="ts">
import { listMergeRequests } from '@/api/merge-requests'
import { listProjects } from '@/api/org'
import { getStarState } from '@/api/social'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ForkDemoDialog from '@/components/projects/ForkDemoDialog.vue'
import ProjectEmptyState from '@/components/projects/ProjectEmptyState.vue'
import ProjectRow, { type ProjectRowModel } from '@/components/projects/ProjectRow.vue'
import ProjectToolbar from '@/components/projects/ProjectToolbar.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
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
      count: (await getStarState(project.id)).count
    }))
  )
  const next: Record<string, number> = {}
  for (const result of results) {
    if (result.status === 'fulfilled') next[result.value.id] = result.value.count
  }
  starCounts.value = next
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
  gap: var(--space-2);
}

.pp-skeleton-row {
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

</style>
