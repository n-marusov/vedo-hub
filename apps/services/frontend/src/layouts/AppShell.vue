<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: AppShell — Lattice application shell with topbar, sidebar, mobile drawer, skip link, theme and command palette -->
<template>
  <RouteProgress />
  <RouteErrorBoundary v-if="!showShell">
    <router-view />
  </RouteErrorBoundary>

  <div v-else ref="shellRef" class="shell">
    <SkipLink />
    <AppTopbar
      :search-query="searchQuery"
      :theme-label="themeLabel"
      :theme-icon="themeIcon"
      :display-name="displayName"
      :display-initials="displayInitials"
      :nav-counts="navCounts"
      :drawer-open="drawerOpen"
      @update:search-query="searchQuery = $event"
      @search="handleSearch"
      @create="handleCreate"
      @help="handleHelp"
      @toggle-theme="toggleTheme"
      @toggle-locale="handleToggleLocale"
      @open-search="openPalette()"
      @open-drawer="openDrawer"
      @navigate="navigate"
    />

    <div class="shell-main">
      <WorkspaceSidebar
        :items="sidebarItems"
        :collapsed="collapsed"
        @help="handleHelp"
        @toggle="toggleSidebar"
      />

      <main id="main-content" class="shell-content" tabindex="-1">
        <RouteErrorBoundary>
          <router-view />
        </RouteErrorBoundary>
      </main>
    </div>
  </div>

  <MobileNavDrawer
    v-if="showShell"
    :open="drawerOpen"
    :items="sidebarItems"
    @close="closeDrawer"
    @navigate="navigate"
  />
  <Toast />
  <ErrorCenter />
  <CommandPalette v-if="showShell" />
  <TooltipLayer />
</template>

<script setup lang="ts">
import { getCommentCount } from '@/api/comments'
import { getDashboard } from '@/api/dashboard'
import { getDeploymentCount } from '@/api/deployments'
import { getInboxCounters } from '@/api/inbox'
import { listMergeRequests } from '@/api/merge-requests'
import { listGroups, listProjects } from '@/api/org'
import { getCommitCount } from '@/api/versioning'
import AppTopbar from '@/components/layout/AppTopbar.vue'
import MobileNavDrawer from '@/components/layout/MobileNavDrawer.vue'
import RouteErrorBoundary from '@/components/layout/RouteErrorBoundary.vue'
import RouteProgress from '@/components/layout/RouteProgress.vue'
import SkipLink from '@/components/layout/SkipLink.vue'
import WorkspaceSidebar, { type SidebarNavItem } from '@/components/layout/WorkspaceSidebar.vue'
import CommandPalette from '@/components/organisms/CommandPalette.vue'
import ErrorCenter from '@/components/ui-kit/ErrorCenter.vue'
import Toast from '@/components/ui-kit/Toast.vue'
import TooltipLayer from '@/components/ui-kit/TooltipLayer.vue'
import { useCommandPalette } from '@/composables/useCommandPalette'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useI18n } from '@/composables/useI18n'
import { useNavigationState } from '@/composables/useNavigationState'
import { usePermissions } from '@/composables/usePermissions'
import { applyThemeMode, resolveInitialTheme } from '@/theme/manager'
import type { ThemeMode } from '@/theme/types'
import { logUiEvent } from '@/utils/structured-logger'
import {
  Bot,
  CircleAlert,
  Cloud,
  Folder,
  GitMerge,
  History,
  Inbox,
  Layers,
  LayoutDashboard,
  MessageSquare,
  Moon,
  PencilRuler,
  Rocket,
  Shield,
  Sun,
  Terminal,
  Users
} from '@lucide/vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const route = useRoute()
const router = useRouter()
const { displayName, displayInitials } = useCurrentUser()
const { t, toggleLocale } = useI18n()
const { openPalette, isOpen: paletteOpen } = useCommandPalette()
const { canCreateProjects, canCreateGroups } = usePermissions()

