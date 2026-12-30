import { mapApiError } from '@/api/errors'
import { type SearchResultItem, type SearchScope, searchGlobal } from '@/api/search'
import { useI18n } from '@/composables/useI18n'
import { usePermissions } from '@/composables/usePermissions'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { computed, getCurrentInstance, nextTick, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { RouteLocationNormalizedLoaded, Router } from 'vue-router'

export interface CommandItem extends SearchResultItem {
  shortcut?: string
}

export const COMMAND_SCOPES: SearchScope[] = [
  'all',
  'entities',
  'classes',
  'properties',
  'individuals',
  'merge_requests',
  'commits',
  'comments',
  'projects',
  'commands'
]

const isOpen = ref(false)
const query = ref('')
const scope = ref<SearchScope>('all')
const results = ref<SearchResultItem[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const activeIndex = ref(0)

let searchTimer: number | null = null
let previousFocus: HTMLElement | null = null
let routerRef: Router | null = null
let routeRef: RouteLocationNormalizedLoaded | null = null

function parseQualifiers(raw: string): {
  text: string
  isOpen: boolean
  author?: string
  branch?: string
} {
  const isOpenQualifier = /\bis:open\b/i.test(raw)
  const authorMatch = raw.match(/\bauthor:([^\s]+)/i)
  const branchMatch = raw.match(/\bbranch:([^\s]+)/i)
  const text = raw.replace(/\b(is:open|author:[^\s]+|branch:[^\s]+)\b/gi, '').trim()
  return {
    text,
    isOpen: isOpenQualifier,
    author: authorMatch?.[1],
    branch: branchMatch?.[1]
  }
}

export function useCommandPalette() {
  const { t } = useI18n()
  const { canCreateProjects } = usePermissions()
  const instance = getCurrentInstance()
  const router = instance ? useRouter() : null
  const route = instance ? useRoute() : null
  if (router) routerRef = router
  if (route) routeRef = route

  const isProjectContext = computed(() => {
    const path = routeRef?.path ?? ''
    const params = routeRef?.params as Record<string, unknown> | undefined
    const projectPath = path === '' || path.startsWith('/project/') || path.startsWith('/ontology/')
    return typeof params?.id === 'string' && projectPath
  })

  const commands = computed<CommandItem[]>(() => {
    if (!isProjectContext.value) return []
    const all: CommandItem[] = [
      {
        id: 'command-new-class',
        type: 'command',
        label: t('palette.command_new_class'),
        subtitle: t('palette.command_new_class_subtitle')
      },
      {
        id: 'command-run-validation',
        type: 'command',
        label: t('palette.command_run_validation'),
        subtitle: t('palette.command_run_validation_subtitle')
      },
      {
        id: 'command-open-mr',
        type: 'command',
        label: t('palette.command_open_mr'),
        subtitle: t('palette.command_open_mr_subtitle')
      },
      {
        id: 'command-switch-branch',
        type: 'command',
        label: t('palette.command_switch_branch'),
        subtitle: t('palette.command_switch_branch_subtitle')
      }
    ]
    return canCreateProjects.value
      ? all
      : all.filter((command) => command.id !== 'command-new-class')
  })

  const items = computed<CommandItem[]>(() => {
    const term = parseQualifiers(query.value).text.toLowerCase()
    const localCommands =
      scope.value === 'all' || scope.value === 'commands'
        ? commands.value.filter(
            (command) =>
              !term ||
              command.label.toLowerCase().includes(term) ||
              command.subtitle.toLowerCase().includes(term)
          )
        : []
    const allowedTypes: Record<string, string[]> = {
      entities: ['class', 'property', 'individual'],
      classes: ['class'],
      properties: ['property'],
      individuals: ['individual'],
      comments: ['comment'],
      merge_requests: ['merge_request'],
      commits: ['commit'],
      projects: ['project']
    }
    const filteredResults = results.value.filter((item) => {
      if (scope.value !== 'all' && scope.value !== 'commands') {
        const allowed = allowedTypes[scope.value]
        if (allowed && !allowed.includes(item.type)) return false
      }
      return true
    })
    return [...localCommands, ...filteredResults]
  })

  const activeOptionId = computed(() =>
    items.value[activeIndex.value]
      ? `command-palette-option-${items.value[activeIndex.value].id}`
      : undefined
  )

  function currentProjectId(): string | null {
    const params = routeRef?.params as Record<string, unknown> | undefined
    return typeof params?.id === 'string' ? params.id : null
  }

  function scheduleSearch(): void {
    if (searchTimer !== null) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    searchTimer = window.setTimeout(() => {
      searchTimer = null
      void runSearch()
    }, 120)
  }

  function syncSearchRoute(): void {
    if (!routerRef || !routeRef) return
    if (routeRef.name !== 'search' && routeRef.path !== '/search') return
    const currentQ = typeof routeRef.query?.q === 'string' ? routeRef.query.q : ''
    if (currentQ === query.value) return
    const nextQuery = { ...(routeRef.query ?? {}) }
    if (query.value) {
      nextQuery.q = query.value
    } else {
      nextQuery.q = null
    }
    void routerRef.replace({ path: routeRef.path, query: nextQuery })
  }

  async function runSearch(): Promise<void> {
    syncSearchRoute()
    const parsed = parseQualifiers(query.value)
    const projectId = currentProjectId() ?? undefined
    if (!parsed.text && !parsed.isOpen && !parsed.author && !parsed.branch) {
      results.value = []
      error.value = null
      loading.value = false
      return
    }
    loading.value = true
    error.value = null
    try {
      const response = await searchGlobal(parsed.text, {
        scope: scope.value,
        projectId,
        limit: 20,
        isOpen: parsed.isOpen,
        author: parsed.author,
        branch: parsed.branch
      })
      results.value = response.items.filter((item) => {
        if (parsed.isOpen && item.state && !['open', 'opened'].includes(item.state.toLowerCase())) {
          return false
        }
        if (
          parsed.author &&
          item.author &&
          !item.author.toLowerCase().includes(parsed.author.toLowerCase())
        ) {
          return false
        }
        if (
          parsed.branch &&
          item.branch &&
          !item.branch.toLowerCase().includes(parsed.branch.toLowerCase())
        ) {
          return false
        }
        return true
      })
      activeIndex.value = 0
      logUiEvent(
        'ui.command-palette',
        {
          action: 'search',
          scope: scope.value,
          queryLength: parsed.text.length,
          resultCount: results.value.length
        },
        'debug'
      )
    } catch (err: unknown) {
      const mapped = mapApiError(err)
      error.value =
        mapped.code === 'unavailable'
          ? t('palette.unavailable')
          : describeApiError(err, t, 'command-palette')
      results.value = []
      logUiEvent('ui.command-palette', { action: 'search_error', errorCode: mapped.code }, 'error')
    } finally {
      loading.value = false
    }
  }

  function openPalette(initialQuery = ''): void {
    previousFocus = document.activeElement as HTMLElement | null
    isOpen.value = true
    query.value = initialQuery
    scope.value = 'all'
    activeIndex.value = 0
    results.value = []
    error.value = null
    logUiEvent('ui.command-palette', { action: 'open', scope: 'all' }, 'debug')
    if (initialQuery) scheduleSearch()
  }

  function closePalette(): void {
    if (!isOpen.value) return
    isOpen.value = false
    if (searchTimer !== null) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    logUiEvent('ui.command-palette', { action: 'close' }, 'debug')
    const target = previousFocus
    previousFocus = null
    void nextTick(() => {
      if (!target) return
      // Header search controls must not keep a stray focus ring after the palette closes.
      if (target.matches('.header-search-input, .header-search-trigger')) {
        target.blur()
        return
      }
      target.focus?.()
    })
  }

  function setQuery(value: string): void {
    query.value = value
    activeIndex.value = 0
    scheduleSearch()
  }

  function setScope(nextScope: SearchScope): void {
    scope.value = nextScope
    activeIndex.value = 0
    scheduleSearch()
    logUiEvent(
      'ui.command-palette',
      { action: 'scope', scope: nextScope, queryLength: query.value.length },
      'debug'
    )
  }

  function moveActive(delta: number): void {
    const total = items.value.length
    if (total === 0) return
    activeIndex.value = (activeIndex.value + delta + total) % total
  }

  function navigateForCommand(id: string): void {
    const projectId = currentProjectId()
    if (id === 'command-new-class') {
      void routerRef?.push(
        projectId
          ? {
              path: `/project/${projectId}/workspace`,
              query: { create: 'class' }
            }
          : '/dashboard/projects'
      )
      return
    }
    if (id === 'command-run-validation') {
      void routerRef?.push(projectId ? `/project/${projectId}/validation` : '/dashboard/projects')
      return
    }
    if (id === 'command-open-mr') {
      void routerRef?.push(
        projectId ? `/project/${projectId}/merge_requests` : '/dashboard/merge_requests'
      )
      return
    }
    if (id === 'command-switch-branch') {
      void routerRef?.push(projectId ? `/project/${projectId}/workspace` : '/dashboard/projects')
    }
  }

  function executeItem(item: CommandItem): void {
    logUiEvent(
      'ui.command-palette',
      {
        action: 'select',
        scope: scope.value,
        resultType: item.type,
        itemId: item.id
      },
      'info'
    )
    closePalette()
    if (item.type === 'command') {
      navigateForCommand(item.id)
      return
    }
    if (item.route) {
      void routerRef?.push(item.route)
      return
    }
    const projectId = item.projectId ?? currentProjectId()
    if (item.type === 'merge_request' && projectId && item.mergeRequestIid !== undefined) {
      void routerRef?.push(`/project/${projectId}/merge_requests/${item.mergeRequestIid}`)
      return
    }
    if (projectId) {
      void routerRef?.push(`/project/${projectId}/workspace`)
    } else {
      void routerRef?.push('/dashboard/projects')
    }
  }

  function executeActive(): void {
    const item = items.value[activeIndex.value]
    if (item) executeItem(item)
  }

  function resetCommandPalette(): void {
    isOpen.value = false
    query.value = ''
    scope.value = 'all'
    results.value = []
    loading.value = false
    error.value = null
    activeIndex.value = 0
    if (searchTimer !== null) {
      clearTimeout(searchTimer)
      searchTimer = null
    }
    previousFocus = null
  }

  return {
    isOpen,
    isProjectContext,
    query,
    scope,
    results,
    items,
    loading,
    error,
    activeIndex,
    activeOptionId,
    openPalette,
    closePalette,
    setQuery,
    setScope,
    moveActive,
    executeItem,
    executeActive,
    retrySearch: runSearch,
    resetCommandPalette
  }
}
