<template>
  <PageShell class="group-detail-page" width="narrow" :aria-label="t('groups.detail_page_label')">
    <!-- Loading -->
    <div
      v-if="loading"
      class="gdp-state"
      role="status"
      aria-busy="true"
      data-testid="gdp-loading"
    >
      <Skeleton :lines="4" :height="14" :width="70" />
      <span class="sr-only">{{ t('common.loading') }}</span>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="gdp-state gdp-state--error" data-testid="gdp-error">
      <ErrorState
        :title="t('groups.load_error')"
        :message="error"
        :retry-label="t('groups.retry')"
        retry-testid="gdp-retry"
        @retry="fetchGroup"
      />
    </div>

    <!-- Data -->
    <template v-else-if="group">
      <PageHeader
        :icon="FolderTree"
        :title="group.name"
        :subtitle="group.description ?? undefined"
        :breadcrumbs="[
          { label: t('groups.breadcrumb_workspace'), to: '/dashboard/home' },
          { label: t('groups.breadcrumb_groups'), to: '/dashboard/groups' },
          { label: group.name }
        ]"
      >
        <template #actions>
          <span :class="['gdp-vis-badge', `gdp-vis-badge--${group.visibility}`]">
            <component :is="visIcon" :size="12" />
            {{ visibilityLabel(group.visibility) }}
          </span>
        </template>
      </PageHeader>

      <!-- Summary metrics: labeled non-interactive values (not tabs) -->
      <div class="gdp-stats">
        <div
          class="gdp-stat"
          :aria-label="t('groups.counter_subgroups', { count: String(group.childCount ?? group.childGroups?.length ?? 0) })"
        >
          <FolderTree :size="14" aria-hidden="true" />
          <span>{{ group.childCount ?? group.childGroups?.length ?? 0 }} {{ t('groups.subgroups') }}</span>
        </div>
        <div
          class="gdp-stat"
          :aria-label="t('groups.counter_projects', { count: String(group.projectCount ?? 0) })"
        >
          <Folder :size="14" aria-hidden="true" />
          <span>{{ group.projectCount ?? 0 }} {{ t('groups.projects') }}</span>
        </div>
        <div
          class="gdp-stat"
          :aria-label="t('groups.counter_members', { count: String(group.memberCount ?? 0) })"
        >
          <Users :size="14" aria-hidden="true" />
          <span>{{ group.memberCount ?? 0 }} {{ t('groups.members') }}</span>
        </div>
      </div>

      <section class="gdp-section" aria-labelledby="gdp-projects-heading" data-testid="gdp-projects-section">
        <h2 id="gdp-projects-heading" class="gdp-section__title">{{ t('groups.projects') }}</h2>
        <EmptyState
          v-if="projects.length === 0"
          :title="t('groups.no_projects')"
          data-testid="gdp-projects-empty"
        >
          <template #actions>
            <RouterLink
              class="gdp-cta"
              data-testid="gdp-create-project-cta"
              :to="{ name: 'project-create', query: { group: group.id } }"
            >
              {{ t('projects.new_project') }}
            </RouterLink>
          </template>
        </EmptyState>
        <ul v-else class="gdp-list" data-testid="page-group-detail-projects">
          <li v-for="project in projects" :key="project.id" class="gdp-list__item">
            <RouterLink
              class="gdp-list__link"
              :to="`/project/${project.id}/overview`"
              data-testid="page-group-detail-project-link"
            >
              {{ project.name }}
            </RouterLink>
            <span v-if="project.description" class="gdp-list__meta">{{ project.description }}</span>
          </li>
        </ul>
      </section>

      <section class="gdp-section" aria-labelledby="gdp-members-heading" data-testid="gdp-members-section">
        <h2 id="gdp-members-heading" class="gdp-section__title">{{ t('groups.members') }}</h2>
        <EmptyState
          v-if="members.length === 0"
          :title="t('groups.no_members')"
          data-testid="gdp-members-empty"
        >
          <template #actions>
            <button
              type="button"
              class="gdp-cta"
              data-testid="gdp-invite-member-cta"
              @click="inviteMember"
            >
              {{ t('groups.invite_member') }}
            </button>
          </template>
        </EmptyState>
        <ul v-else class="gdp-list" data-testid="page-group-detail-members">
          <li v-for="member in members" :key="member.userId" class="gdp-list__item">
            <span class="gdp-list__link">{{ member.username || member.userId }}</span>
            <span class="gdp-list__meta">{{ roleLabel(member.role, t) }}</span>
          </li>
        </ul>
      </section>
      <p v-if="inviteMessage" class="gdp-notice" role="status">{{ inviteMessage }}</p>
    </template>
  </PageShell>
