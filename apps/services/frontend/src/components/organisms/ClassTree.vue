<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism ClassTree component — classic recursive TreeView with favorites, flat list mode and drag-and-drop -->
<template>
  <div class="class-tree">
    <div class="class-tree__header">
      <h3 class="class-tree__title">{{ t('class_tree.title') }}</h3>
      <div
        class="class-tree__toolbar"
        role="toolbar"
        :aria-label="t('class_tree.toolbar_label')"
      >
        <IconButton
          size="sm"
          :label="t('class_tree.create')"
          data-testid="workspace-create-class"
          :disabled="readonly"
          :title="t('class_tree.create')"
          :data-tooltip="readonly ? t('editor_tooltips.readonly_action') : t('editor_tooltips.class_create')"
          @click="onCreateClass"
        >
          <Plus :size="16" aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          :label="t('class_tree.favorites')"
          data-testid="class-tree-favorites"
          :pressed="favoritesOnly"
          :title="t('class_tree.favorites')"
          :data-tooltip="t('editor_tooltips.class_favorites')"
          @click="toggleFavoritesOnly"
        >
          <Star :size="16" aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          :label="viewMode === 'tree' ? t('class_tree.view_list') : t('class_tree.view_tree')"
          data-testid="class-tree-view-toggle"
          :title="viewMode === 'tree' ? t('class_tree.view_list') : t('class_tree.view_tree')"
          :data-tooltip="t('editor_tooltips.class_view_toggle')"
          @click="toggleViewMode"
        >
          <List v-if="viewMode === 'tree'" :size="16" aria-hidden="true" />
          <ListTree v-else :size="16" aria-hidden="true" />
        </IconButton>
        <IconButton
          size="sm"
          :label="isAllExpanded ? t('class_tree.collapse_all') : t('class_tree.expand_all')"
          data-testid="class-tree-expand-toggle"
          :title="isAllExpanded ? t('class_tree.collapse_all') : t('class_tree.expand_all')"
          :data-tooltip="t('editor_tooltips.class_expand_toggle')"
          @click="toggleExpandAll"
        >
          <ChevronsDownUp v-if="isAllExpanded" :size="16" aria-hidden="true" />
          <ChevronsUpDown v-else :size="16" aria-hidden="true" />
        </IconButton>
      </div>
      <SearchInput
        :model-value="filter"
        :placeholder="t('class_tree.filter_placeholder')"
        :label="t('class_tree.filter_label')"
        clearable
        :tooltip="t('editor_tooltips.class_filter')"
        :clear-tooltip="t('editor_tooltips.class_filter_clear')"
        :clear-label="t('common.clear')"
        @update:model-value="filter = $event"
      />
      <div v-if="lastUndo" class="class-tree__undo">
        <GhostButton
          size="sm"
          class="class-tree__undo-btn"
          :disabled="moveStatus?.state === 'pending'"
          :title="t('class_tree.undo_title')"
          :data-tooltip="t('editor_tooltips.class_undo')"
          @click="undoDrop"
        >
          {{ t('class_tree.undo') }}
        </GhostButton>
      </div>
    </div>

    <div
      v-if="moveStatus"
      data-testid="organism-class-tree-move-status"
      :data-state="moveStatus.state"
      :role="moveStatus.state === 'error' ? 'alert' : 'status'"
      aria-live="polite"
      :class="['class-tree__move-status', `class-tree__move-status--${moveStatus.state}`]"
    >
      {{ moveStatus.message }}
    </div>

    <p
      v-if="favoritesOnly && favoriteIds.size === 0"
      class="class-tree__empty"
      role="status"
      data-testid="class-tree-no-favorites"
    >
      {{ t('class_tree.no_favorites') }}
    </p>

    <ul
      v-else-if="viewMode === 'tree'"
      ref="treeRef"
      class="class-tree__list"
      role="tree"
      :aria-label="t('class_tree.hierarchy')"
      @keydown="onTreeKeydown"
    >
      <ClassTreeItem
        v-for="node in filteredNodes"
        :key="node.id"
        :node="node"
        :level="1"
        :selected-id="selectedId"
        :focused-id="focusedId"
        :first-visible-id="firstVisibleId"
        :expanded-ids="expandedIds"
        :force-expanded="searchActive"
        :readonly="readonly"
        :dragging-id="draggingId"
        :drop-target-id="dropTargetId"
        :favorite-ids="favoriteIds"
        @select="selectNode"
        @toggle="toggleNode"
        @focus="onNodeFocus"
        @dragstart="onDragStart"
        @dragover="onDragOver"
        @dragleave="onDragLeave"
        @drop="onDrop"
        @toggle-favorite="toggleFavorite"
      />
    </ul>

    <ul
      v-else
      ref="flatRef"
      class="class-tree__flat"
      role="listbox"
      :aria-label="t('class_tree.hierarchy')"
      @keydown="onFlatKeydown"
    >
      <li
        v-for="(node, index) in flatVisibleNodes"
        :key="node.id"
        role="option"
        :aria-selected="node.id === selectedId"
        :tabindex="flatTabindex(node, index)"
        :data-tooltip="t('editor_tooltips.class_node', { label: node.label })"
        :class="[
          'class-tree__flat-item',
          {
            'class-tree__flat-item--selected': node.id === selectedId,
            'class-tree__favorite--active': favoriteIds.has(node.id)
          }
        ]"
        @click="selectNode(node)"
        @focus="focusedId = node.id"
      >
        <span class="class-tree__flat-label">{{ node.label }}</span>
        <IconButton
          size="sm"
          :label="t('class_tree.favorites')"
          :pressed="favoriteIds.has(node.id)"
          :data-testid="`class-tree-favorite-${node.id}`"
          :data-tooltip="t('editor_tooltips.class_favorite_item')"
          @click.stop="toggleFavorite(node.id)"
        >
          <Star :size="14" aria-hidden="true" />
        </IconButton>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import SearchInput from '@/components/ui-kit/SearchInput.vue'
