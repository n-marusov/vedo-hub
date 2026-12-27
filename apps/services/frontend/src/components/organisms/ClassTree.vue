<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism ClassTree component — hierarchical ontology class browser with drag-and-drop -->
<template>
  <div class="class-tree">
    <div class="class-tree__header">
      <h3 class="class-tree__title">{{ t('class_tree.title') }}</h3>
      <SearchInput
        :model-value="filter"
        :placeholder="t('class_tree.filter_placeholder')"
        :label="t('class_tree.filter_label')"
        @update:model-value="filter = $event"
      />
      <div v-if="lastUndo" class="class-tree__undo">
        <button
          class="class-tree__undo-btn"
          :disabled="moveStatus?.state === 'pending'"
          :aria-busy="moveStatus?.state === 'pending'"
          @click="undoDrop"
          :title="t('class_tree.undo_title')"
        >
          {{ t('class_tree.undo') }}
        </button>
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
    <ul class="class-tree__list" role="tree" :aria-label="t('class_tree.hierarchy')">
      <li
        v-for="node in filteredNodes"
        :key="node.id"
        role="treeitem"
        :aria-expanded="isExpanded(node)"
      >
        <div
          :class="[
            'class-tree__node',
            {
              'class-tree__node--selected': node.id === selectedId,
              'class-tree__node--dragging': draggingId === node.id,
              'class-tree__drop-target': dropTargetId === node.id
            }
          ]"
          :draggable="!readonly"
          :tabindex="0"
          @dragstart="onDragStart($event, node)"
          @dragover.prevent="onDragOver($event, node)"
          @dragleave="onDragLeave($event, node)"
          @drop.prevent="onDrop($event, node)"
          @click="selectNode(node)"
          @keydown.enter="selectNode(node)"
          @keydown="onNodeKeydown($event, node)"
        >
          <button
            v-if="node.children?.length"
            class="class-tree__toggle"
            :aria-label="isExpanded(node) ? t('class_tree.collapse') : t('class_tree.expand')"
            @click.stop="toggleNode(node)"
          >
            {{ isExpanded(node) ? '▼' : '▶' }}
          </button>
          <span v-else class="class-tree__indent" aria-hidden="true"></span>
          <span class="class-tree__icon" aria-hidden="true">◆</span>
          <span class="class-tree__label">{{ node.label }}</span>
          <span v-if="node.childrenCount" class="class-tree__count">{{ node.childrenCount }}</span>
        </div>
        <ul v-if="isExpanded(node) && node.children" role="group" class="class-tree__children">
          <li
            v-for="child in node.children"
            :key="child.id"
            role="treeitem"
            :aria-expanded="isExpanded(child)"
          >
            <div
              :class="[
                'class-tree__node',
                {
                  'class-tree__node--selected': child.id === selectedId,
                  'class-tree__node--dragging': draggingId === child.id,
                  'class-tree__drop-target': dropTargetId === child.id
                }
              ]"
              :draggable="!readonly"
              :tabindex="0"
              @dragstart="onDragStart($event, child)"
              @dragover.prevent="onDragOver($event, child)"
              @dragleave="onDragLeave($event, child)"
              @drop.prevent="onDrop($event, child)"
              @click="selectNode(child)"
              @keydown.enter="selectNode(child)"
              @keydown="onNodeKeydown($event, child)"
            >
              <button
                v-if="child.children?.length"
                class="class-tree__toggle"
                :aria-label="isExpanded(child) ? t('class_tree.collapse') : t('class_tree.expand')"
                @click.stop="toggleNode(child)"
              >
                {{ isExpanded(child) ? '▼' : '▶' }}
              </button>
              <span v-else class="class-tree__indent" aria-hidden="true"></span>
              <span class="class-tree__icon" aria-hidden="true">◆</span>
              <span class="class-tree__label">{{ child.label }}</span>
              <span v-if="child.childrenCount" class="class-tree__count">{{ child.childrenCount }}</span>
            </div>
            <ul v-if="isExpanded(child) && child.children" role="group" class="class-tree__children">
              <li
                v-for="grandchild in child.children"
                :key="grandchild.id"
                role="treeitem"
              >
                <div
                  :class="[
                    'class-tree__node',
                    {
                      'class-tree__node--selected': grandchild.id === selectedId,
                      'class-tree__node--dragging': draggingId === grandchild.id,
                      'class-tree__drop-target': dropTargetId === grandchild.id
                    }
                  ]"
                  :draggable="!readonly"
                  :tabindex="0"
                  @dragstart="onDragStart($event, grandchild)"
                  @dragover.prevent="onDragOver($event, grandchild)"
                  @dragleave="onDragLeave($event, grandchild)"
                  @drop.prevent="onDrop($event, grandchild)"
                  @click="selectNode(grandchild)"
                  @keydown.enter="selectNode(grandchild)"
                  @keydown="onNodeKeydown($event, grandchild)"
                >
                  <span class="class-tree__icon" aria-hidden="true">◆</span>
                  <span class="class-tree__label">{{ grandchild.label }}</span>
                </div>
              </li>
            </ul>
          </li>
        </ul>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, ref, watch } from 'vue'
import SearchInput from '../ui-kit/SearchInput.vue'

interface TreeNode {
  id: string
  label: string
  expanded?: boolean
  children?: TreeNode[]
  childrenCount?: number
}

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

const props = defineProps<{
  nodes: TreeNode[]
  selectedId?: string
  readonly?: boolean
  moveStatus?: MoveStatus | null
}>()

const emit = defineEmits<{
  select: [node: TreeNode]
  'move-class': [sourceId: string, newParentId: string | null, parentIds?: string[]]
}>()

