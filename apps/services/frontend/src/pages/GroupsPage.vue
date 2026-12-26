<template>
  <PageShell class="groups-page" :aria-label="t('groups.page_label')">
    <PageHeader
      :icon="Layers"
      class="gp-top"
      :title="t('groups.title')"
      :hint="t('groups.page_hint')"
      :breadcrumbs="[
        { label: t('groups.breadcrumb_workspace'), to: '/dashboard/home' },
        { label: t('groups.breadcrumb_groups') }
      ]"
    >
      <template #actions>
        <PrimaryButton class="gp-new-btn" @click="router.push('/dashboard/groups/new')">
          <Plus :size="14" aria-hidden="true" />{{ t('groups.new_group') }}
        </PrimaryButton>
      </template>
    </PageHeader>

    <section class="gp-toolbar">
      <SearchInput
        v-model="searchQuery"
        class="gp-search-wrap"
        :placeholder="t('groups.search_placeholder')"
        :label="t('groups.search_placeholder')"
        clearable
        :clear-label="t('common.clear')"
      />
      <div class="gp-sort-wrap">
        <button
          class="gp-sort-btn"
          type="button"
          :aria-label="t('groups.sort_by_name')"
          :aria-pressed="sortDir === 'DESC'"
          @click="toggleSortDir"
        >
          <span class="gp-sort-label">{{ t('groups.sort_name') }}</span>
          <span class="gp-sort-label">
            {{ sortDir === 'ASC' ? t('groups.sort_ascending') : t('groups.sort_descending') }}
          </span>
          <ChevronDown
            :size="12"
            :class="['gp-sort-chevron', { 'gp-sort-chevron--asc': sortDir === 'ASC' }]"
            aria-hidden="true"
          />
        </button>
      </div>
    </section>

    <!-- Loading state -->
    <div
      v-if="loading"
      class="gp-list"
      role="status"
      aria-busy="true"
      data-testid="groups-loading"
    >
      <span class="sr-only">{{ t('common.loading') }}</span>
      <div v-for="n in 3" :key="n" class="gp-row gp-skeleton-row">
        <div class="gp-row-body">
          <Skeleton :lines="1" :height="14" :width="50" />
        </div>
      </div>
    </div>

    <!-- Error state -->
    <div v-else-if="error" class="gp-error page-state-card" data-testid="groups-error-state">
      <ErrorState
        :title="t('groups.load_error')"
        :message="error"
        :retry-label="t('groups.retry')"
        retry-testid="groups-retry"
        @retry="fetchGroups"
      />
    </div>

    <!-- Empty state -->
    <div v-else-if="groupRows.length === 0" class="gp-empty page-state-card" data-testid="groups-empty-state">
      <EmptyState
        :title="t('groups.no_groups')"
        :description="t('groups.empty_hint')"
      >
        <template #actions>
          <PrimaryButton data-testid="groups-empty-create" @click="router.push('/dashboard/groups/new')">
            <Plus :size="14" aria-hidden="true" />{{ t('groups.new_group') }}
          </PrimaryButton>
        </template>
      </EmptyState>
    </div>

    <!-- Data state -->
    <section v-else class="gp-list">
      <div v-for="(row, i) in groupRows" :key="row.id || row.name + i" :class="['gp-row', { 'group-child-row': row.isChild } ]">
        <div class="gp-row-body">
          <div class="gp-row-body-top">
            <div class="gp-row-indent" :style="{ width: row.indent + 'px' }"></div>
            <button
              v-if="row.type === 'group' && row.subgroups"
              class="gp-row-chevron-btn"
              type="button"
              :aria-expanded="row.expanded"
              :aria-label="row.expanded ? t('groups.collapse_group') : t('groups.expand_group')"
              @click="toggleExpand(row.slug)"
            >
              <component :is="row.chevronIcon" :size="12" class="gp-row-chevron" aria-hidden="true" />
            </button>
            <FolderTree v-if="row.type === 'group'" :size="20" class="gp-row-folder-icon" aria-hidden="true" />
            <Folder v-else :size="20" class="gp-row-folder-icon" aria-hidden="true" />
            <span class="gp-row-logo" aria-hidden="true">{{ row.logoLetter }}</span>
            <RouterLink
              v-if="row.type === 'group'"
              :to="`/dashboard/groups/${row.id}`"
              :class="['gp-row-name', 'gp-row-name-link', { 'gp-row-name-active': row.active }]"
              data-testid="page-groups-row-link"
            >
              {{ row.name }}
            </RouterLink>
            <span v-else :class="['gp-row-name', { 'gp-row-name-active': row.active, 'gp-row-name--project': row.type === 'project' }]">{{ row.name }}</span>
            <Globe v-if="row.visibility === 'public'" :size="12" class="gp-row-vis-icon" />
            <Lock v-if="row.visibility === 'private'" :size="12" class="gp-row-vis-icon" />
          </div>
          <span
            class="gp-row-desc"
            :style="{ paddingLeft: (row.indent + (row.type === 'group' ? 86 : 68)) + 'px' }"
          >{{ row.description }}</span>
        </div>
        <div class="gp-row-actions">
          <div class="gp-row-counters">
            <div v-if="row.type === 'group'" class="gp-counter">
              <FolderTree :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.subgroups }}</span>
              <span class="sr-only">{{ t('groups.counter_subgroups', { count: String(row.subgroups ?? 0) }) }}</span>
            </div>
            <div v-if="row.type === 'group'" class="gp-counter">
              <Folder :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.projects }}</span>
              <span class="sr-only">{{ t('groups.counter_projects', { count: String(row.projects ?? 0) }) }}</span>
            </div>
            <div v-if="row.type === 'group'" class="gp-counter">
              <Users :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.members }}</span>
              <span class="sr-only">{{ t('groups.counter_members', { count: String(row.members ?? 0) }) }}</span>
            </div>
            <div v-if="row.type === 'project'" class="gp-counter">
              <Star :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.stars }}</span>
              <span class="sr-only">{{ t('groups.counter_stars', { count: String(row.stars ?? 0) }) }}</span>
            </div>
          </div>
          <span class="gp-row-created">{{ row.created }}</span>
        </div>
      </div>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import { type GroupInfo, listGroups } from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import SearchInput from '@/components/ui-kit/SearchInput.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderTree,
  Globe,
  Layers,
  Lock,
  Plus,
  Star,
  Users
} from '@lucide/vue'
import type { Component } from 'vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()
const searchQuery = ref('')
const sortDir = ref<'ASC' | 'DESC'>('ASC')

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'ASC' ? 'DESC' : 'ASC'
}

