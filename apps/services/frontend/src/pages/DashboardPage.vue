<!-- @hlv:artifact code-frontend implements spec-gui-dash-001 -->
<!-- @ctx: Dashboard command center — Lattice KPI strip, attention queue, activity feed, recent ontologies, fork quick start -->
<template>
  <PageShell class="dash-page" width="wide" :aria-label="t('dashboard.page_label')">
    <PageHeader
      :icon="LayoutDashboard"
      title-class="dash-title"
      :title="t('nav.home')"
      :hint="t('dashboard.page_hint')"
      :breadcrumbs="[
        { label: t('dashboard.breadcrumb_workspace'), to: '/dashboard/home' },
        { label: t('dashboard.breadcrumb_home') }
      ]"
    />

    <section class="dash-greeting card">
      <div class="dash-avatar" aria-hidden="true">
        <span v-if="displayInitials !== '?'" class="avatar-initials">{{ displayInitials }}</span>
        <User v-else :size="24" />
      </div>
      <div class="dash-greeting-text">
        <h2 class="dash-name">{{ displayName }}</h2>
        <p class="dash-role">{{ userRole }}</p>
      </div>
    </section>

    <ForkQuickStart
      :title="t('dashboard.fork_title')"
      :description="t('dashboard.fork_desc')"
      :projects="demoProjects"
    />

    <p v-if="partialWarning" class="dash-partial" role="status" data-testid="dashboard-partial">
      {{ partialWarning }}
    </p>

    <DashboardKpiStrip
      :widgets="resolvedWidgets"
      :loading="loading"
      :error="error"
      @open="openWidget"
      @retry="fetchDashboard"
    />

    <section v-if="!loading && !error" class="dash-columns">
      <div class="dash-left">
        <AttentionQueue
          :title="t('dashboard.attention_title')"
          :filter-label="attentionFilterLabel"
          :empty-label="t('dashboard.all_clear')"
          :items="resolvedAttentionItems"
          @toggle-filter="toggleAttentionFilter"
        />
        <ActivityFeed
          :title="t('dashboard.activity_title')"
          :filter="activityFilter"
          :all-label="t('dashboard.filter_all_team')"
          :mine-label="t('dashboard.filter_mine')"
          :groups="resolvedActivityGroups"
          @update:filter="activityFilter = $event"
        />
      </div>

      <RecentOntologies
        :title="t('dashboard.recent_ontologies')"
        :empty-label="t('dashboard.recent_empty')"
        :ontologies="resolvedRecentOntologies"
        @open="navigateToOntology"
      />
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import { type DashboardData, getDashboard } from '@/api/dashboard'
import { getUserRole } from '@/auth/session'
import ActivityFeed, { type DashboardActivityGroup } from '@/components/dashboard/ActivityFeed.vue'
import AttentionQueue, {
  type DashboardAttentionItem
} from '@/components/dashboard/AttentionQueue.vue'
import DashboardKpiStrip, {
  type DashboardWidgetItem
} from '@/components/dashboard/DashboardKpiStrip.vue'
import ForkQuickStart from '@/components/dashboard/ForkQuickStart.vue'
import RecentOntologies, {
  type DashboardRecentOntology
} from '@/components/dashboard/RecentOntologies.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useI18n } from '@/composables/useI18n'
import { rememberProjectOrigin } from '@/composables/useProjectOrigin'
import { attentionKindLabel, attentionTone } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import {
  AlertCircle,
  Folder,
  GitMerge,
  LayoutDashboard,
  MessageSquare,
  User,
  UserCheck
} from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const { displayName, displayInitials } = useCurrentUser()
const userRole = computed(() => getUserRole() || t('dashboard.role_default'))
const activityFilter = ref(t('dashboard.filter_all_team'))
const attentionUnreadOnly = ref(false)
const attentionFilterLabel = computed(() =>
  attentionUnreadOnly.value ? t('dashboard.filter_unread') : t('dashboard.filter_everything')
)

const loading = ref(false)
const error = ref<string | null>(null)
const dashData = ref<DashboardData | null>(null)

async function fetchDashboard() {
  loading.value = true
  error.value = null
  try {
    dashData.value = await getDashboard()
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'dashboard')
    logUiEvent('dashboard.load.failed', { errorKind: 'dashboard' }, 'error')
  } finally {
    loading.value = false
  }
}
onMounted(() => {
  fetchDashboard()
})

function mapWidgetIcon(iconName: string): typeof GitMerge {
  const icons: Record<string, typeof GitMerge> = {
    'git-merge': GitMerge,
    'user-check': UserCheck,
    'message-square': MessageSquare,
    folder: Folder
  }
  return icons[iconName] || GitMerge
}

const demoProjects = computed(() => dashData.value?.demoProjects ?? [])

function localizedWidgetTitle(widget: DashboardData['widgets'][number]): string {
  if (!widget.id) return widget.title
  const key = `dashboard.widget_${widget.id}_title`
  const label = t(key)
  return label === key ? widget.title : label
}

function localizedWidgetSubtitle(widget: DashboardData['widgets'][number]): string {
  if (!widget.id) return widget.subtitle
  const key = `dashboard.widget_${widget.id}_subtitle`
  const label = t(key)
  return label === key ? widget.subtitle : label
}