const searchQuery = ref('')
const drawerOpen = ref(false)
const shellRef = ref<HTMLElement | null>(null)

function syncShellInert(): void {
  const shell = shellRef.value
  if (!shell) return
  if (paletteOpen.value || drawerOpen.value) {
    shell.setAttribute('inert', '')
  } else {
    shell.removeAttribute('inert')
  }
}

watch([paletteOpen, drawerOpen], syncShellInert, { flush: 'post' })

const showShell = computed(() => {
  return !['login', 'not-found', 'public-ontology', 'auth-callback', 'author-profile'].includes(
    String(route.name)
  )
})

const navCounts = reactive({
  inbox: '0',
  groups: '0',
  projects: '0',
  mr: '0',
  commits: '0',
  comments: '0',
  deployments: '0'
})

onMounted(async () => {
  await router.isReady()
  if (!showShell.value) return

  const [
    inboxResult,
    mergeRequestsResult,
    groupsResult,
    projectsResult,
    commentsResult,
    commitsResult,
    deploymentsResult
  ] = await Promise.allSettled([
    getInboxCounters(),
    listMergeRequests({ state: 'opened', perPage: 100 }),
    listGroups(),
    listProjects(),
    getCommentCount(),
    getCommitCount(),
    getDeploymentCount()
  ])

  let inboxLoaded = false
  if (inboxResult.status === 'fulfilled') {
    const counters = inboxResult.value
    navCounts.inbox = String(counters.unread || 0)
    navCounts.mr = String(counters.reviewRequested || 0)
    inboxLoaded = true
  }
  if (mergeRequestsResult.status === 'fulfilled') {
    navCounts.mr = String(mergeRequestsResult.value.length || 0)
  }
  if (groupsResult.status === 'fulfilled') {
    navCounts.groups = String(groupsResult.value.length || 0)
  }
  if (projectsResult.status === 'fulfilled') {
    navCounts.projects = String(projectsResult.value.items.length || 0)
  }
  if (commentsResult.status === 'fulfilled') {
    navCounts.comments = String(commentsResult.value || 0)
  }
  if (commitsResult.status === 'fulfilled') {
    navCounts.commits = String(commitsResult.value || 0)
  }
  if (deploymentsResult.status === 'fulfilled') {
    navCounts.deployments = String(deploymentsResult.value || 0)
  }

  if (inboxLoaded) return
  try {
    const dash = await getDashboard()
    const mrWidget = dash.widgets?.find((w) => w.title === 'Merge Requests')
    if (mrWidget) navCounts.mr = String(mrWidget.count || 0)
    const attMR = dash.attentionItems?.filter((a) => a.text.includes('merge request'))
    if (attMR?.length) navCounts.mr = String(attMR.reduce((sum, a) => sum + (a.count || 0), 0))
  } catch (error) {
    logUiEvent(
      'ui.shell.dashboard_unavailable',
      {
        action: 'load_counters',
        error: error instanceof Error ? error.message : String(error)
      },
      'warn'
    )
  }
})

const mainItems = computed<SidebarNavItem[]>(() => [
  {
    key: 'nav.home',
    label: t('nav.home'),
    icon: LayoutDashboard,
    to: '/dashboard/home',
    matches: ['/dashboard/home']
  },
  {
    key: 'nav.inbox',
    label: t('nav.inbox'),
    icon: Inbox,
    to: '/dashboard/inbox',
    matches: ['/dashboard/inbox'],
    badge: navCounts.inbox
  },
  {
    key: 'nav.groups',
    label: t('nav.groups'),
    icon: Layers,
    to: '/dashboard/groups',
    matches: ['/dashboard/groups', '/dashboard/groups/new', '/dashboard/groups/'],
    badge: navCounts.groups
  },
  {
    key: 'nav.projects',
    label: t('nav.projects'),
    icon: Folder,
    to: '/dashboard/projects',
    matches: ['/dashboard/projects'],
    badge: navCounts.projects
  },
  {
    key: 'nav.merge_requests',
    label: t('nav.merge_requests_all'),
    icon: GitMerge,
    to: '/dashboard/merge_requests',
    matches: ['/dashboard/merge_requests'],
    badge: navCounts.mr
  },
  {
    key: 'nav.commits',
    label: t('nav.commits'),
    icon: History,
    to: '/commits',
    matches: ['/commits', '/recent-commits'],
    badge: navCounts.commits
  },
  {
    key: 'nav.comments',
    label: t('nav.comments'),
    icon: MessageSquare,
    to: '/comments',
    matches: ['/comments'],
    badge: navCounts.comments
  },
  {
    key: 'nav.deployments',
    label: t('nav.deployments'),
    icon: Cloud,
    to: '/dashboard/deployments',
    matches: ['/dashboard/deployments'],
    badge: navCounts.deployments
  }
])

