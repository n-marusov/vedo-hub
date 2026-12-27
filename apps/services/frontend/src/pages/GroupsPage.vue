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

    <section class="gp-panel" data-testid="groups-panel">
      <div class="gp-tabs" role="tablist" :aria-label="t('groups.tabs_label')">
        <button
          id="gp-tab-member"
          class="gp-tab"
          :class="{ 'gp-tab--active': activeTab === 'member' }"
          type="button"
          role="tab"
          :aria-selected="activeTab === 'member'"
          aria-controls="gp-groups-list"
          data-testid="groups-tab-member"
          @click="activeTab = 'member'"
        >
          {{ t('groups.tab_member') }}
          <span class="gp-tab-count">{{ groupsData.length }}</span>
        </button>
        <button
          id="gp-tab-inactive"
          class="gp-tab"
          :class="{ 'gp-tab--active': activeTab === 'inactive' }"
          type="button"
          role="tab"
          :aria-selected="activeTab === 'inactive'"
          aria-controls="gp-groups-list"
          data-testid="groups-tab-inactive"
          @click="activeTab = 'inactive'"
        >
          {{ t('groups.tab_inactive') }}
          <span class="gp-tab-count">0</span>
        </button>
      </div>

      <div class="gp-toolbar">
        <SearchInput
          v-model="searchQuery"
          class="gp-search-wrap"
          :placeholder="t('groups.search_placeholder')"
          :label="t('groups.search_placeholder')"
          clearable
          :clear-label="t('common.clear')"
        />
        <button
          class="gp-sort-btn"
          type="button"
          :aria-label="t('groups.sort_by_name')"
          data-testid="groups-sort-field"
          @click="toggleSortField"
        >
          <span class="gp-sort-label">{{ sortFieldLabel }}</span>
          <ChevronDown :size="14" class="gp-sort-chevron" aria-hidden="true" />
        </button>
        <IconButton
          class="gp-sort-dir"
          :label="sortDir === 'ASC' ? t('groups.sort_ascending') : t('groups.sort_descending')"
          size="md"
          data-testid="groups-sort-dir"
          @click="toggleSortDir"
        >
          <component :is="sortDir === 'ASC' ? ArrowUp : ArrowDown" :size="16" aria-hidden="true" />
        </IconButton>
      </div>

      <div id="gp-groups-list" role="tabpanel" :aria-labelledby="`gp-tab-${activeTab}`">
        <div
          v-if="loading"
          class="gp-list"
          role="status"
          aria-busy="true"
          data-testid="groups-loading"
        >
          <span class="sr-only">{{ t('common.loading') }}</span>
          <div v-for="n in 3" :key="n" class="gp-skeleton-row">
            <Skeleton :lines="1" :height="14" :width="50" />
          </div>
        </div>

        <div v-else-if="error" class="gp-error" data-testid="groups-error-state">
          <ErrorState
            :title="t('groups.load_error')"
            :message="error"
            :retry-label="t('groups.retry')"
            retry-testid="groups-retry"
            @retry="fetchGroups"
          />
        </div>

        <div
          v-else-if="activeTab === 'inactive'"
          class="gp-empty"
          data-testid="groups-inactive-empty-state"
        >
          <EmptyState
            :title="t('groups.no_inactive')"
            :description="t('groups.no_inactive_hint')"
          />
        </div>

        <div v-else-if="groupRows.length === 0" class="gp-empty" data-testid="groups-empty-state">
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

        <div v-else class="gp-list">
          <GroupRow
            v-for="row in groupRows"
            :key="`group-${row.id || row.name}`"
            :row="row"
            @toggle="toggleExpand"
            @action="onRowAction(row, $event)"
          />
        </div>
      </div>
    </section>
  </PageShell>
</template>

<script setup lang="ts">
import { type GroupInfo, listGroups } from '@/api/org'
import GroupRow, { type GroupRowModel } from '@/components/groups/GroupRow.vue'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import SearchInput from '@/components/ui-kit/SearchInput.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Layers, Plus } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

const { t, tp } = useI18n()
const { showToast } = useToast()
const router = useRouter()
const searchQuery = ref('')
const activeTab = ref<'member' | 'inactive'>('member')
const sortField = ref<'name' | 'created'>('name')
const sortDir = ref<'ASC' | 'DESC'>('ASC')

const sortFieldLabel = computed(() =>
  sortField.value === 'name' ? t('groups.sort_name') : t('groups.sort_created')
)

function toggleSortField(): void {
  sortField.value = sortField.value === 'name' ? 'created' : 'name'
  logUiEvent('groups.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

function toggleSortDir(): void {
  sortDir.value = sortDir.value === 'ASC' ? 'DESC' : 'ASC'
  logUiEvent('groups.sort.change', { field: sortField.value, direction: sortDir.value }, 'debug')
}

// @m4 Reactive expand/collapse map — keyed by group slug
type ExpandedMap = Record<string, boolean>
const expanded = reactive<ExpandedMap>({})

function toggleExpand(slug: string): void {
  expanded[slug] = !expanded[slug]
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'Groups.expand',
      group: slug,
      expanded: expanded[slug],
      ts: new Date().toISOString()
    })
  )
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

