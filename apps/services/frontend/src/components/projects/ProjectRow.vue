<!-- @hlv:artifact code-frontend implements spec-gui-org-001 -->
<!-- @ctx: Project row — semantic open button with separate actions menu -->
<template>
  <article class="ui-list-row pp-row">
    <button type="button" class="pp-row-open" @click="$emit('open')">
      <span class="ui-list-row-main pp-row-main">
        <span class="ui-list-row-top pp-row-top">
          <span class="ui-list-row-icon pp-row-logo" aria-hidden="true">{{ project.logoLetter }}</span>
          <span class="ui-list-row-name pp-row-name project-name">{{ project.name }}</span>
          <Globe
            v-if="project.visibility === 'public'"
            :size="13"
            class="pp-row-vis-icon pp-visibility-icon"
            :aria-label="t('projects.visibility_public_short')"
          />
          <Lock
            v-else
            :size="13"
            class="pp-row-vis-icon pp-visibility-icon"
            :aria-label="t('projects.visibility_private_short')"
          />
          <BadgeCheck v-if="project.verified" :size="17" class="pp-row-verified" :aria-label="t('projects.verified')" />
        </span>
        <span v-if="project.description" class="ui-list-row-desc pp-row-desc">{{ project.description }}</span>
        <span v-if="project.tags.length" class="pp-row-tags">
          <span class="pp-tags-label">{{ t('projects.topics') }}:</span>
          <span v-for="tag in project.tags" :key="tag" class="pp-tag">{{ tag }}</span>
        </span>
      </span>
      <span class="ui-list-row-meta pp-row-meta">
        <span class="ui-list-row-counters pp-row-counters">
          <span class="pp-counter">
            <Star :size="14" aria-hidden="true" />
            <span aria-hidden="true">{{ project.stars }}</span>
            <span class="sr-only">{{ t('projects.counter_stars', { count: String(project.stars) }) }}</span>
          </span>
          <span class="pp-counter">
            <GitFork :size="14" aria-hidden="true" />
            <span aria-hidden="true">{{ project.forks }}</span>
            <span class="sr-only">{{ t('projects.counter_forks', { count: String(project.forks) }) }}</span>
          </span>
          <span class="pp-counter">
            <GitMerge :size="14" aria-hidden="true" />
            <span aria-hidden="true">{{ project.mergeRequests }}</span>
            <span class="sr-only">{{ t('projects.counter_merge_requests', { count: String(project.mergeRequests) }) }}</span>
          </span>
        </span>
        <span v-if="project.created" class="ui-list-row-created pp-row-created">{{ project.created }}</span>
      </span>
    </button>
    <div class="ui-list-row-actions pp-row-menu-wrap">
      <DropdownMenu
        :items="actionItems"
        :label="t('projects.project_actions')"
        align="end"
        @open="logUiEvent('projects.row_menu.open', { projectId: project.id }, 'debug')"
        @close="logUiEvent('projects.row_menu.close', { projectId: project.id }, 'debug')"
        @select="onActionSelect"
      >
        <template #trigger="{ attrs }">
          <IconButton :label="t('projects.actions')" size="sm" data-testid="project-row-actions" v-bind="attrs">
            <MoreVertical :size="16" aria-hidden="true" />
          </IconButton>
        </template>
      </DropdownMenu>
    </div>
  </article>
</template>

<script setup lang="ts">
import DropdownMenu, {
  type DropdownMenuEntry,
  type DropdownMenuItem
} from '@/components/ui-kit/DropdownMenu.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import {
  BadgeCheck,
  Eye,
  FolderOpen,
  GitFork,
  GitMerge,
  Globe,
  Lock,
  MoreVertical,
  Star,
  Users
} from '@lucide/vue'
import { computed } from 'vue'

export interface ProjectRowModel {
  id: string
  slug: string
  name: string
  visibility: 'public' | 'private'
  description: string
  tags: string[]
  stars: number
  forks: number
  mergeRequests: number
  created: string
  verified: boolean
  logoLetter: string
}

const props = defineProps<{ project: ProjectRowModel }>()

const emit = defineEmits<{
  open: []
  action: [actionId: string]
}>()

const { t } = useI18n()

const actionItems = computed<DropdownMenuEntry[]>(() => [
  { id: 'open-workspace', label: t('projects.action_workspace'), icon: FolderOpen },
  { id: 'open-overview', label: t('projects.action_overview'), icon: Eye },
  { id: 'open-members', label: t('nav.members'), icon: Users }
])

function onActionSelect(item: DropdownMenuItem): void {
  emit('action', item.id)
  void props.project.id
}
</script>

<style scoped>
.pp-row-open {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
}

.pp-row-open:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
  border-radius: var(--radius-sm);
}

.pp-row-vis-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.pp-row-verified {
  color: var(--primary-text);
  flex-shrink: 0;
}

.pp-row-desc {
  padding-left: 40px;
}

.pp-row-tags {
  padding-left: 40px;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.pp-tags-label {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.pp-tag {
  padding: 1px var(--space-2);
  border-radius: var(--radius-full);
  background: var(--surface-tertiary);
  color: var(--text-secondary);
  font-size: var(--font-size-xs);
}

.pp-counter {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.pp-counter svg {
  color: var(--text-muted);
}

@media (max-width: 720px) {
  .pp-row {
    align-items: flex-start;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .pp-row-open {
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-2);
  }

  .pp-row-meta {
    align-items: flex-start;
  }

  .pp-row-desc,
  .pp-row-tags {
    padding-left: 0;
  }
}
</style>
