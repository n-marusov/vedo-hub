// @hlv:artifact code-frontend implements spec-gui-ow-001
// @ctx: Version context composable — branch/tag/commit ref, read-only snapshot,
// dirty guard, URL/session synchronization, and project-scoped metadata fetch.

import { apiRequest, asRecord, asString } from '@/api/http'
import { type CommitSummary, type RefInfo, listCommits, listRefs } from '@/api/versioning'
import { useDraftState } from '@/composables/useDraftState'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, ref } from 'vue'

export type RefType = 'branch' | 'tag' | 'commit'

export interface VersionContextState {
  ontologyId: string | null
  projectName: string | null
  workingBranch: string | null
  ref: string | null
  refType: RefType
  commit: string | null
}

export interface VersionContextOptions {
  ref?: string | null
  refType?: RefType
}

export type VersionRefChangeHandler = (ref: string | null, refType: RefType) => void

const context = ref<VersionContextState>({
  ontologyId: null,
  projectName: null,
  workingBranch: null,
  ref: null,
  refType: 'branch',
  commit: null
})

const refs = ref<RefInfo[]>([])
const recentCommits = ref<CommitSummary[]>([])
const refsLoading = ref(false)
const refsError = ref<string | null>(null)
const loading = ref(false)
const error = ref<string | null>(null)
let refChangeHandler: VersionRefChangeHandler | null = null

function storageKey(ontologyId: string): string {
  return `vedo-version-ref-${ontologyId}`
}

function readSessionRef(ontologyId: string): string | null {
  try {
    return sessionStorage.getItem(storageKey(ontologyId))
  } catch {
    return null
  }
}

function writeSessionRef(ontologyId: string | null, ref: string | null): void {
  if (!ontologyId) return
  try {
    if (ref) sessionStorage.setItem(storageKey(ontologyId), ref)
    else sessionStorage.removeItem(storageKey(ontologyId))
  } catch {
    // sessionStorage unavailable — URL remains the source of truth
  }
}

function inferRefType(name: string, knownRefs: RefInfo[] = refs.value): RefType {
  const match = knownRefs.find((item) => item.name === name)
  if (match) return match.type
  if (/^[0-9a-f]{7,40}$/i.test(name)) return 'commit'
  return 'branch'
}

export function setVersionRefChangeHandler(handler: VersionRefChangeHandler | null): void {
  refChangeHandler = handler
}

