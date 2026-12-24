// @hlv:artifact code-frontend implements spec-gui-ow-001
// @ctx: Navigation state composable — single sidebar persistence store,
// active route, breadcrumbs, and deep-link helpers for ?ref= and ?entity=.

import { computed, ref } from 'vue'

const STORAGE_KEY = 'sidebar-collapsed'

interface NavState {
  sidebarCollapsed: boolean
  activeRoute: string
  breadcrumbs: Array<{ label: string; route: string }>
  selectedRef: string | null
  selectedEntityId: string | null
}

const state = ref<NavState>({
  sidebarCollapsed: false,
  activeRoute: '/',
  breadcrumbs: [],
  selectedRef: null,
  selectedEntityId: null
})

export interface DeepLinkOptions {
  ref?: string | null
  entity?: string | null
}

export function buildDeepLinkQuery(options: DeepLinkOptions): Record<string, string> {
  const query: Record<string, string> = {}
  if (options.ref) query.ref = options.ref
  if (options.entity) query.entity = options.entity
  return query
}

export function useNavigationState() {
  const sidebarCollapsed = computed(() => state.value.sidebarCollapsed)
  const activeRoute = computed(() => state.value.activeRoute)
  const breadcrumbs = computed(() => state.value.breadcrumbs)
  const selectedRef = computed(() => state.value.selectedRef)
  const selectedEntityId = computed(() => state.value.selectedEntityId)

  function toggleSidebar() {
    state.value.sidebarCollapsed = !state.value.sidebarCollapsed
    persistState()
  }

  function setSidebarCollapsed(collapsed: boolean) {
    state.value.sidebarCollapsed = collapsed
    persistState()
  }

  function setActiveRoute(route: string, label?: string) {
    state.value.activeRoute = route
    if (label) {
      state.value.breadcrumbs.push({ label, route })
    }
  }

  function setBreadcrumbs(items: Array<{ label: string; route: string }>) {
    state.value.breadcrumbs = items
  }

  function clearBreadcrumbs() {
    state.value.breadcrumbs = []
  }

  function setSelectedRef(refName: string | null) {
    state.value.selectedRef = refName
  }

  function setSelectedEntityId(entityId: string | null) {
    state.value.selectedEntityId = entityId
  }

  function getDeepLinkQuery(options: DeepLinkOptions = {}): Record<string, string> {
    return buildDeepLinkQuery({
      ref: options.ref ?? state.value.selectedRef,
      entity: options.entity ?? state.value.selectedEntityId
    })
  }

  function persistState() {
    try {
      localStorage.setItem(STORAGE_KEY, String(state.value.sidebarCollapsed))
    } catch {
      // localStorage unavailable — degrade gracefully
    }
  }

  function loadState() {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored !== null) {
        state.value.sidebarCollapsed = stored === 'true'
      }
    } catch {
      // Use defaults
    }
  }

  // Initialize on composable creation
  loadState()

  return {
    sidebarCollapsed,
    activeRoute,
    breadcrumbs,
    selectedRef,
    selectedEntityId,
    toggleSidebar,
    setSidebarCollapsed,
    setActiveRoute,
    setBreadcrumbs,
    clearBreadcrumbs,
    setSelectedRef,
    setSelectedEntityId,
    getDeepLinkQuery
  }
}