</template>

<style scoped>
.gdp-section {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-4);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.gdp-section__title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.gdp-section__count {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.gdp-cta {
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
  cursor: pointer;
}

.gdp-cta:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gdp-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.gdp-list__item {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
}

.gdp-list__link {
  color: var(--primary-text);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  text-decoration: none;
}

a.gdp-list__link:hover {
  text-decoration: underline;
}

.gdp-list__meta {
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.gdp-notice {
  margin: var(--space-3) 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}
</style>

<script setup lang="ts">
import {
  type GroupInfo,
  type MemberInfo,
  type ProjectInfo,
  getGroup,
  listGroupMembers,
  listGroupProjects
} from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { roleLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { Folder, FolderTree, Globe, Lock, Shield, Users } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()

const loading = ref(false)
const error = ref<string | null>(null)
const group = ref<GroupInfo | null>(null)
const projects = ref<ProjectInfo[]>([])
const members = ref<MemberInfo[]>([])
const inviteMessage = ref<string | null>(null)

function inviteMember(): void {
  inviteMessage.value = t('groups.invite_pending')
  logUiEvent('group.detail.empty', { tab: 'members' }, 'debug')
}

const visIconMap: Record<string, Component> = {
  private: Lock,
  internal: Shield,
  public: Globe
}

const visIcon = computed(() => visIconMap[group.value?.visibility || ''] || Globe)

function visibilityLabel(visibility: string): string {
  const key = `groups.visibility_${visibility}`
  const label = t(key)
  return label === key ? visibility : label
}

async function fetchGroup() {
  const id = route.params.id as string
  if (!id) return

  loading.value = true
  error.value = null

  console.info(
    JSON.stringify({
      event: 'GroupDetailPage.fetch',
      group_id: id,
      ts: new Date().toISOString()
    })
  )

  try {
    group.value = await getGroup(id)
    const [projectsResult, membersResult] = await Promise.allSettled([
      listGroupProjects(id),
      listGroupMembers(id)
    ])
    projects.value = projectsResult.status === 'fulfilled' ? projectsResult.value : []
    members.value = membersResult.status === 'fulfilled' ? membersResult.value : []
    if (projectsResult.status === 'rejected') {
      logUiEvent('group.projects.failed', { groupId: id }, 'warn')
    }
    if (membersResult.status === 'rejected') {
      logUiEvent('group.members.failed', { groupId: id }, 'warn')
    }
    console.info(
      JSON.stringify({
        event: 'GroupDetailPage.success',
        group_id: id,
        name: group.value.name,
        project_count: projects.value.length,
        member_count: members.value.length,
        ts: new Date().toISOString()
      })
    )
  } catch (err: unknown) {
    error.value = describeApiError(err, t, 'group-detail')
    logUiEvent('group.detail.failed', { groupId: id, errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchGroup()
})
</script>

<style scoped>
.gdp-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.gdp-breadcrumb-link {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  text-decoration: none;
}

.gdp-breadcrumb-link:hover {
  color: var(--text-primary);
  text-decoration: none;
}

.gdp-breadcrumb-current {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.gdp-breadcrumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gdp-header {
  margin: 0;
}

.gdp-name-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
  flex-wrap: wrap;
}

.gdp-folder-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gdp-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-3xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.gdp-vis-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: 2px var(--space-2);
  border-radius: var(--radius-full);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  text-transform: capitalize;
}

.gdp-vis-badge--private {
  background: var(--status-warning-bg);
  color: var(--warning);
}

.gdp-vis-badge--internal {
  background: var(--status-info-bg);
  color: var(--info);
}

.gdp-vis-badge--public {
  background: var(--status-success-bg);
  color: var(--success);
}

.gdp-desc {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.gdp-stats {
  display: flex;
  gap: var(--space-6);
  flex-wrap: wrap;
  padding: var(--space-4);
  border-radius: var(--radius-lg);
  background: var(--card);
  border: 1px solid var(--border-default);
  box-shadow: var(--shadow-sm);
}

.gdp-stat {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.gdp-stat svg {
  color: var(--text-muted);
}

.gdp-back-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--primary-text);
  text-decoration: none;
}

.gdp-back-btn:hover {
  text-decoration: underline;
}

.gdp-back-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gdp-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-16) 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  color: var(--text-secondary);
}

.gdp-state--error {
  color: var(--destructive-text);
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.gdp-spinner {
  animation: spin 1s linear infinite;
  color: var(--text-muted);
}

.gdp-retry-btn {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  padding: 0 var(--space-4);
  cursor: pointer;
}

.gdp-retry-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .gdp-spinner { animation: none; }
}

</style>
