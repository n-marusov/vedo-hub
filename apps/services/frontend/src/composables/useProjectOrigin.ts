// @ctx: Remembers the user's actual entry path into a project so project
// breadcrumbs can show either Workspace › Groups › Group › Project or
// Workspace › Projects › Project.

import { ref } from 'vue'

export type ProjectOrigin =
  | { type: 'group'; groupId: string; groupName: string }
  | { type: 'projects' }

const STORAGE_KEY = 'vedo-project-origins'

function loadOrigins(): Record<string, ProjectOrigin> {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as unknown
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const result: Record<string, ProjectOrigin> = {}
    for (const [projectId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value && typeof value === 'object') {
        const candidate = value as Record<string, unknown>
        if (candidate.type === 'projects') {
          result[projectId] = { type: 'projects' }
        } else if (
          candidate.type === 'group' &&
          typeof candidate.groupId === 'string' &&
          typeof candidate.groupName === 'string'
        ) {
          result[projectId] = {
            type: 'group',
            groupId: candidate.groupId,
            groupName: candidate.groupName
          }
        }
      }
    }
    return result
  } catch {
    return {}
  }
}

const origins = ref<Record<string, ProjectOrigin>>(loadOrigins())

function persistOrigins(): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(origins.value))
  } catch {
    // Session storage may be unavailable (SSR, privacy mode).
  }
}

export function rememberProjectOrigin(projectId: string, origin: ProjectOrigin): void {
  if (!projectId) return
  origins.value = { ...origins.value, [projectId]: origin }
  persistOrigins()
}

export function getProjectOrigin(projectId: string): ProjectOrigin | null {
  return origins.value[projectId] ?? null
}

export function clearProjectOrigins(): void {
  origins.value = {}
  try {
    sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // ignore storage errors
  }
}