import { useI18n } from '@/composables/useI18n'
import type { ClassTreeNode as TreeNode } from '@/types/classTree'
import { logUiEvent } from '@/utils/structured-logger'
import { ChevronsDownUp, ChevronsUpDown, List, ListTree, Plus, Star } from '@lucide/vue'
import { computed, onMounted, ref, watch } from 'vue'
import ClassTreeItem from './ClassTreeItem.vue'

interface UndoState {
  sourceId: string
  targetParentId: string | null
  oldParentIds: string[]
  sourceNode: TreeNode
}

interface MoveStatus {
  state: 'pending' | 'success' | 'error'
  message: string
}

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    nodes: TreeNode[]
    selectedId?: string
    readonly?: boolean
    moveStatus?: MoveStatus | null
    ontologyId?: string
  }>(),
  { ontologyId: 'default' }
)

const emit = defineEmits<{
  select: [node: TreeNode]
  'move-class': [sourceId: string, newParentId: string | null, parentIds?: string[]]
  'create-class': []
}>()

const filter = ref('')
const expandedIds = ref<Set<string>>(new Set())
const draggingId = ref<string | null>(null)
const dropTargetId = ref<string | null>(null)
const lastUndo = ref<UndoState | null>(null)
const favoritesOnly = ref(false)
const favoriteIds = ref<Set<string>>(new Set())
const viewMode = ref<'tree' | 'list'>('tree')
const focusedId = ref<string | null>(null)
const treeRef = ref<HTMLElement | null>(null)
const flatRef = ref<HTMLElement | null>(null)

const favoritesStorageKey = computed(() => `vedo.classTree.favorites.${props.ontologyId}`)

function loadFavorites(): void {
  try {
    const raw = localStorage.getItem(favoritesStorageKey.value)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    favoriteIds.value = new Set(
      Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : []
    )
  } catch {
    favoriteIds.value = new Set()
  }
}

function saveFavorites(): void {
  try {
    localStorage.setItem(favoritesStorageKey.value, JSON.stringify([...favoriteIds.value]))
  } catch {
    // Storage may be unavailable (private mode); favorites stay in memory.
  }
}