const resolvedWidgets = computed<DashboardWidgetItem[]>(() => {
  const widgets = dashData.value?.widgets
  if (!widgets) return []
  return widgets.map((w) => {
    const subtitle = localizedWidgetSubtitle(w)
    return {
      title: localizedWidgetTitle(w),
      value: String(w.count),
      subtitle: w.error ? `${subtitle} · ${t('dashboard.widget_unavailable')}` : subtitle,
      time: w.time,
      icon: mapWidgetIcon(w.icon),
      tone: w.error ? 'warning' : w.icon === 'message-square' ? 'warning' : 'primary',
      filter: w.id
    }
  })
})

function openWidget(widget: DashboardWidgetItem): void {
  logUiEvent('dashboard.widget.open', { widget: widget.filter })
  if (widget.filter === 'projects') {
    void router.push('/dashboard/projects')
    return
  }
  void router.push({
    path: '/dashboard/inbox',
    query: { filter: widget.filter }
  })
}

const partialWarning = computed(() => {
  const errors = dashData.value?.errors ?? {}
  const failedSources = Object.keys(errors)
  if (failedSources.length === 0) return null
  return t('dashboard.partial_warning', { sources: failedSources.join(', ') })
})

const resolvedAttentionItems = computed<DashboardAttentionItem[]>(() => {
  const items = dashData.value?.attentionItems
  if (!items) return []
  return items.map((a) => ({
    id: a.id,
    text: a.text,
    severity: attentionTone(a.severity),
    label: attentionKindLabel(a.severity, t) || a.severity,
    time: ''
  }))
})

function mapActivityIcon(type: string): typeof GitMerge {
  const icons: Record<string, typeof GitMerge> = {
    merge_request: GitMerge,
    commit: GitMerge,
    comment: MessageSquare
  }
  return icons[type] || AlertCircle
}

function mapActivityTone(type: string): 'info' | 'success' | 'warning' | 'error' {
  switch (type) {
    case 'merge_request':
      return 'info'
    case 'commit':
      return 'success'
    case 'comment':
      return 'warning'
    default:
      return 'error'
  }
}

const resolvedActivityGroups = computed<DashboardActivityGroup[]>(() => {
  const feed = dashData.value?.activityFeed
  if (!feed) return []
  const items = feed.map((a) => ({
    id: a.id,
    icon: mapActivityIcon(a.type),
    tone: mapActivityTone(a.type),
    text: a.text,
    user: a.author ? `@${a.author.toLowerCase()}` : '',
    time: formatTimeAgo(a.timestamp)
  }))
  return [{ label: t('dashboard.activity_recent'), items }]
})

const resolvedRecentOntologies = computed<DashboardRecentOntology[]>(() => {
  const ontos = dashData.value?.recentOntologies
  if (!ontos) return []
  return ontos.map((o) => ({
    id: o.id,
    name: o.name,
    description: o.description || '',
    visibility: o.visibility || ''
  }))
})

function navigateToOntology(ontologyId: string): void {
  rememberProjectOrigin(ontologyId, { type: 'projects' })
  logUiEvent('dashboard.ontology.open', { source: 'recent' })
  router.push(`/project/${ontologyId}/workspace`)
}

function toggleAttentionFilter(): void {
  attentionUnreadOnly.value = !attentionUnreadOnly.value
}

function formatTimeAgo(timestamp: string): string {
  if (!timestamp) return ''
  const now = Date.now()
  const then = new Date(timestamp).getTime()
  const minutes = Math.floor((now - then) / 60000)
  if (minutes < 60) return t('dashboard.time_ago_m', { n: String(minutes) })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('dashboard.time_ago_h', { n: String(hours) })
  return t('dashboard.time_ago_d', { n: String(Math.floor(hours / 24)) })
}
</script>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: 16px;
  box-shadow: var(--shadow-sm);
}

.dash-greeting {
  position: relative;
  overflow: hidden;
  padding: var(--space-6);
  display: flex;
  align-items: center;
  gap: var(--space-4);
  background:
    radial-gradient(
      420px 220px at 100% 0%,
      color-mix(in srgb, var(--primary) 16%, transparent),
      transparent 70%
    ),
    linear-gradient(
      155deg,
      color-mix(in srgb, var(--card) 82%, var(--primary) 18%),
      var(--card)
    );
}

.dash-avatar {
  width: 64px;
  height: 64px;
  border-radius: 20px;
  background: var(--gradient-primary);
  color: var(--primary-foreground);
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  box-shadow: 0 10px 24px -12px color-mix(in srgb, var(--primary) 75%, transparent);
  flex-shrink: 0;
}

.avatar-initials {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-bold);
  color: var(--primary-foreground);
}

.dash-greeting-text {
  flex: 1;
  min-width: 0;
}

.dash-name {
  margin: 0;
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.03em;
}

.dash-role {
  margin: var(--space-1) 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.status-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.status-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.status-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.status-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.dash-columns {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
  width: 100%;
  min-width: 0;
}

.dash-columns > * {
  min-width: 0;
  max-width: 100%;
}

.dash-left {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  min-width: 0;
}

@media (max-width: 1023px) {
  .dash-columns {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 480px) {
  .dash-greeting {
    flex-wrap: wrap;
  }
}
</style>