const groupRows = computed<GroupRowModel[]>(() => {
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
    [...list].sort((a, b) => {
      if (sortField.value === 'created') {
        const aTime = Date.parse(String(a.createdAt || '')) || 0
        const bTime = Date.parse(String(b.createdAt || '')) || 0
        return (aTime - bTime) * direction
      }
      return String(a.name || '').localeCompare(String(b.name || '')) * direction
    })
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
  const rows: GroupRowModel[] = []
  function walk(group: GroupInfo, indent: number, isChild: boolean): void {
    const groupName = String(group.name || '')
    const children = childrenByParent.get(group.id) ?? []
    const slugKey = group.slug || deriveSlug(groupName)
    const isExpanded = Boolean(expanded[slugKey])
    if (!matches(group) && !children.some(matches)) return
    const chevronIcon: Component = isExpanded ? ChevronDown : ChevronRight
    rows.push({
      id: group.id,
      name: groupName,
      slug: slugKey,
      indent,
      chevronIcon,
      expanded: isExpanded,
      logoLetter: String(group.name ? group.name[0] : '?').toUpperCase(),
      visibility: (group.visibility as 'public' | 'private') || 'public',
      description: String(group.description || ''),
      subgroups: children.length || Number(group.childCount || 0),
      projects: Number(group.projectCount || 0),
      members: Number(group.memberCount || 0),
      role: group.role || null,
      created: formatCreated(group.createdAt),
      active: false,
      isChild
    })
    // Only walk children if this group is expanded (keyed by slug).
    // Each nesting level adds one indent step.
    if (children.length && isExpanded) {
      for (const child of children) {
        walk(child, indent + 24, true)
      }
    }
  }
  // Top-level groups are those without a parent
  for (const g of childrenByParent.get(null) ?? []) {
    walk(g, 0, false)
  }
  return rows
})

async function onRowAction(row: GroupRowModel, actionId: string): Promise<void> {
  if (actionId === 'open') {
    router.push(`/dashboard/groups/${row.id}`)
    return
  }
  if (actionId === 'copy-link') {
    const url = `${window.location.origin}/dashboard/groups/${row.id}`
    try {
      await navigator.clipboard.writeText(url)
      showToast(t('groups.copy_link_success'), 'success')
    } catch {
      showToast(t('groups.copy_link_failed'), 'error')
    }
    logUiEvent('groups.row_menu.action', { groupId: row.id, action: actionId }, 'debug')
  }
}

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

// GitLab-style "Created N months ago" label, localized via groups.created_* keys.
function formatCreated(createdAt: string | null | undefined): string {
  if (!createdAt) return ''
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) return ''
  const diffDays = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86_400_000))
  if (diffDays === 0) return t('groups.created_today')
  if (diffDays === 1) return t('groups.created_yesterday')
  if (diffDays < 30) return tp('groups.created_days_ago', diffDays)
  if (diffDays < 365) return tp('groups.created_months_ago', Math.floor(diffDays / 30))
  return tp('groups.created_years_ago', Math.floor(diffDays / 365))
}
</script>

<style scoped>
.gp-new-btn {
  flex-shrink: 0;
}

.gp-panel {
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-sm);
  overflow: visible;
}

.gp-tabs {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: 0 var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
}

.gp-tab {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) 0;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition:
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.gp-tab:hover {
  color: var(--text-primary);
}

.gp-tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-tab--active {
  color: var(--text-primary);
  border-bottom-color: var(--primary);
}

.gp-tab-count {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  padding: 1px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
  font-variant-numeric: tabular-nums;
}

.gp-tab--active .gp-tab-count {
  background: var(--primary-muted);
  color: var(--primary-text);
}

.gp-toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  flex-wrap: wrap;
}

.gp-search-wrap {
  flex: 1;
  min-width: 220px;
}

.gp-sort-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.gp-sort-btn:hover {
  border-color: var(--border-strong);
  background: var(--surface-hover);
}

.gp-sort-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-sort-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  white-space: nowrap;
}

.gp-sort-chevron {
  color: var(--text-muted);
  flex-shrink: 0;
}

.gp-sort-dir {
  flex-shrink: 0;
  border: 1px solid var(--border-subtle);
  background: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
}

.gp-list {
  display: flex;
  flex-direction: column;
}

.gp-skeleton-row {
  padding: var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  opacity: 0.65;
}

.gp-skeleton-row:last-child {
  border-bottom: none;
}

.gp-error,
.gp-empty {
  padding: var(--space-6) var(--space-4);
}

@media (max-width: 768px) {
  .gp-toolbar {
    align-items: stretch;
  }

  .gp-search-wrap {
    flex-basis: 100%;
  }

  .gp-sort-btn {
    flex: 1;
  }
}
</style>
