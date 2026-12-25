import {
  getSession,
  isAuthenticated,
  isTokenValid,
  refreshSession,
  savePostLoginRedirect
} from '@/auth/session'
import { isReadOnlyRole } from '@/composables/usePermissions'
import { failRouteNavigation, finishRouteNavigation, startRouteNavigation } from '@/router/progress'
import { logAuthRedirect, logNavigation, logUiEvent } from '@/utils/structured-logger'
// @ctx: vue-router configuration for all application screens per GUI-OW-001
// @hlv:artifact router-index implements GUI-OW-001
import { createRouter, createWebHistory } from 'vue-router'
import type { NavigationGuardNext, RouteLocationNormalized, RouteRecordRaw } from 'vue-router'

// SKIP_AUTH is disabled in production builds — Vite's dead-code elimination
// removes all SKIP_AUTH branches at build time when MODE=production.
// In non-production builds (dev server, dev/e2e images), the runtime
// window.__VEDO_CONFIG__.SKIP_AUTH value is honored.
// NOTE: must use MODE (not import.meta.env.PROD) — vite build sets
// NODE_ENV=production (→ PROD=true) for ANY --mode, so PROD would
// tree-shake SKIP_AUTH even in dev/e2e builds.
const SKIP_AUTH =
  import.meta.env.MODE === 'production'
    ? false
    : (window.__VEDO_CONFIG__?.SKIP_AUTH || 'false') === 'true'