const groupNavItems = computed<SidebarNavItem[]>(() => {
  const id = String(route.params.id ?? '')
  if (route.name !== 'group-detail' || !id) return []
  const base = `/dashboard/groups/${id}`
  const section = t('nav.group_section')
  return [
    {
      key: 'group.overview',
      label: t('nav.group_overview'),
      icon: Layers,
      to: base,
      matches: [base],
      section
    },
    {
      key: 'group.all_groups',
      label: t('nav.all_groups'),
      icon: Folder,
      to: '/dashboard/groups',
      matches: ['/dashboard/groups']
    }
  ]
})

const projectNavItems = computed<SidebarNavItem[]>(() => {
  const id = String(route.params.id ?? '')
  const isProjectPath = /^\/(?:project|ontology)\/[^/]+/.test(route.path)
  if (!id || !isProjectPath) return []
  const base = `/project/${id}`
  const projectSection = t('nav.project_section')
  return [
    {
      key: 'project.overview',
      label: t('nav.overview'),
      icon: LayoutDashboard,
      to: `${base}/overview`,
      matches: [`${base}/overview`]
    },
    {
      key: 'project.editor',
      label: t('nav.project_editor'),
      icon: PencilRuler,
      to: `${base}/workspace`,
      matches: [`${base}/workspace`]
    },
    {
      key: 'project.releases',
      label: t('nav.releases'),
      icon: Rocket,
      to: `${base}/releases`,
      matches: [`${base}/releases`]
    },
    {
      key: 'project.query',
      label: t('nav.query'),
      icon: Terminal,
      to: `${base}/query`,
      matches: [`${base}/query`]
    },
    {
      key: 'project.members',
      label: t('nav.members'),
      icon: Users,
      to: `${base}/members`,
      matches: [`${base}/members`]
    },
    {
      key: 'project.validation',
      label: t('nav.validation'),
      icon: Shield,
      to: `${base}/validation`,
      matches: [`${base}/validation`]
    },
    {
      key: 'project.issues',
      label: t('nav.issues'),
      icon: CircleAlert,
      to: `${base}/issues`,
      matches: [`${base}/issues`]
    },
    {
      key: 'project.agent',
      label: t('nav.agent'),
      icon: Bot,
      to: `${base}/agent`,
      matches: [`${base}/agent`]
    },
    {
      key: 'project.versioning',
      label: t('nav.versioning'),
      icon: History,
      to: `${base}/versioning/commits`,
      matches: [`${base}/versioning`]
    },
    {
      key: 'project.merge_requests',
      label: t('nav.merge_requests'),
      icon: GitMerge,
      to: `${base}/merge_requests`,
      matches: [`${base}/merge_requests`]
    }
  ].map((item) => ({ ...item, section: projectSection }))
})

const sidebarItems = computed<SidebarNavItem[]>(() => {
  if (projectNavItems.value.length > 0) return projectNavItems.value
  return [...mainItems.value, ...groupNavItems.value]
})

