<!-- @ctx: Recursive classic TreeView row for ClassTree — role treeitem, expand/collapse, drag and drop -->
<template>
  <li role="none" class="class-tree__item">
    <div
      role="treeitem"
      :class="[
        'class-tree__node',
        {
          'class-tree__node--selected': selected,
          'class-tree__node--dragging': dragging,
          'class-tree__drop-target': dropTarget
        }
      ]"
      :aria-level="level"
      :aria-expanded="hasChildren ? expanded : undefined"
      :aria-selected="selected"
      :tabindex="tabindex"
      :data-node-id="node.id"
      :draggable="!readonly"
      @click.stop="emit('select', node)"
      @focus="emit('focus', node)"
      @dragstart.stop="emit('dragstart', $event, node)"
      @dragover.prevent.stop="emit('dragover', $event, node)"
      @dragleave.stop="emit('dragleave', $event, node)"
      @drop.prevent.stop="emit('drop', $event, node)"
    >
      <div class="class-tree__row">
        <button
          v-if="hasChildren"
          type="button"
          class="class-tree__toggle"
          :aria-label="expanded ? t('class_tree.collapse') : t('class_tree.expand')"
          :aria-expanded="expanded"
          @click.stop="emit('toggle', node)"
        >
          <ChevronDown v-if="expanded" :size="14" aria-hidden="true" />
          <ChevronRight v-else :size="14" aria-hidden="true" />
        </button>
        <span v-else class="class-tree__indent" aria-hidden="true"></span>
        <span class="class-tree__label">{{ node.label }}</span>
        <span v-if="node.childrenCount" class="class-tree__count">{{ node.childrenCount }}</span>
        <IconButton
          size="sm"
          class="class-tree__favorite"
          :class="{ 'class-tree__favorite--active': favorite }"
          :label="t('class_tree.favorites')"
          :pressed="favorite"
          :data-testid="`class-tree-favorite-${node.id}`"
          @click.stop="emit('toggle-favorite', node.id)"
        >
          <Star :size="14" aria-hidden="true" />
        </IconButton>
      </div>

      <ul v-if="hasChildren && expanded" role="group" class="class-tree__children">
        <ClassTreeItem
          v-for="child in node.children"
          :key="child.id"
          :node="child"
          :level="level + 1"
          :selected-id="selectedId"
          :focused-id="focusedId"
          :first-visible-id="firstVisibleId"
          :expanded-ids="expandedIds"
          :force-expanded="forceExpanded"
          :readonly="readonly"
          :dragging-id="draggingId"
          :drop-target-id="dropTargetId"
          :favorite-ids="favoriteIds"
          @select="emit('select', $event)"
          @toggle="emit('toggle', $event)"
          @focus="emit('focus', $event)"
          @dragstart="(event, item) => emit('dragstart', event, item)"
          @dragover="(event, item) => emit('dragover', event, item)"
          @dragleave="(event, item) => emit('dragleave', event, item)"
          @drop="(event, item) => emit('drop', event, item)"
          @toggle-favorite="(id) => emit('toggle-favorite', id)"
        />
      </ul>
    </div>
  </li>
</template>

<script setup lang="ts">
import IconButton from '@/components/ui-kit/IconButton.vue'
import { useI18n } from '@/composables/useI18n'
import type { ClassTreeNode } from '@/types/classTree'
import { ChevronDown, ChevronRight, Star } from '@lucide/vue'
import { computed } from 'vue'

const props = defineProps<{
  node: ClassTreeNode
  level: number
  selectedId?: string
  focusedId?: string | null
  firstVisibleId?: string | null
  expandedIds: Set<string>
  forceExpanded: boolean
  readonly?: boolean
  draggingId?: string | null
  dropTargetId?: string | null
  favoriteIds: Set<string>
}>()

const emit = defineEmits<{
  select: [node: ClassTreeNode]
  toggle: [node: ClassTreeNode]
  focus: [node: ClassTreeNode]
  dragstart: [event: DragEvent, node: ClassTreeNode]
  dragover: [event: DragEvent, node: ClassTreeNode]
  dragleave: [event: DragEvent, node: ClassTreeNode]
  drop: [event: DragEvent, node: ClassTreeNode]
  'toggle-favorite': [id: string]
}>()

const { t } = useI18n()

const hasChildren = computed(() => Boolean(props.node.children?.length))
const expanded = computed(() => props.forceExpanded || props.expandedIds.has(props.node.id))
const selected = computed(() => props.selectedId === props.node.id)
const favorite = computed(() => props.favoriteIds.has(props.node.id))
const dragging = computed(() => props.draggingId === props.node.id)
const dropTarget = computed(() => props.dropTargetId === props.node.id)
const tabindex = computed(() =>
  (props.focusedId ?? props.selectedId ?? props.firstVisibleId) === props.node.id ? 0 : -1
)
</script>

<style scoped>
.class-tree__item {
  margin: 0;
  padding: 0;
}

.class-tree__row {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  padding: var(--space-1) var(--space-2) var(--space-1) 0;
}

.class-tree__node {
  cursor: pointer;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  transition: background-color var(--transition-fast);
}

.class-tree__node:hover {
  background-color: var(--surface-secondary);
}

.class-tree__node:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.class-tree__node--selected {
  background-color: var(--primary-muted);
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.class-tree__node--dragging {
  opacity: 0.5;
}

.class-tree__drop-target {
  border-color: var(--primary);
  border-style: dashed;
  background-color: var(--primary-muted);
}

.class-tree__children {
  list-style: none;
  margin: 0;
  padding-left: 24px;
}

.class-tree__toggle {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  padding: 0;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}

.class-tree__toggle:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.class-tree__toggle:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 1px;
}

.class-tree__indent {
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
}

.class-tree__label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: var(--font-size-sm);
}

.class-tree__count {
  flex-shrink: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  background: var(--surface-tertiary);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
}

.class-tree__favorite {
  flex-shrink: 0;
  color: var(--text-muted);
}

.class-tree__favorite--active {
  color: var(--status-warning);
}

@media (max-width: 1023px), (pointer: coarse) {
  .class-tree__node {
    min-height: var(--touch-target);
  }

  .class-tree__row {
    min-height: var(--touch-target);
  }

  .class-tree__toggle {
    width: var(--touch-target);
    height: var(--touch-target);
    flex-basis: var(--touch-target);
  }

  .class-tree__indent {
    width: var(--touch-target);
    flex-basis: var(--touch-target);
  }
}
</style>