// @ctx: route definitions per GUI-OW-001 Input route enum
const routes: RouteRecordRaw[] = [
  // @hlv GUI_ROUTE_NOT_FOUND
  {
    path: '/',
    name: 'root',
    redirect: '/dashboard/home'
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/pages/LoginPage.vue'),
    meta: { requiresAuth: false, title: 'Login' }
  },
  {
    path: '/auth/callback',
    name: 'auth-callback',
    component: () => import('@/pages/AuthCallbackPage.vue'),
    meta: { requiresAuth: false, title: 'Authenticating' }
  },
  {
    path: '/dashboard',
    redirect: { name: 'dashboard-home' }
  },
  {
    path: '/dashboard/home',
    name: 'dashboard-home',
    component: () => import('@/pages/DashboardPage.vue'),
    meta: { requiresAuth: true, title: 'Dashboard' }
  },
  {
    path: '/dashboard/inbox',
    name: 'inbox',
    component: () => import('@/pages/InboxPage.vue'),
    meta: { requiresAuth: true, title: 'Inbox' }
  },
  {
    path: '/search',
    name: 'search',
    component: () => import('@/pages/SearchPage.vue'),
    meta: { requiresAuth: true, title: 'Search' }
  },
  {
    path: '/project/:id/workspace',
    name: 'ontology-workspace',
    alias: '/ontology/:id/workspace',
    component: () => import('@/pages/OntologyWorkspace.vue'),
    meta: { requiresAuth: true, title: 'Ontology Workspace' }
  },
  {
    path: '/project/:id/overview',
    name: 'project-overview',
    alias: '/ontology/:id/overview',
    component: () => import('@/pages/OntologyOverviewPage.vue'),
    meta: { requiresAuth: true, title: 'Project Overview' }
  },
  {
    path: '/project/:id/releases',
    name: 'project-releases',
    alias: '/ontology/:id/releases',
    component: () => import('@/pages/ReleasesPage.vue'),
    meta: { requiresAuth: true, title: 'Releases' }
  },
  {
    path: '/project/:id/query',
    name: 'ontology-query',
    alias: ['/ontology/:id/query', '/ontology/:id/sparql'],
    component: () => import('@/pages/SPARQLPage.vue'),
    meta: { requiresAuth: true, title: 'SPARQL Query Builder' }
  },
  {
    path: '/dashboard/groups',
    name: 'groups',
    component: () => import('@/pages/GroupsPage.vue'),
    meta: { requiresAuth: true, title: 'Groups' }
  },
  {
    path: '/dashboard/groups/new',
    name: 'group-create',
    component: () => import('@/pages/CreateGroupPage.vue'),
    meta: { requiresAuth: true, requiresCreator: true, title: 'New Group' }
  },
  {
    path: '/dashboard/groups/:id',
    name: 'group-detail',
    component: () => import('@/pages/GroupDetailPage.vue'),
    meta: { requiresAuth: true, title: 'Group Detail' }
  },
  {
    path: '/dashboard/projects',
    name: 'projects',
    component: () => import('@/pages/ProjectsPage.vue'),
    meta: { requiresAuth: true, title: 'Projects' }
  },
  {
    path: '/dashboard/projects/new',
    name: 'project-create',
    component: () => import('@/pages/CreateProjectPage.vue'),
    meta: { requiresAuth: true, requiresCreator: true, title: 'New Project' }
  },
  {
    path: '/dashboard/merge_requests',
    name: 'merge-requests',
    component: () => import('@/pages/MergeRequestsPage.vue'),
    meta: { requiresAuth: true, title: 'Merge Requests' }
  },
  {
    path: '/project/:id/merge_requests',
    name: 'project-merge-requests',
    alias: '/ontology/:id/merge_requests',
    component: () => import('@/pages/MergeRequestsPage.vue'),
    meta: { requiresAuth: true, title: 'Merge Requests' }
  },
  {
    path: '/project/:id/merge_requests/:iid',
    name: 'merge-request-detail',
    alias: '/ontology/:id/merge_requests/:iid',
    component: () => import('@/pages/MergeRequestDetailPage.vue'),
    meta: { requiresAuth: true, title: 'Merge Request' }
  },
  {
    path: '/commits',
    name: 'commits',
    component: () => import('@/pages/RecentCommitsPage.vue'),
    meta: { requiresAuth: true, title: 'Commits' }
  },
  {
    path: '/recent-commits',
    name: 'recent-commits',
    component: () => import('@/pages/RecentCommitsPage.vue'),
    meta: { requiresAuth: true, title: 'Commits' }
  },
  {
    path: '/comments',
    name: 'comments',
    component: () => import('@/pages/CommentsPage.vue'),
    meta: { requiresAuth: true, title: 'Comments' }
  },
  {
    path: '/dashboard/deployments',
    name: 'deployments',
    component: () => import('@/pages/DeploymentsPage.vue'),
    meta: { requiresAuth: true, title: 'Deployments' }
  },
  {
    path: '/metrics',
    name: 'metrics',
    component: () => import('@/pages/MetricsPage.vue'),
    meta: { requiresAuth: true, title: 'Metrics' }
  },
  {
    path: '/project/:id/members',
    name: 'ontology-members',
    alias: '/ontology/:id/members',
    component: () => import('@/pages/MembersPage.vue'),
    meta: { requiresAuth: true, title: 'Members' }
  },
  {
    path: '/project/:id/validation',
    name: 'ontology-validation',
    alias: '/ontology/:id/validation',
    component: () => import('@/pages/ValidationPage.vue'),
    meta: { requiresAuth: true, title: 'Validation' }
  },
  {
    path: '/project/:id/shacl',
    name: 'ontology-shacl',
    alias: '/ontology/:id/shacl',
    component: () => import('@/pages/ShaclPage.vue'),
    meta: { requiresAuth: true, title: 'SHACL Rule Builder' }
  },
  {
    path: '/project/:id/versioning/:view(commits|branches|compare|tags|graph|merge_requests)',
    name: 'ontology-versioning',
    alias: '/ontology/:id/versioning/:view(commits|branches|compare|tags|graph|merge_requests)',
    component: () => import('@/pages/VersioningPage.vue'),
    meta: { requiresAuth: true, title: 'Versioning' }
  },
  {
    path: '/project/:id/agent',
    name: 'project-agent',
    alias: '/ontology/:id/agent',
    component: () => import('@/pages/AgentSandboxPage.vue'),
    meta: { requiresAuth: true, title: 'Agent Sandbox' }
  },
  {
    path: '/organization/agent-policy',
    name: 'agent-policy',
    component: () => import('@/pages/AgentPolicyPage.vue'),
    meta: { requiresAuth: true, title: 'Agent Policy' }
  },
  {
    path: '/project/:id/issues',
    name: 'project-issues',
    alias: '/ontology/:id/issues',
    component: () => import('@/pages/IssuesPage.vue'),
    meta: { requiresAuth: true, title: 'Issues' }
  },
  {
    path: '/authors/:handle',
    name: 'author-profile',
    component: () => import('@/pages/AuthorProfilePage.vue'),
    meta: { requiresAuth: false, title: 'Author Profile' }
  },
  {
    path: '/commissions',
    name: 'commissions',
    component: () => import('@/pages/CommissionsPage.vue'),
    meta: { requiresAuth: true, title: 'Commissions' }
  },
  {
    path: '/help',
    name: 'help',
    component: () => import('@/pages/HelpPage.vue'),
    meta: { requiresAuth: true, title: 'Help' }
  },
  {
    path: '/public/:id',
    name: 'public-ontology',
    component: () => import('@/pages/PublicOntologyPage.vue'),
    meta: { requiresAuth: false, title: 'Public Ontology' }
  },
  // @hlv GUI_ROUTE_NOT_FOUND
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFoundPage.vue'),
    meta: { requiresAuth: false, title: 'Not Found' }
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes
})

