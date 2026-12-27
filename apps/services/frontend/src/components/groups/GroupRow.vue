<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Group row — GitLab-like hierarchy row with identity, counters, created time and actions menu -->
<template>
  <article
    :class="['gp-row', 'gp-row--group', { 'group-child-row': row.isChild, 'gp-row--child': row.isChild }]"
    :data-group-id="row.id"
  >
    <div class="gp-row-main">
      <div class="gp-row-top">
        <span class="gp-row-indent" :style="{ width: row.indent + 'px' }" aria-hidden="true"></span>
        <button
          v-if="row.subgroups"
          class="gp-row-chevron-btn"
          type="button"
          :aria-expanded="row.expanded"
          :aria-label="row.expanded ? t('groups.collapse_group') : t('groups.expand_group')"
          @click="$emit('toggle', row.slug)"
        >
          <component :is="row.chevronIcon" :size="14" class="gp-row-chevron" aria-hidden="true" />
        </button>
        <span v-else class="gp-row-chevron-spacer" aria-hidden="true"></span>
        <FolderTree :size="18" class="gp-row-folder-icon" aria-hidden="true" />
        <span class="gp-row-logo" aria-hidden="true">{{ row.logoLetter }}</span>
        <RouterLink
          :to="`/dashboard/groups/${row.id}`"
          :class="['gp-row-name', 'gp-row-name-link', { 'gp-row-name-active': row.active }]"
          data-testid="page-groups-row-link"
        >
          {{ row.name }}
        </RouterLink>
        <Globe
          v-if="row.visibility === 'public'"
          :size="13"
          class="gp-row-vis-icon"
          :aria-label="t('groups.visibility_public')"
          role="img"
        />
        <Lock
          v-else
          :size="13"
          class="gp-row-vis-icon"
          :aria-label="t('groups.visibility_private')"
          role="img"
        />
        <Badge
          v-if="row.role"
          class="gp-row-role"
          :text="roleLabel(row.role, t)"
          variant="default"
        />
      </div>
      <p
        v-if="row.description"
        class="gp-row-desc"
        :style="{ paddingLeft: row.indent + 106 + 'px' }"
      >
        {{ row.description }}
      </p>
    </div>

    <div class="gp-row-meta">
      <div class="gp-row-counters">
        <div
          class="gp-counter gp-counter--subgroups"
          tabindex="0"
          :aria-describedby="`gp-tip-subgroups-${row.id}`"
        >
          <FolderTree :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.subgroups }}</span>
          <span :id="`gp-tip-subgroups-${row.id}`" class="gp-tooltip" role="tooltip">
            {{ t('groups.counter_subgroups', { count: String(row.subgroups ?? 0) }) }}
          </span>
        </div>
        <div
          class="gp-counter gp-counter--projects"
          tabindex="0"
          :aria-describedby="`gp-tip-projects-${row.id}`"
        >
          <Folder :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.projects }}</span>
          <span :id="`gp-tip-projects-${row.id}`" class="gp-tooltip" role="tooltip">
            {{ t('groups.counter_projects', { count: String(row.projects ?? 0) }) }}
          </span>
        </div>
        <div
          class="gp-counter gp-counter--members"
          tabindex="0"
          :aria-describedby="`gp-tip-members-${row.id}`"
        >
          <Users :size="14" aria-hidden="true" /><span aria-hidden="true">{{ row.members }}</span>
          <span :id="`gp-tip-members-${row.id}`" class="gp-tooltip" role="tooltip">
            {{ t('groups.counter_members', { count: String(row.members ?? 0) }) }}
          </span>
        </div>
      </div>
      <span v-if="row.created" class="gp-row-created">{{ row.created }}</span>
    </div>

    <div class="gp-row-menu">
      <DropdownMenu
        :items="actionItems"
        :label="t('groups.group_actions')"
        align="end"
        @select="onActionSelect"
      >
        <template #trigger="{ attrs }">
          <IconButton
            :label="t('groups.group_actions')"
            size="sm"
            data-testid="page-groups-row-actions"
            v-bind="attrs"
          >
            <MoreVertical :size="16" aria-hidden="true" />
          </IconButton>
        </template>
      </DropdownMenu>
    </div>
  </article>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import DropdownMenu, {
  type DropdownMenuEntry,
  type DropdownMenuItem
} from '@/components/ui-kit/DropdownMenu.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import { useI18n } from '@/composables/useI18n'
import { roleLabel } from '@/utils/presentation'
import {
  Folder,
  FolderOpen,
  FolderTree,
  Globe,
  Link2,
  Lock,
  MoreVertical,
  Users
} from '@lucide/vue'
import type { Component } from 'vue'
import { computed } from 'vue'