// @m4 Reactive expand/collapse map — keyed by group name
type ExpandedMap = Record<string, boolean>
const expanded = reactive<ExpandedMap>({})

function toggleExpand(name: string): void {
  expanded[name] = !expanded[name]
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'Groups.expand',
      group: name,
      expanded: expanded[name],
      ts: new Date().toISOString()
    })
  )
}

type RowType = 'group' | 'project'

interface GroupRow {
  id: string
  name: string
  slug: string
  indent: number
  chevronIcon: Component
  expanded: boolean
  logoLetter: string
  visibility: 'public' | 'private'
  description: string
  type: RowType
  subgroups?: number
  projects?: number
  members?: number
  stars?: number
  created: string
  active: boolean
  isChild: boolean
}

const loading = ref(false)
const error = ref<string | null>(null)
const groupsData = ref<GroupInfo[]>([])

async function fetchGroups() {
  loading.value = true
  error.value = null
  try {
    groupsData.value = await listGroups(searchQuery.value || undefined)
  } catch (e: unknown) {
    error.value = describeApiError(e, t, 'groups')
    logUiEvent('groups.load.failed', { errorCode: errorCodeOf(e) }, 'debug')
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  fetchGroups()
})

const groupRows = computed<GroupRow[]>(() => {
  const items = groupsData.value
  if (!items || items.length === 0) {
    return []
  }
  const query = searchQuery.value.trim().toLowerCase()
  const matches = (group: GroupInfo): boolean =>
    !query ||
    String(group.name || '')
      .toLowerCase()
      .includes(query) ||
    String(group.description || '')
      .toLowerCase()
      .includes(query)
  const direction = sortDir.value === 'ASC' ? 1 : -1
  const sortGroups = (list: GroupInfo[]): GroupInfo[] =>
    [...list].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')) * direction)
  // Build a hierarchy from the flat API response. The REST groups endpoint
  // returns groups with parentGroupId; children are looked up by parent id.
  const childrenByParent = new Map<string | null, GroupInfo[]>()
  for (const g of items) {
    const key = g.parentGroupId || null
    const list = childrenByParent.get(key) ?? []
    list.push(g)
    childrenByParent.set(key, list)
  }
  for (const [key, list] of childrenByParent) {
    childrenByParent.set(key, sortGroups(list))
  }
  const rows: GroupRow[] = []
  function walk(group: GroupInfo, indent: number, isChild: boolean): void {
    const groupName = String(group.name || '')
    const children = childrenByParent.get(group.id) ?? []
    const slugKey = group.slug || deriveSlug(groupName)
    const isExpanded = Boolean(expanded[slugKey])
    if (!matches(group) && !children.some(matches)) return
    rows.push({
      id: group.id,
      name: groupName,
      slug: slugKey,
      indent,
      chevronIcon: isExpanded ? ChevronDown : ChevronRight,
      expanded: isExpanded,
      logoLetter: String(group.name ? group.name[0] : '?').toUpperCase(),
      visibility: (group.visibility as 'public' | 'private') || 'public',
      description: String(group.description || ''),
      type: 'group',
      subgroups: children.length || Number(group.childCount || 0),
      projects: Number(group.projectCount || 0),
      members: Number(group.memberCount || 0),
      created: '',
      active: false,
      isChild
    })
    // Only walk children if this group is expanded (keyed by slug)
    if (children.length && isExpanded) {
      for (const child of children) {
        walk(child, indent + 18, true)
      }
    }
  }
  // Top-level groups are those without a parent
  for (const g of childrenByParent.get(null) ?? []) {
    walk(g, 0, false)
  }
  return rows
})

