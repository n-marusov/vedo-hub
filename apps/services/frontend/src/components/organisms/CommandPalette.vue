<!-- @ctx: Global command palette — scoped search, qualifiers, keyboard combobox/listbox, actions -->
<template>
  <div
    v-if="isOpen"
    class="command-palette__overlay"
    data-testid="command-palette-overlay"
    @click.self="closePalette"
  >
    <section
      ref="paletteRef"
      class="command-palette"
      role="dialog"
      aria-modal="true"
      data-testid="command-palette"
      :aria-label="t('palette.title')"
      tabindex="-1"
    >
      <div class="command-palette__search">
        <Search :size="16" aria-hidden="true" />
        <input
          class="command-palette__input"
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded="true"
          aria-controls="command-palette-listbox"
          :aria-activedescendant="activeOptionId"
          :value="query"
          data-testid="command-palette-input"
          :placeholder="t('palette.placeholder')"
          :aria-label="t('palette.input_label')"
          @input="setQuery(($event.target as HTMLInputElement).value)"
          @keydown.down.prevent="moveActive(1)"
          @keydown.up.prevent="moveActive(-1)"
          @keydown.enter.prevent="executeActive"
          @keydown.esc.stop.prevent="closePalette"
        />
        <span class="command-palette__shortcut">Esc</span>
      </div>

      <div class="command-palette__scopes" role="tablist" :aria-label="t('palette.scopes_label')">
        <button
          v-for="itemScope in scopes"
          :key="itemScope"
          class="command-palette__scope"
          :class="{ 'command-palette__scope--active': scope === itemScope }"
          type="button"
          role="tab"
          :aria-selected="scope === itemScope"
          :data-testid="`command-palette-scope-${itemScope}`"
          @click="setScope(itemScope)"
        >
          {{ scopeLabel(itemScope) }}
        </button>
      </div>

      <p
        v-if="!isProjectContext && (scope === 'all' || scope === 'commands')"
        class="command-palette__state"
        data-testid="command-palette-project-context-hint"
      >
        {{ t('palette.project_commands_unavailable') }}
      </p>
      <p v-if="loading" class="command-palette__state" role="status" data-testid="command-palette-loading">
        {{ t('palette.loading') }}
      </p>
      <div v-else-if="error" class="command-palette__state command-palette__state--error" role="alert" data-testid="command-palette-error">
        <span>{{ error }}</span>
        <button class="command-palette__retry" type="button" data-testid="command-palette-retry" @click="retrySearch">
          {{ t('common.retry') }}
        </button>
      </div>

      <ul
        id="command-palette-listbox"
        class="command-palette__list"
        role="listbox"
        :aria-label="t('palette.results_label')"
      >
        <li
          v-for="(item, index) in items"
          :id="`command-palette-option-${item.id}`"
          :key="`${item.type}:${item.id}`"
          class="command-palette__option"
          :class="{ 'command-palette__option--active': index === activeIndex }"
          role="option"
          :aria-selected="index === activeIndex"
          :data-testid="`command-palette-option-${item.id}`"
          @mouseenter="activeIndex = index"
          @click="executeItem(item)"
        >
          <component :is="resultIcon(item.type)" :size="15" aria-hidden="true" />
          <span class="command-palette__option-body">
            <span class="command-palette__option-label">{{ item.label }}</span>
            <span class="command-palette__option-subtitle">{{ item.subtitle }}</span>
            <code v-if="item.iri" class="command-palette__option-iri">{{ item.iri }}</code>
          </span>
          <span class="command-palette__option-type">{{ resultTypeLabel(item.type) }}</span>
        </li>
      </ul>

      <p
        v-if="!loading && !error && items.length === 0"
        class="command-palette__state"
        data-testid="command-palette-empty"
      >
        {{ t('palette.empty') }}
      </p>
    </section>
  </div>
</template>