// @ctx: auth guard per GUI-OW-001 Invariant 1 — all protected routes must have auth guard
// @hlv GUI_AUTH_REQUIRED
router.beforeEach(
  async (
    to: RouteLocationNormalized,
    _from: RouteLocationNormalized,
    next: NavigationGuardNext
  ) => {
    startRouteNavigation()
    logUiEvent('router.navigation.start', { routeName: String(to.name ?? 'unknown') }, 'debug')
    logNavigation({ route: to.name as string, path: to.path })

    // Skip auth in test mode — avoids Keycloak redirection in Playwright E2E
    if (SKIP_AUTH) {
      next()
      return
    }

    if (to.meta.requiresAuth) {
      if (!isAuthenticated()) {
        const session = getSession()
        if (session?.refreshToken) {
          const refreshed = await refreshSession()
          if (refreshed) {
            logAuthRedirect({ reason: 'token_refreshed', target: to.path })
            next()
            return
          }
        }
        const reason = session ? 'token_expired' : 'unauthenticated'
        savePostLoginRedirect(to.fullPath)
        logAuthRedirect({ reason, target: to.path })
        // @hlv GUI_AUTH_REQUIRED
        next({ name: 'login', query: { redirect: to.fullPath } })
        return
      }
      if (!isTokenValid()) {
        savePostLoginRedirect(to.fullPath)
        logAuthRedirect({ reason: 'token_expired', target: to.path })
        // @hlv GUI_AUTH_REQUIRED
        next({ name: 'login', query: { redirect: to.fullPath } })
        return
      }
    }

    if (to.meta.requiresCreator && isReadOnlyRole(getSession()?.roles?.[0])) {
      logUiEvent(
        'ui.action.blocked',
        {
          action: 'route.create',
          reason: 'role_forbidden',
          routeName: String(to.name ?? 'unknown')
        },
        'debug'
      )
      next({ name: to.name === 'group-create' ? 'groups' : 'projects' })
      return
    }

    // @ctx: redirect authenticated users away from login
    if (to.name === 'login' && isAuthenticated()) {
      next('/dashboard/home')
      return
    }

    next()
  }
)

router.afterEach((to, _from, failure) => {
  const durationMs = finishRouteNavigation()
  if (failure) {
    logUiEvent(
      'router.navigation.failed',
      {
        routeName: String(to.name ?? 'unknown'),
        durationMs,
        errorCode: 'navigation_failure'
      },
      'warn'
    )
    return
  }
  logUiEvent(
    'router.navigation.done',
    { routeName: String(to.name ?? 'unknown'), durationMs },
    'debug'
  )
})

router.onError((error, to) => {
  const errorCode = error instanceof Error ? error.name || 'route_error' : 'route_error'
  const routeName = String(to?.name ?? 'unknown')
  const durationMs = failRouteNavigation(routeName, errorCode)
  logUiEvent('router.navigation.failed', { routeName, durationMs, errorCode }, 'warn')
})

export default router
