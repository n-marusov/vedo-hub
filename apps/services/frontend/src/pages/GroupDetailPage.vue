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
        <StatCard
          class="gdp-stat"
          :aria-label="t('groups.counter_subgroups', { count: String(group.childCount ?? group.childGroups?.length ?? 0) })"
          :label="t('groups.subgroups')"
          :value="group.childCount ?? group.childGroups?.length ?? 0"
        />
        <StatCard
          class="gdp-stat"
          :aria-label="t('groups.counter_projects', { count: String(group.projectCount ?? 0) })"
          :label="t('groups.projects')"
          :value="group.projectCount ?? 0"
        />
        <StatCard
          class="gdp-stat"
          :aria-label="t('groups.counter_members', { count: String(group.memberCount ?? 0) })"
          :label="t('groups.members')"
          :value="group.memberCount ?? 0"
        />
      </div>

      <Panel
        :title="t('groups.projects')"
        :aria-label="t('groups.projects')"
        data-testid="gdp-projects-section"
      >
        <EmptyState
          v-if="projects.length === 0"
          :title="t('groups.no_projects')"
          data-testid="gdp-projects-empty"
        >
          <template #actions>
            <LinkButton
              class="gdp-cta"
              data-testid="gdp-create-project-cta"
              :to="{ name: 'project-create', query: { group: group.id } }"
            >
              {{ t('projects.new_project') }}
            </LinkButton>
          </template>
        </EmptyState>
        <ul v-else class="gdp-list" data-testid="page-group-detail-projects">
          <li v-for="project in projects" :key="project.id" class="gdp-list__item">
            <RouterLink
              class="gdp-list__link"
              :to="`/project/${project.id}/overview`"
              data-testid="page-group-detail-project-link"
              @click="rememberProjectFromGroup(project)"
            >
              {{ project.name }}
            </RouterLink>
            <span v-if="project.description" class="gdp-list__meta">{{ project.description }}</span>
          </li>
        </ul>
      </Panel>

      <Panel
        :title="t('groups.members')"
        :aria-label="t('groups.members')"
        data-testid="gdp-members-section"
      >
        <EmptyState
          v-if="members.length === 0"
          :title="t('groups.no_members')"
          data-testid="gdp-members-empty"
        >
          <template #actions>
            <PrimaryButton
              class="gdp-cta"
              data-testid="gdp-invite-member-cta"
              @click="inviteMember"
            >
              {{ t('groups.invite_member') }}
            </PrimaryButton>
          </template>
        </EmptyState>
        <ul v-else class="gdp-list" data-testid="page-group-detail-members">
          <li v-for="member in members" :key="member.userId" class="gdp-list__item">
            <span class="gdp-list__link">{{ member.username || member.userId }}</span>
            <span class="gdp-list__meta">{{ roleLabel(member.role, t) }}</span>
          </li>
        </ul>
      </Panel>
      <p v-if="inviteMessage" class="gdp-notice" role="status">{{ inviteMessage }}</p>
    </template>
  </PageShell>
</template>

<style scoped>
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
import LinkButton from '@/components/ui-kit/LinkButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import StatCard from '@/components/ui-kit/StatCard.vue'
import { useI18n } from '@/composables/useI18n'
import { rememberProjectOrigin } from '@/composables/useProjectOrigin'
import { roleLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { FolderTree, Globe, Lock, Shield } from '@lucide/vue'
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

function rememberProjectFromGroup(project: ProjectInfo): void {
  const current = group.value
  if (!current) return
  rememberProjectOrigin(project.id, {
    type: 'group',
    groupId: current.id,
    groupName: current.name
  })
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
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: var(--space-3);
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
</style>
