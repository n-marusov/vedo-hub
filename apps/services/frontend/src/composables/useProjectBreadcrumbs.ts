// @ctx: Builds project-aware breadcrumbs from the user's actual entry path.
// Group entry: Workspace › Groups › Group › Project.
// Projects entry (default): Workspace › Projects › Project.

import type { BreadcrumbItem } from '@/components/ui-kit/Breadcrumbs.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { getProjectOrigin } from '@/composables/useProjectOrigin'
import { type MaybeRefOrGetter, computed, toValue } from 'vue'

export interface ProjectBreadcrumbOptions {
  label?: MaybeRefOrGetter<string>
  projectTo?: MaybeRefOrGetter<string>
}

export function useProjectBreadcrumbs(
  projectIdSource: MaybeRefOrGetter<string>,
  options: ProjectBreadcrumbOptions = {}
) {
  const { t } = useI18n()
  const projectId = computed(() => String(toValue(projectIdSource) ?? '').trim())
  const context = options.label === undefined ? useProjectContext(projectId) : null
  const projectLabel = computed(() => {
    if (options.label !== undefined) return String(toValue(options.label) || '')
    return context?.label.value ?? ''
  })
  const projectTo = computed(() => {
    if (options.projectTo !== undefined) return String(toValue(options.projectTo))
    return projectId.value ? `/project/${projectId.value}/overview` : '/dashboard/projects'
  })

  const projectBreadcrumbs = computed<BreadcrumbItem[]>(() => {
    const items: BreadcrumbItem[] = [{ label: t('nav.workspace'), to: '/dashboard/home' }]
    if (!projectId.value) {
      items.push({ label: t('nav.projects'), to: '/dashboard/projects' })
      return items
    }

    const origin = getProjectOrigin(projectId.value)
    if (origin?.type === 'group') {
      items.push({ label: t('nav.groups'), to: '/dashboard/groups' })
      items.push({
        label: origin.groupName,
        to: `/dashboard/groups/${origin.groupId}`
      })
    } else {
      items.push({ label: t('nav.projects'), to: '/dashboard/projects' })
    }
    items.push({ label: projectLabel.value || projectId.value, to: projectTo.value })
    return items
  })

  return {
    projectId,
    projectLabel,
    projectTo,
    projectBreadcrumbs
  }
}