function collectIds(nodes: TreeNode[], out: Set<string>, onlyExpandable = false): void {
  for (const node of nodes) {
    if (!onlyExpandable || node.children?.length) out.add(node.id)
    if (node.children?.length) collectIds(node.children, out, onlyExpandable)
  }
}

watch(() => props.ontologyId, loadFavorites, { immediate: true })
watch(
  () => props.nodes,
  () => {
    const known = new Set<string>()
    collectIds(props.nodes, known)
    // Keep explicit expansion state, but initialise newly loaded nodes.
    const next = new Set([...expandedIds.value].filter((id) => known.has(id)))
    const addDefaults = (list: TreeNode[]) => {
      for (const node of list) {
        if (node.expanded === true) next.add(node.id)
        if (node.children?.length) addDefaults(node.children)
      }
    }
    addDefaults(props.nodes)
    expandedIds.value = next
  },
  { immediate: true }
)

onMounted(() => {
  logUiEvent('class_tree.mount', { nodes: props.nodes.length }, 'debug')
})

watch(
  () => props.moveStatus,
  (status) => {
    if (status?.state === 'error') lastUndo.value = null
  }
)

const searchActive = computed(() => filter.value.trim().length > 0 || favoritesOnly.value)

function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
  return nodes.reduce<TreeNode[]>((acc, node) => {
    const matches = (node.label ?? '').toLowerCase().includes(query)
    const filteredChildren = node.children ? filterTree(node.children, query) : []
    if (matches || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren, expanded: true })
    }
    return acc
  }, [])
}

function filterFavorites(nodes: TreeNode[]): TreeNode[] {
  return nodes.reduce<TreeNode[]>((acc, node) => {
    const filteredChildren = node.children ? filterFavorites(node.children) : []
    if (favoriteIds.value.has(node.id) || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren, expanded: true })
    }
    return acc
  }, [])
}

const filteredNodes = computed<TreeNode[]>(() => {
  let result = props.nodes
  if (favoritesOnly.value) result = filterFavorites(result)
  if (filter.value.trim()) result = filterTree(result, filter.value.trim().toLowerCase())
  return result
})

const flatVisibleNodes = computed<TreeNode[]>(() => {
  const out: TreeNode[] = []
  const walk = (list: TreeNode[]) => {
    for (const node of list) {
      out.push(node)
      if (node.children?.length) walk(node.children)
    }
  }
  walk(filteredNodes.value)
  return out
})

const expandableIds = computed<Set<string>>(() => {
  const ids = new Set<string>()
  collectIds(filteredNodes.value, ids, true)
  return ids
})

const isAllExpanded = computed(
  () =>
    expandableIds.value.size > 0 &&
    [...expandableIds.value].every((id) => expandedIds.value.has(id))
)

const firstVisibleId = computed<string | null>(() => {
  if (viewMode.value === 'list') return flatVisibleNodes.value[0]?.id ?? null
  return filteredNodes.value[0]?.id ?? null
})

function flatTabindex(node: TreeNode, index: number): number {
  const anchor = focusedId.value ?? props.selectedId ?? firstVisibleId.value
  if (anchor) return anchor === node.id ? 0 : -1
  return index === 0 ? 0 : -1
}

function findNodeById(list: TreeNode[], id: string): TreeNode | null {
  for (const node of list) {
    if (node.id === id) return node
    if (node.children?.length) {
      const found = findNodeById(node.children, id)
      if (found) return found
    }
  }
  return null
}

function onNodeFocus(node: TreeNode): void {
  focusedId.value = node.id
}

function selectNode(node: TreeNode): void {
  logUiEvent('graph.interaction', { action: 'select', nodeKind: 'class' }, 'debug')
  emit('select', node)
}

function toggleNode(node: TreeNode): void {
  const next = new Set(expandedIds.value)
  if (next.has(node.id)) {
    next.delete(node.id)
  } else {
    next.add(node.id)
  }
  expandedIds.value = next
  logUiEvent('graph.interaction', { action: 'toggle', nodeKind: 'class' }, 'debug')
}