// ── Logging ─────────────────────────────────────────────────────────────────

watch(groupRows, (val) => {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'groups.list.loaded',
      count: val.length,
      ts: new Date().toISOString()
    })
  )
})

watch(error, (err) => {
  if (err) {
    logUiEvent('groups.query.error', { page: 'groups' }, 'debug')
  }
})

// GitLab-style slug derivation for expand keys when the API omits slug.
function deriveSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
</script>

<style scoped>
.gp-new-btn {
  flex-shrink: 0;
}

.gp-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.gp-search-wrap {
  flex: 1;
  min-width: 220px;
}

.gp-sort-wrap {
  display: flex;
  align-items: center;
}

.gp-sort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.gp-sort-btn:hover {
  border-color: var(--primary-border);
  background: var(--surface-hover);
}

.gp-sort-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-sort-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
  white-space: nowrap;
}

.gp-sort-chevron {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gp-sort-chevron--asc {
  transform: rotate(180deg);
}

.gp-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.gp-row {
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-3);
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.gp-row:hover {
  border-color: var(--primary-border);
  background: var(--surface-hover);
}

.gp-row-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  justify-content: center;
}

.gp-row-body-top {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.gp-row-indent {
  flex-shrink: 0;
}

.gp-row-chevron-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  border-radius: var(--radius-sm);
  flex-shrink: 0;
  transition: background-color var(--transition-fast);
}

.gp-row-chevron-btn:hover {
  background: var(--surface-hover);
}

.gp-row-chevron-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-row-chevron,
.gp-row-folder-icon,
.gp-row-vis-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gp-row-logo {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--primary-text);
  background: var(--primary-muted);
  flex-shrink: 0;
}

.gp-row-name {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.gp-row-name-link {
  text-decoration: none;
}

.gp-row-name-link:hover {
  color: var(--primary-text);
  text-decoration: underline;
}

.gp-row-name-link:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-row-name--project {
  font-weight: var(--font-weight-medium);
}

.gp-row-name-active {
  color: var(--primary-text);
}

.gp-row-desc {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.gp-row-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--space-1);
  justify-content: center;
  flex-shrink: 0;
}

.gp-row-counters {
  display: flex;
  flex-direction: row;
  gap: var(--space-2);
}

.gp-row-created {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  text-align: right;
}

.gp-counter {
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-1);
  min-width: 44px;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
}

.gp-counter svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--text-muted);
}

.gp-skeleton-row {
  opacity: 0.65;
}

@media (max-width: 768px) {
  .gp-row {
    align-items: flex-start;
    flex-direction: column;
  }

  .gp-row-actions {
    align-items: flex-start;
    width: 100%;
  }

  .gp-row-created {
    text-align: left;
  }
}
</style>
