// @ctx: Shared project context resolver — caches project metadata by id and exposes a display label
import { getProject } from '@/api/org'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { type MaybeRefOrGetter, computed, ref, toValue, watch } from 'vue'

interface ProjectContextCacheEntry {
  name: string | null
  loaded: boolean
}

const cache = new Map<string, ProjectContextCacheEntry>()

export function clearProjectContextCache(): void {
  cache.clear()
}

export function useProjectContext(projectIdSource: MaybeRefOrGetter<string>) {
  const { t } = useI18n()
  const projectId = computed(() => String(toValue(projectIdSource) ?? '').trim())
  const projectName = ref<string | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  let requestSeq = 0

  async function load(id: string): Promise<void> {
    if (!id) {
      projectName.value = null
      loading.value = false
      error.value = null
      return
    }
    const cached = cache.get(id)
    if (cached?.loaded) {
      projectName.value = cached.name
      loading.value = false
      error.value = null
      return
    }
    loading.value = true
    error.value = null
    const seq = ++requestSeq
    logUiEvent('project.context.load', { projectId: id }, 'debug')
    try {
      const project = await getProject(id)
      const resolvedName = project?.name || null
      cache.set(id, { name: resolvedName, loaded: true })
      if (seq === requestSeq) {
        projectName.value = resolvedName
      }
    } catch (e: unknown) {
      logUiEvent(
        'project.context.load',
        {
          action: 'failed',
          projectId: id,
          errorCode: e instanceof Error ? e.name : 'unknown'
        },
        'warn'
      )
      if (seq === requestSeq) {
        error.value = e instanceof Error ? e.message : String(e)
      }
    } finally {
      if (seq === requestSeq) {
        loading.value = false
      }
    }
  }

  watch(
    projectId,
    (id) => {
      void load(id)
    },
    { immediate: true }
  )

  const label = computed(() => {
    if (projectName.value) return projectName.value
    if (loading.value) return t('common.loading')
    return projectId.value
  })

  return {
    projectId,
    projectName,
    label,
    loading,
    error,
    reload: () => load(projectId.value)
  }
}