function visibleTreeItems(): HTMLElement[] {
  return Array.from(treeRef.value?.querySelectorAll<HTMLElement>('[role="treeitem"]') ?? [])
}

function onTreeKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  const row = target?.closest<HTMLElement>('[role="treeitem"]')
  if (!row) return
  const items = visibleTreeItems()
  const index = items.indexOf(row)
  if (index < 0) return
  const nodeId = row.dataset.nodeId ?? ''
  const node = nodeId ? findNodeById(props.nodes, nodeId) : null

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    items[Math.min(index + 1, items.length - 1)]?.focus()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    items[Math.max(index - 1, 0)]?.focus()
  } else if (event.key === 'Home') {
    event.preventDefault()
    items[0]?.focus()
  } else if (event.key === 'End') {
    event.preventDefault()
    items[items.length - 1]?.focus()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    if (!node) return
    const expanded = searchActive.value || expandedIds.value.has(node.id)
    if (node.children?.length && !expanded) {
      toggleNode(node)
    } else if (node.children?.length && expanded) {
      const children = items.slice(index + 1).filter((item) => {
        const level = Number(item.getAttribute('aria-level') ?? '0')
        return level === Number(row.getAttribute('aria-level') ?? '0') + 1
      })
      children[0]?.focus()
    }
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    if (!node) return
    if (!searchActive.value && expandedIds.value.has(node.id)) {
      toggleNode(node)
    } else {
      const level = Number(row.getAttribute('aria-level') ?? '1')
      if (level > 1) {
        for (let i = index - 1; i >= 0; i -= 1) {
          if (Number(items[i].getAttribute('aria-level') ?? '0') === level - 1) {
            items[i].focus()
            break
          }
        }
      }
    }
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    if (node) selectNode(node)
  }
}

function onFlatKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null
  const row = target?.closest<HTMLElement>('[role="option"]')
  if (!row) return
  const items = Array.from(flatRef.value?.querySelectorAll<HTMLElement>('[role="option"]') ?? [])
  const index = items.indexOf(row)
  if (index < 0) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    items[Math.min(index + 1, items.length - 1)]?.focus()
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    items[Math.max(index - 1, 0)]?.focus()
  } else if (event.key === 'Home') {
    event.preventDefault()
    items[0]?.focus()
  } else if (event.key === 'End') {
    event.preventDefault()
    items[items.length - 1]?.focus()
  } else if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    const node = filteredNodes.value.length ? flatVisibleNodes.value[index] : null
    if (node) selectNode(node)
  }
}

function toggleFavorite(id: string): void {
  const next = new Set(favoriteIds.value)
  if (next.has(id)) next.delete(id)
  else next.add(id)
  favoriteIds.value = next
  saveFavorites()
}

function toggleFavoritesOnly(): void {
  favoritesOnly.value = !favoritesOnly.value
  logUiEvent(
    'class_tree.toolbar.action',
    { action: 'favorites', viewMode: viewMode.value, favoritesOnly: favoritesOnly.value },
    'debug'
  )
}

function toggleViewMode(): void {
  viewMode.value = viewMode.value === 'tree' ? 'list' : 'tree'
  logUiEvent(
    'class_tree.toolbar.action',
    { action: 'view', viewMode: viewMode.value, favoritesOnly: favoritesOnly.value },
    'debug'
  )
}

function toggleExpandAll(): void {
  if (isAllExpanded.value) collapseAll()
  else expandAll()
}

function expandAll(): void {
  const next = new Set<string>()
  collectIds(filteredNodes.value, next, true)
  expandedIds.value = next
  logUiEvent(
    'class_tree.toolbar.action',
    { action: 'expand_all', viewMode: viewMode.value, favoritesOnly: favoritesOnly.value },
    'debug'
  )
}

function collapseAll(): void {
  expandedIds.value = new Set()
  logUiEvent(
    'class_tree.toolbar.action',
    { action: 'collapse_all', viewMode: viewMode.value, favoritesOnly: favoritesOnly.value },
    'debug'
  )
}