const filter = ref('')
const expandedIds = ref<Set<string>>(new Set())
const draggingId = ref<string | null>(null)
const dropTargetId = ref<string | null>(null)
const lastUndo = ref<UndoState | null>(null)

function isExpanded(node: TreeNode): boolean {
  return expandedIds.value.has(node.id) || node.expanded === true
}

watch(
  () => props.moveStatus,
  (status) => {
    if (status?.state === 'error') lastUndo.value = null
  }
)

const filteredNodes = computed(() => {
  if (!filter.value) return props.nodes
  const q = filter.value.toLowerCase()
  return filterTree(props.nodes, q)
})

function filterTree(nodes: TreeNode[], query: string): TreeNode[] {
  return nodes.reduce<TreeNode[]>((acc, node) => {
    const matches = node.label.toLowerCase().includes(query)
    const filteredChildren = node.children ? filterTree(node.children, query) : []
    if (matches || filteredChildren.length > 0) {
      acc.push({ ...node, children: filteredChildren, expanded: true })
    }
    return acc
  }, [])
}

function selectNode(node: TreeNode) {
  logUiEvent('graph.interaction', { action: 'select', nodeKind: 'class' }, 'debug')
  emit('select', node)
}

function toggleNode(node: TreeNode) {
  const next = new Set(expandedIds.value)
  if (next.has(node.id)) {
    next.delete(node.id)
  } else {
    next.add(node.id)
  }
  expandedIds.value = next
  logUiEvent('graph.interaction', { action: 'toggle', nodeKind: 'class' }, 'debug')
}

function onNodeKeydown(event: KeyboardEvent, node: TreeNode): void {
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    const root = el.closest('.class-tree__list')
    const items = Array.from(root?.querySelectorAll<HTMLElement>('.class-tree__node') ?? [])
    const index = items.indexOf(el)
    const next = items[index + (event.key === 'ArrowDown' ? 1 : -1)]
    next?.focus()
  } else if (event.key === 'ArrowRight') {
    event.preventDefault()
    if (node.children?.length && !isExpanded(node)) toggleNode(node)
  } else if (event.key === 'ArrowLeft') {
    event.preventDefault()
    if (isExpanded(node)) toggleNode(node)
  }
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
  const sourceNode = findNode(props.nodes, sourceId)
  return !sourceNode || isDescendant(sourceNode, targetNode.id)
}

function onDragOver(event: DragEvent, node: TreeNode) {
  if (props.readonly || draggingId.value === node.id) return
  // Prevent dropping on self or own descendants (cycle prevention); moving
  // to an ancestor is a valid re-parent and must remain allowed.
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

  // Prevent cycle: cannot drop on self or own descendant
  if (isInvalidDropTarget(sourceId, targetNode)) return

  emit('move-class', sourceId, targetNode.id)
  lastUndo.value = {
    sourceId,
    targetParentId: targetNode.id,
    oldParentIds: findParentIds(props.nodes, sourceId),
    sourceNode: findNode(props.nodes, sourceId) ?? { id: sourceId, label: '' }
  }
}

function undoDrop() {
  if (!lastUndo.value || props.moveStatus?.state === 'pending') return
  const oldParentIds = lastUndo.value.oldParentIds
  // Re-emit the move with all original parents ([] = root level).
  emit('move-class', lastUndo.value.sourceId, oldParentIds[0] ?? null, oldParentIds)
  lastUndo.value = null
}

/// Checks if `targetId` is a descendant of `node` (cycle detection).
function isDescendant(node: TreeNode, targetId: string): boolean {
  if (!node.children) return false
  for (const child of node.children) {
    if (child.id === targetId) return true
    if (isDescendant(child, targetId)) return true
  }
  return false
}

/// Finds all parent IDs of a node by searching the tree.
function findParentIds(nodes: TreeNode[], targetId: string): string[] {
  const found: string[] = []
  for (const node of nodes) {
    if (node.children?.some((c) => c.id === targetId)) found.push(node.id)
    if (node.children) found.push(...findParentIds(node.children, targetId))
  }
  return found
}

/// Finds a node by ID anywhere in the tree.
function findNode(nodes: TreeNode[], targetId: string): TreeNode | null {
  for (const node of nodes) {
    if (node.id === targetId) return node
    if (node.children) {
      const found = findNode(node.children, targetId)
      if (found) return found
    }
  }
  return null
}
</script>

<style scoped>
.class-tree {
  display: flex;
  flex-direction: column;
  height: 100%;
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

.class-tree__undo {
  display: flex;
  justify-content: flex-end;
}

.class-tree__undo-btn {
  font-size: var(--font-size-xs);
  color: var(--primary);
  background: none;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  padding: var(--space-1) var(--space-2);
  cursor: pointer;
}

.class-tree__list {
  flex: 1;
  padding: var(--space-2) 0;
  list-style: none;
  margin: 0;
}

.class-tree__children {
  list-style: none;
  margin: 0;
  padding-left: var(--space-4);
}

.class-tree__node {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-3);
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: background-color var(--transition-fast);
}

.class-tree__node:hover {
  background-color: var(--surface-secondary);
}

.class-tree__node--selected {
  background-color: var(--primary-muted);
  color: var(--primary);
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

.class-tree__node--dragging {
  opacity: 0.5;
}

.class-tree__drop-target > .class-tree__node {
  border: 2px dashed var(--primary);
  background-color: var(--primary-muted);
}

.class-tree__toggle {
  width: 16px;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  background: none;
  border: none;
  cursor: pointer;
}

.class-tree__indent { width: 16px; }

.class-tree__icon {
  font-size: var(--font-size-xs);
  color: var(--primary);
}

.class-tree__label {
  flex: 1;
  font-size: var(--font-size-sm);
}

.class-tree__count {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  background: var(--surface-tertiary);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
}
</style>