function navigate(to: string): void {
  const resolved = router.resolve(to)
  logUiEvent('shell.route.navigate', { routeName: resolved.name ?? to }, 'debug')
  router.push(to)
}

const { sidebarCollapsed: collapsed, toggleSidebar: toggleNavigationSidebar } = useNavigationState()
const currentTheme = ref<ThemeMode>(resolveInitialTheme())
applyThemeMode(currentTheme.value, false)

const themeIcon = computed(() => (currentTheme.value === 'dark' ? Sun : Moon))
const themeLabel = computed(() =>
  currentTheme.value === 'dark' ? t('theme.switch_to_light') : t('theme.switch_to_dark')
)

onMounted(() => {
  document.addEventListener('keydown', handleShellKeydown)
  scheduleHeavyRoutePrefetch()
})

function scheduleHeavyRoutePrefetch(): void {
  if (!import.meta.env.PROD) return
  const prefetch = () => {
    void import('@/pages/OntologyWorkspace.vue')
    void import('@/pages/DashboardPage.vue')
  }
  const idleCallback = (
    window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
    }
  ).requestIdleCallback
  if (typeof idleCallback === 'function') {
    idleCallback(prefetch, { timeout: 3000 })
  } else {
    globalThis.setTimeout(prefetch, 1500)
  }
}

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleShellKeydown)
})

function toggleSidebar(): void {
  toggleNavigationSidebar()
  logUiEvent('shell.nav.toggle', { collapsed: collapsed.value })
}

function toggleTheme(): void {
  const next = currentTheme.value === 'dark' ? 'light' : 'dark'
  applyThemeMode(next)
  currentTheme.value = next
  logUiEvent('shell.theme.change', { mode: next })
}

function handleToggleLocale(): void {
  toggleLocale()
  logUiEvent('shell.locale.toggle', {}, 'debug')
}

function openDrawer(): void {
  drawerOpen.value = true
  logUiEvent('shell.drawer.open', { source: 'topbar' })
}

function closeDrawer(reason: string): void {
  if (!drawerOpen.value) return
  drawerOpen.value = false
  logUiEvent('shell.drawer.close', { reason })
}

function handleCreate(target = 'new-project'): void {
  const allowed = target === 'new-group' ? canCreateGroups.value : canCreateProjects.value
  if (!allowed) {
    logUiEvent(
      'ui.action.blocked',
      { action: 'shell.create', reason: 'role_forbidden', target },
      'debug'
    )
    return
  }
  const route = target === 'new-group' ? '/dashboard/groups/new' : '/dashboard/projects/new'
  logUiEvent('shell.header.action', { action: 'create', target }, 'debug')
  router.push(route)
}

function handleHelp(): void {
  logUiEvent('shell.header.action', { action: 'help' }, 'debug')
  router.push('/help')
}

function handleSearch(): void {
  if (!searchQuery.value.trim()) return
  const queryText = searchQuery.value.trim()
  // The palette owns the query before the header input is cleared.
  openPalette(queryText)
  searchQuery.value = ''
}

function handleShellKeydown(event: KeyboardEvent): void {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    openPalette()
    return
  }
  if (event.key === '/' && !isInputFocused()) {
    event.preventDefault()
    openPalette()
    return
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') {
    event.preventDefault()
    toggleSidebar()
    return
  }
  if (event.key === 'Escape' && drawerOpen.value) {
    closeDrawer('escape')
  }
}

function isInputFocused(): boolean {
  const el = document.activeElement
  return (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable)
  )
}
</script>

<style scoped>
.shell {
  height: 100vh;
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(
      900px 480px at 72% -8%,
      color-mix(in srgb, var(--primary) 8%, transparent),
      transparent 68%
    ),
    var(--background);
  color: var(--foreground);
}

.shell-main {
  flex: 1;
  min-height: 0;
  display: flex;
}

.shell-content {
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  overflow-y: auto;
  background: transparent;
}

.shell-content:focus-visible {
  outline: none;
}
</style>
