// @ctx: Shared UI permission helper — derives viewer/read-only state from the session role
import { getSession } from '@/auth/session'
import { computed } from 'vue'

const READ_ONLY_ROLES = ['viewer', 'guest', 'reporter', 'readonly', 'read-only']

export function normalizeRole(role: string | null | undefined): string {
  return (role ?? '').trim().toLowerCase()
}

export function isReadOnlyRole(role: string | null | undefined): boolean {
  return READ_ONLY_ROLES.includes(normalizeRole(role))
}

export function usePermissions() {
  const session = getSession()
  const role = computed(() => normalizeRole(session?.roles?.[0] ?? null))
  const isViewer = computed(() => READ_ONLY_ROLES.includes(role.value))
  const canCreateProjects = computed(() => !isViewer.value)
  const canCreateGroups = computed(() => !isViewer.value)
  const canForkProjects = computed(() => !isViewer.value)
  return {
    role,
    isViewer,
    canCreateProjects,
    canCreateGroups,
    canForkProjects
  }
}