export function useVersionContext() {
  const draftState = useDraftState()

  const projectName = computed(() => context.value.projectName)
  const workingBranch = computed(() => context.value.workingBranch)
  const refName = computed(() => context.value.ref)
  const refType = computed(() => context.value.refType)
  const branch = computed(() => context.value.ref ?? context.value.workingBranch)
  const commit = computed(() => context.value.commit)
  const dirty = computed(() => draftState.hasUnsavedChanges.value)
  const isInitialized = computed(() => context.value.ontologyId !== null)
  const isReadOnly = computed(
    () =>
      context.value.ontologyId !== null &&
      context.value.ref !== null &&
      context.value.workingBranch !== null &&
      context.value.ref !== context.value.workingBranch
  )

  function logTransition(
    action: string,
    fromRef: string | null,
    toRef: string | null,
    level: 'debug' | 'info' | 'warn' | 'error' = 'debug'
  ) {
    logUiEvent(
      'ui.version-context',
      {
        action,
        ontologyId: context.value.ontologyId,
        fromRef,
        toRef,
        readOnly: isReadOnly.value,
        dirty: dirty.value
      },
      level
    )
  }

  function setContext(
    ontologyId: string,
    workingBranchName: string,
    commitSha: string,
    _ref?: string | null
  ) {
    const nextRef = _ref ?? workingBranchName
    context.value = {
      ontologyId,
      projectName: context.value.projectName,
      workingBranch: workingBranchName,
      ref: nextRef,
      refType: inferRefType(nextRef),
      commit: commitSha
    }
  }

  async function loadFromRest(ontologyId: string, options: VersionContextOptions = {}) {
    context.value.ontologyId = ontologyId
    loading.value = true
    error.value = null

    try {
      let data: Record<string, unknown>
      try {
        data = await apiRequest<Record<string, unknown>>(
          'version-context',
          'getMetadata',
          {
            method: 'GET',
            url: `/projects/${encodeURIComponent(ontologyId)}`
          },
          { ontologyId }
        )
      } catch {
        // Legacy ontology-id routes still resolve metadata by ontology id.
        data = await apiRequest<Record<string, unknown>>(
          'version-context',
          'getMetadata',
          {
            method: 'GET',
            url: `/ontologies/${encodeURIComponent(ontologyId)}`
          },
          { ontologyId }
        )
      }
      const unwrapped = asRecord(data)
      const source =
        unwrapped.project && typeof unwrapped.project === 'object'
          ? (unwrapped.project as Record<string, unknown>)
          : unwrapped
      const resolvedId = asString(source.id ?? '', '') || ontologyId
      const nextProjectName = asString(source.name ?? source.project_name ?? '', '')
      const nextWorkingBranch = asString(
        source.branch ?? source.default_branch ?? source.defaultBranch,
        'main'
      )
      const nextCommit = asString(source.commit ?? source.head_commit ?? '')
      const requestedRef = options.ref ?? readSessionRef(resolvedId) ?? nextWorkingBranch
      context.value = {
        ontologyId: resolvedId,
        projectName: nextProjectName || context.value.projectName,
        workingBranch: nextWorkingBranch,
        ref: requestedRef,
        refType: options.refType ?? inferRefType(requestedRef),
        commit: nextCommit
      }
      logTransition('load', null, requestedRef)
      return { loading, error, projectId: resolvedId }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load ontology metadata'
      error.value = message
      context.value.workingBranch = context.value.workingBranch ?? 'main'
      context.value.ref = context.value.ref ?? context.value.workingBranch
      logTransition('load_failed', null, context.value.ref, 'error')
    } finally {
      loading.value = false
    }

    return { loading, error, projectId: ontologyId }
  }

  async function loadRefs(ontologyId: string) {
    refsLoading.value = true
    refsError.value = null
    try {
      const [allRefs, commits] = await Promise.all([
        listRefs(ontologyId),
        listCommits(ontologyId, undefined, 0, 20)
      ])
      refs.value = allRefs
      recentCommits.value = commits.items
      if (context.value.ref) {
        context.value.refType = inferRefType(context.value.ref, allRefs)
      }
    } catch (err: unknown) {
      refsError.value = err instanceof Error ? err.message : 'Failed to load refs'
      logUiEvent(
        'ui.version-context',
        {
          action: 'refs_failed',
          ontologyId,
          error: refsError.value
        },
        'error'
      )
    } finally {
      refsLoading.value = false
    }
    return refs.value
  }

  function selectRef(
    nextRef: string,
    nextRefType?: RefType,
    options: { force?: boolean } = {}
  ): boolean {
    const fromRef = context.value.ref
    if (!context.value.ontologyId) return false
    if (nextRef === fromRef) return true
    if (dirty.value && !options.force) {
      logTransition('dirty_guard', fromRef, nextRef, 'warn')
      return false
    }
    const type = nextRefType ?? inferRefType(nextRef)
    context.value.ref = nextRef
    context.value.refType = type
    writeSessionRef(context.value.ontologyId, nextRef)
    logTransition('select', fromRef, nextRef)
    refChangeHandler?.(nextRef, type)
    return true
  }

  function returnToBranch(options: { force?: boolean } = {}): boolean {
    const target = context.value.workingBranch
    if (!target) return false
    const fromRef = context.value.ref
    const switched = selectRef(target, 'branch', {
      force: options.force ?? true
    })
    if (switched) {
      writeSessionRef(context.value.ontologyId, null)
      logTransition('return_to_branch', fromRef, target)
    }
    return switched
  }

  function markDirty() {
    draftState.setDirty(true)
  }

  function markClean() {
    draftState.setDirty(false)
  }

  function reset() {
    context.value = {
      ontologyId: null,
      projectName: null,
      workingBranch: null,
      ref: null,
      refType: 'branch',
      commit: null
    }
    refs.value = []
    recentCommits.value = []
    loading.value = false
    error.value = null
    refsLoading.value = false
    refsError.value = null
  }

  return {
    branch,
    projectName,
    workingBranch,
    ref: refName,
    refType,
    commit,
    dirty,
    isReadOnly,
    isInitialized,
    loading,
    error,
    refs,
    recentCommits,
    refsLoading,
    refsError,
    setContext,
    loadFromRest,
    loadRefs,
    selectRef,
    returnToBranch,
    markDirty,
    markClean,
    reset
  }
}
