<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism/MergeRequests — section cards with real MR rows and project-scoped navigation -->
<template>
  <div class="merge-requests" role="region" :aria-label="t('merge_requests.title')">
    <MergeRequestCard
      v-for="section in sections"
      :key="section.key"
      :title="section.title"
      :open="section.open"
      :count="section.items.length"
      :empty-text="section.emptyText"
      :merge-requests="section.items"
      @toggle="toggleSection(section.key)"
      @select="selectMergeRequest"
    />
  </div>
</template>

<script setup lang="ts">
import type { MergeRequestInfo } from '@/api/merge-requests'
import { useI18n } from '@/composables/useI18n'
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'
import MergeRequestCard from './MergeRequestCard.vue'

const props = withDefaults(
  defineProps<{
    mergeRequests: MergeRequestInfo[]
    projectId?: string
  }>(),
  { projectId: '' }
)

const { t } = useI18n()
const router = useRouter()

function normalizedState(mr: MergeRequestInfo): string {
  return (mr.state ?? mr.status ?? 'opened').toLowerCase()
}

const openItems = computed(() =>
  props.mergeRequests.filter((mr) => ['open', 'opened', 'active'].includes(normalizedState(mr)))
)
const mergedItems = computed(() =>
  props.mergeRequests.filter((mr) => normalizedState(mr) === 'merged')
)
const closedItems = computed(() =>
  props.mergeRequests.filter((mr) => normalizedState(mr) === 'closed')
)

type SectionKey = 'open' | 'merged' | 'closed'
const openState = reactive<Record<SectionKey, boolean>>({
  open: true,
  merged: true,
  closed: true
})

const sections = computed(() => [
  {
    key: 'open' as const,
    title: t('merge_requests.section_open'),
    open: openState.open,
    items: openItems.value,
    emptyText: t('merge_requests.empty')
  },
  {
    key: 'merged' as const,
    title: t('merge_requests.section_merged'),
    open: openState.merged,
    items: mergedItems.value,
    emptyText: t('merge_requests.empty')
  },
  {
    key: 'closed' as const,
    title: t('merge_requests.section_closed'),
    open: openState.closed,
    items: closedItems.value,
    emptyText: t('merge_requests.empty')
  }
])

function toggleSection(key: SectionKey): void {
  openState[key] = !openState[key]
}

function selectMergeRequest(mr: MergeRequestInfo): void {
  const pid = props.projectId || mr.projectId || 'default'
  void router.push({
    name: 'merge-request-detail',
    params: { id: pid, iid: mr.iid }
  })
}
</script>

<style scoped>
.merge-requests {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--spacing-2);
}
</style>