function onCreateClass(): void {
  if (props.readonly) return
  logUiEvent(
    'class_tree.toolbar.action',
    { action: 'create', viewMode: viewMode.value, favoritesOnly: favoritesOnly.value },
    'debug'
  )
  emit('create-class')
}

// ── Drag-and-drop ──────────────────────────────────────────────────────────

function onDragStart(event: DragEvent, node: TreeNode) {
  if (props.readonly) return
  draggingId.value = node.id
  event.dataTransfer?.setData('text/plain', node.id)
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move'
}

function isInvalidDropTarget(sourceId: string, targetNode: TreeNode): boolean {
  if (sourceId === targetNode.id) return true
  const sourceNode = findNodeById(props.nodes, sourceId)
  return !sourceNode || isDescendant(sourceNode, targetNode.id)
}

function onDragOver(event: DragEvent, node: TreeNode) {
  if (props.readonly || draggingId.value === node.id) return
  const dragId = draggingId.value
  if (!dragId || isInvalidDropTarget(dragId, node)) return
  dropTargetId.value = node.id
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}

function onDragLeave(_event: DragEvent, _node: TreeNode) {
  dropTargetId.value = null
}

function onDrop(_event: DragEvent, targetNode: TreeNode) {
  dropTargetId.value = null
  const sourceId = draggingId.value
  draggingId.value = null

  if (!sourceId || props.readonly) return
  if (isInvalidDropTarget(sourceId, targetNode)) return

  emit('move-class', sourceId, targetNode.id)
  lastUndo.value = {
    sourceId,
    targetParentId: targetNode.id,
    oldParentIds: findParentIds(props.nodes, sourceId),
    sourceNode: findNodeById(props.nodes, sourceId) ?? { id: sourceId, label: '' }
  }
}

function undoDrop() {
  if (!lastUndo.value || props.moveStatus?.state === 'pending') return
  const oldParentIds = lastUndo.value.oldParentIds
  emit('move-class', lastUndo.value.sourceId, oldParentIds[0] ?? null, oldParentIds)
  lastUndo.value = null
}

function isDescendant(node: TreeNode, targetId: string): boolean {
  if (!node.children) return false
  for (const child of node.children) {
    if (child.id === targetId) return true
    if (isDescendant(child, targetId)) return true
  }
  return false
}

function findParentIds(nodes: TreeNode[], targetId: string): string[] {
  const found: string[] = []
  for (const node of nodes) {
    if (node.children?.some((c) => c.id === targetId)) found.push(node.id)
    if (node.children) found.push(...findParentIds(node.children, targetId))
  }
  return found
}
</script>

<style scoped>
.class-tree {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-width: 0;
  overflow: auto;
}

.class-tree__header {
  padding: var(--space-3);
  border-bottom: 1px solid var(--border-default);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.class-tree__title {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-secondary);
  margin: 0;
}

.class-tree__toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1);
  max-width: 100%;
}

.class-tree__undo {
  display: flex;
  justify-content: flex-end;
}

.class-tree__list,
.class-tree__flat {
  flex: 1;
  padding: var(--space-2);
  list-style: none;
  margin: 0;
}

.class-tree__empty {
  margin: var(--space-3);
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.class-tree__flat-item {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  cursor: pointer;
  border-radius: var(--radius-sm);
}

.class-tree__flat-item:hover {
  background-color: var(--surface-secondary);
}

.class-tree__flat-item:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.class-tree__flat-item--selected {
  background-color: var(--primary-muted);
  color: var(--primary-text);
}

.class-tree__flat-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-size-sm);
}

.class-tree__move-status {
  margin: var(--space-2) var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
  font-size: var(--font-size-xs);
}

.class-tree__move-status--pending {
  color: var(--text-muted);
  background: var(--surface-tertiary);
}

.class-tree__move-status--success {
  color: var(--success);
  background: var(--status-success-bg);
}

.class-tree__move-status--error {
  color: var(--error);
  background: var(--status-error-bg);
}

@media (max-width: 1023px), (pointer: coarse) {
  .class-tree__flat-item {
    min-height: var(--touch-target);
  }
}
</style>