export interface GroupRowModel {
  id: string
  name: string
  slug: string
  indent: number
  chevronIcon: Component
  expanded: boolean
  logoLetter: string
  visibility: 'public' | 'private'
  description: string
  subgroups?: number
  projects?: number
  members?: number
  role?: string | null
  created: string
  active: boolean
  isChild: boolean
}

const props = defineProps<{ row: GroupRowModel }>()

const emit = defineEmits<{
  toggle: [slug: string]
  action: [actionId: string]
}>()

const { t } = useI18n()

const actionItems = computed<DropdownMenuEntry[]>(() => [
  { id: 'open', label: t('groups.action_open'), icon: FolderOpen },
  { id: 'copy-link', label: t('groups.action_copy_link'), icon: Link2 }
])

function onActionSelect(item: DropdownMenuItem): void {
  emit('action', item.id)
}
</script>

<style scoped>
.gp-row {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--card);
  transition: background-color var(--transition-fast);
}

.gp-row:last-child {
  border-bottom: none;
  border-bottom-left-radius: calc(var(--radius-lg) - 1px);
  border-bottom-right-radius: calc(var(--radius-lg) - 1px);
}

.gp-row:hover {
  background: var(--surface-hover);
}

.gp-row--child {
  background: color-mix(in srgb, var(--surface-sunken) 42%, var(--card));
}

.gp-row--child:hover {
  background: var(--surface-hover);
}

.gp-row-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  justify-content: center;
}

.gp-row-top {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.gp-row-indent {
  flex-shrink: 0;
}

.gp-row-chevron-btn,
.gp-row-chevron-spacer {
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  flex-shrink: 0;
}

.gp-row-chevron-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.gp-row-chevron-btn:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.gp-row-chevron-btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-row-chevron-spacer {
  display: inline-block;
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
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  border-radius: var(--radius-sm);
}

.gp-row-name-active {
  color: var(--primary-text);
}

.gp-row-role {
  flex-shrink: 0;
}

.gp-row-desc {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gp-row-meta {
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
  gap: var(--space-3);
}

.gp-row-created {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  text-align: right;
  white-space: nowrap;
}

.gp-counter {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--space-1);
  min-width: 36px;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  flex-shrink: 0;
  border-radius: var(--radius-sm);
}

.gp-counter[tabindex='0']:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.gp-counter svg {
  width: 14px;
  height: 14px;
  flex-shrink: 0;
  color: var(--text-muted);
}

.gp-tooltip {
  position: absolute;
  right: 0;
  bottom: calc(100% + var(--space-2));
  z-index: var(--z-floating);
  padding: var(--space-1) var(--space-2);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--card);
  box-shadow: var(--shadow-lg);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  white-space: nowrap;
  pointer-events: none;
  visibility: hidden;
  opacity: 0;
  transition: opacity var(--transition-fast);
}

.gp-counter:hover .gp-tooltip,
.gp-counter:focus-visible .gp-tooltip {
  visibility: visible;
  opacity: 1;
}

.gp-row-menu {
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

@media (max-width: 768px) {
  .gp-row {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .gp-row-main {
    flex-basis: 100%;
  }

  .gp-row-meta {
    align-items: flex-start;
    margin-left: auto;
  }

  .gp-row-created {
    text-align: left;
  }

  .gp-row-desc {
    white-space: normal;
    padding-left: 0 !important;
  }
}
</style>