<script setup lang="ts">
import type { SearchScope } from '@/api/search'
import {
  COMMAND_SCOPES,
  type CommandItem,
  useCommandPalette
} from '@/composables/useCommandPalette'
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import {
  Activity,
  FileCode2,
  GitBranch,
  GitCommit,
  GitMerge,
  Layers,
  Search,
  Sparkles,
  Terminal
} from '@lucide/vue'
import { ref } from 'vue'

const { t } = useI18n()
const {
  isOpen,
  isProjectContext,
  query,
  scope,
  loading,
  error,
  items,
  activeIndex,
  activeOptionId,
  closePalette,
  setQuery,
  setScope,
  moveActive,
  executeItem,
  executeActive,
  retrySearch
} = useCommandPalette()

const paletteRef = ref<HTMLElement | null>(null)
const scopes = COMMAND_SCOPES

useModalFocus(() => isOpen.value, {
  container: paletteRef,
  inert: false,
  restoreFocus: false,
  onClose: closePalette
})

function scopeLabel(itemScope: SearchScope): string {
  if (itemScope === 'entities') return t('palette.scope_entities')
  if (itemScope === 'classes') return t('palette.scope_classes')
  if (itemScope === 'properties') return t('palette.scope_properties')
  if (itemScope === 'individuals') return t('palette.scope_individuals')
  if (itemScope === 'comments') return t('palette.scope_comments')
  if (itemScope === 'merge_requests') return t('palette.scope_merge_requests')
  if (itemScope === 'commits') return t('palette.scope_commits')
  if (itemScope === 'projects') return t('palette.scope_projects')
  if (itemScope === 'commands') return t('palette.scope_commands')
  return t('palette.scope_all')
}

function resultTypeLabel(type: CommandItem['type']): string {
  if (type === 'command') return t('palette.type_command')
  if (type === 'merge_request') return t('palette.type_merge_request')
  if (type === 'commit') return t('palette.type_commit')
  if (type === 'project') return t('palette.type_project')
  if (type === 'group') return t('nav.groups')
  if (type === 'comment') return t('palette.type_comment')
  return t('palette.type_entity')
}

function resultIcon(type: CommandItem['type']) {
  if (type === 'command') return Terminal
  if (type === 'merge_request') return GitMerge
  if (type === 'commit') return GitCommit
  if (type === 'project') return GitBranch
  if (type === 'group') return Layers
  if (type === 'comment') return Activity
  if (type === 'class' || type === 'property' || type === 'individual') return FileCode2
  return Sparkles
}
</script>

<style scoped>
.command-palette__overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal);
  background: var(--overlay-scrim);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 10vh var(--space-4) var(--space-4);
}

.command-palette {
  width: min(720px, 100%);
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  background: var(--card);
  color: var(--foreground);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-xl);
  overflow: hidden;
}

.command-palette__search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--background);
}

.command-palette__input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  outline: none;
}

.command-palette__search:focus-within {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.command-palette__shortcut {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs, 10px);
  color: var(--text-muted);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  padding: 1px 5px;
}

.command-palette__scopes {
  display: flex;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.command-palette__scope {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.command-palette__scope--active {
  border-color: var(--primary-border);
  background: var(--surface-raised);
  color: var(--primary-text);
}

.command-palette__scope:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.command-palette__state {
  margin: 0;
  padding: var(--space-3);
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.command-palette__state--error {
  color: var(--destructive-text);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
}

.command-palette__retry {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.command-palette__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.command-palette__list {
  margin: 0;
  padding: 0;
  list-style: none;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.command-palette__option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.command-palette__option--active,
.command-palette__option:hover {
  background: var(--surface-hover);
}

.command-palette__option-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.command-palette__option-label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
}

.command-palette__option-subtitle {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.command-palette__option-iri {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs, 10px);
  color: var(--text-secondary);
  overflow-wrap: anywhere;
}

.command-palette__option-type {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  white-space: nowrap;
}
</style>
