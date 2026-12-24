<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Projects catalog — Lattice data list with semantic rows, toolbar, and explicit states -->
<template>
  <div class="projects-page" role="main" aria-label="Projects page">
    <section class="pp-top">
      <div class="pp-title-col">
        <div class="pp-breadcrumbs">
          <span class="pp-breadcrumb-text">{{ t('projects.breadcrumb_workspace') }}</span>
          <ChevronRight :size="12" class="pp-breadcrumb-sep" aria-hidden="true" />
          <span class="pp-breadcrumb-text" aria-current="page">{{ t('projects.breadcrumb_projects') }}</span>
        </div>
        <h1 class="pp-title">{{ t('projects.title') }}</h1>
      </div>
      <div class="pp-action-row">
        <GhostButton @click="showForkDialog = true">
          <GitFork :size="14" aria-hidden="true" />Fork demo project
        </GhostButton>
        <button class="pp-new-btn" type="button" @click="navigateToCreateProject">
          <Plus :size="14" aria-hidden="true" />{{ t('projects.new_project') }}
        </button>
      </div>
    </section>

    <ProjectToolbar
      :search-query="searchQuery"
      :sort-field="sortField"
      :sort-dir="sortDir"
      @update:search-query="searchQuery = $event"
      @toggle-field="toggleSortField"
      @toggle-dir="toggleSortDir"
    />

    <div v-if="loading" class="pp-list" aria-busy="true">
      <article v-for="n in 3" :key="n" class="pp-row pp-skeleton-row">
        <Skeleton :lines="2" :height="14" :width="50" />
      </article>
    </div>

    <ProjectEmptyState
      v-else-if="error"
      tone="error"
      @retry="fetchProjects"
    />

    <ProjectEmptyState v-else-if="projects.length === 0" @retry="fetchProjects" />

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
  </div>
</template>

<script setup lang="ts">
import { listProjects } from '@/api/org'
import ForkDemoDialog from '@/components/projects/ForkDemoDialog.vue'
import ProjectEmptyState from '@/components/projects/ProjectEmptyState.vue'
import ProjectRow, { type ProjectRowModel } from '@/components/projects/ProjectRow.vue'
import ProjectToolbar from '@/components/projects/ProjectToolbar.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { ChevronRight, GitFork, Plus } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()

const showForkDialog = ref(false)
const searchQuery = ref('')
const sortField = ref('Name')
const sortDir = ref('ASC')

const sortByMap: Record<string, string> = {
  Name: 'name',
  'Updated At': 'updatedAt'
}

function toggleSortField(): void {
  sortField.value = sortField.value === 'Name' ? 'Updated At' : 'Name'
  logUiEvent('projects.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'ASC' ? 'DESC' : 'ASC'
  logUiEvent('projects.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

function navigateToCreateProject(): void {
  router.push({ name: 'project-create' })
}

const loading = ref(false)
const error = ref<string | null>(null)
const projectsData = ref<Record<string, unknown>[]>([])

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
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : String(e)
    logUiEvent('projects.load.failed', { errorKind: 'projects' }, 'error')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchProjects()
})

const projects = computed<ProjectRowModel[]>(() => {
  const items = projectsData.value
  if (!items || items.length === 0) return []
  return items.map((p: Record<string, unknown>) => {
    const name = String(p.name || '')
    return {
      id: String(p.id || ''),
      slug: String(p.slug || ''),
      name,
      visibility: (String(p.visibility || 'public').toLowerCase() === 'private'
        ? 'private'
        : 'public') as 'public' | 'private',
      description: String(p.description || ''),
      tags: (p.tags as string[]) || [],
      stars: Number(p.stars || 0),
      forks: Number(p.forks || 0),
      mergeRequests: Number(p.mergeRequests || 0),
      created: String(p.created || p.updatedAt || ''),
      verified: Boolean(p.verified),
      logoLetter: (name ? name[0] : '?').toUpperCase()
    }
  })
})

function openProject(project: ProjectRowModel): void {
  logUiEvent('projects.action', { action: 'open', projectId: project.id })
  router.push({
    name: 'ontology-workspace',
    params: { id: project.id }
  })
}

function onProjectAction(project: ProjectRowModel, action = 'open-workspace'): void {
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
.projects-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.pp-top {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.pp-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.pp-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.pp-breadcrumb-text {
  color: var(--muted-foreground);
  font-size: var(--font-size-xs);
}

.pp-breadcrumb-sep {
  color: var(--muted-foreground);
  flex-shrink: 0;
}

.pp-title {
  margin: 0;
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.pp-action-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.pp-new-btn {
  min-height: 36px;
  border-radius: var(--radius-md);
  padding: 0 var(--space-4);
  background: var(--primary);
  color: var(--primary-foreground);
  border: 1px solid var(--primary-border);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
  transition: background-color var(--transition-fast);
}

.pp-new-btn:hover {
  background: var(--primary-hover);
}

.pp-new-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.pp-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.pp-skeleton-row {
  padding: var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--card);
}

@media (max-width: 720px) {
  .projects-page {
    padding: var(--space-4);
  }
}
</style>
