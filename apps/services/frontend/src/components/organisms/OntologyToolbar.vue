<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism OntologyToolbar — revision switcher + save/commit/publish/create/AI actions -->
<template>
  <div class="ontology-toolbar" role="toolbar" :aria-label="t('ontology_workspace.toolbar_label')">
    <div class="ontology-toolbar__left">
      <FolderTree :size="18" class="ontology-toolbar__icon" aria-hidden="true" />
      <span class="ontology-toolbar__ontology">{{ ontologyName || ontologyId }}</span>
      <span class="ontology-toolbar__separator" aria-hidden="true">·</span>
      <router-link
        class="ontology-toolbar__overview"
        :to="`/project/${ontologyId}/overview`"
        data-testid="workspace-overview-link"
      >
        {{ t('ontology_workspace.overview') }}
      </router-link>
      <RevisionContextSwitcher
        :refs="refs"
        :current-ref="currentRef"
        :ref-type="refType"
        :working-branch="workingBranch"
        :dirty="dirty"
        :is-read-only="isReadOnly"
        :loading="refsLoading"
        :error="refsError"
        @select="$emit('selectRef', $event)"
        @return-to-branch="$emit('returnToBranch')"
      />
    </div>

    <div class="ontology-toolbar__right">
      <DropdownMenu
        :items="createMenuItems"
        :label="t('ontology_workspace.create')"
        align="end"
        @select="onCreateSelect"
      >
        <template #trigger="{ attrs }">
          <button
            class="toolbar-btn toolbar-create-btn"
            type="button"
            data-testid="workspace-create"
            :disabled="isReadOnly"
            :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.create_entity')"
            v-bind="attrs"
          >
            <Plus :size="14" aria-hidden="true" />
            {{ t('ontology_workspace.create') }}
          </button>
        </template>
      </DropdownMenu>

      <button
        :class="['toolbar-btn', { 'toolbar-btn--active': aiOpen }]"
        type="button"
        data-testid="workspace-ai-import"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.ai_import')"
        @click="$emit('toggleAi')"
      >
        <Zap :size="14" aria-hidden="true" />
        {{ t('ontology_workspace.ai_import') }}
      </button>

      <button
        class="toolbar-btn"
        type="button"
        data-testid="workspace-publish"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.publish')"
        @click="$emit('publish')"
      >
        {{ t('ontology_workspace.publish') }}
      </button>

      <button
        class="toolbar-btn"
        type="button"
        data-testid="workspace-commit"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.commit_changes')"
        @click="$emit('commit')"
      >
        {{ t('ontology_workspace.commit') }}
      </button>

      <button
        class="toolbar-btn toolbar-btn--primary"
        type="button"
        data-testid="workspace-save"
        :disabled="isReadOnly || !dirty || saving"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('common.save')"
        @click="$emit('save')"
      >
        <span v-if="saving" class="btn-spinner" aria-hidden="true"></span>
        {{ saving ? t('ontology_workspace.saving') : t('common.save') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RefInfo } from '@/api/versioning'
import RevisionContextSwitcher from '@/components/organisms/RevisionContextSwitcher.vue'
import DropdownMenu, {
  type DropdownMenuEntry,
  type DropdownMenuItem
} from '@/components/ui-kit/DropdownMenu.vue'
import { useI18n } from '@/composables/useI18n'
import type { RefType } from '@/composables/useVersionContext'
import { FolderTree, Plus, Zap } from '@lucide/vue'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    ontologyName?: string
    ontologyId: string
    refs: RefInfo[]
    currentRef: string | null
    refType?: RefType
    workingBranch: string | null
    dirty?: boolean
    isReadOnly?: boolean
    saving?: boolean
    aiOpen?: boolean
    refsLoading?: boolean
    refsError?: string | null
  }>(),
  {
    ontologyName: '',
    refType: 'branch',
    dirty: false,
    isReadOnly: false,
    saving: false,
    aiOpen: false,
    refsLoading: false,
    refsError: null
  }
)

const emit = defineEmits<{
  selectRef: [payload: { ref: RefInfo; force: boolean }]
  returnToBranch: []
  save: []
  commit: []
  publish: []
  createClass: []
  createProperty: []
  createIndividual: []
  toggleAi: []
}>()

const { t } = useI18n()

const createMenuItems = computed<DropdownMenuEntry[]>(() => [
  {
    id: 'create-class',
    label: t('ontology_workspace.create_class'),
    testId: 'workspace-create-class'
  },
  {
    id: 'create-property',
    label: t('ontology_workspace.create_property'),
    testId: 'workspace-create-property'
  },
  {
    id: 'create-individual',
    label: t('ontology_workspace.create_individual'),
    testId: 'workspace-create-individual'
  }
])

function onCreateSelect(item: DropdownMenuItem): void {
  if (item.id === 'create-class') emit('createClass')
  else if (item.id === 'create-property') emit('createProperty')
  else if (item.id === 'create-individual') emit('createIndividual')
}
</script>

<style scoped>
.ontology-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  min-height: var(--toolbar-height);
  padding: var(--space-2) var(--space-4);
  background: var(--surface-secondary);
  border-bottom: 1px solid var(--border-default);
  flex-wrap: wrap;
}

.ontology-toolbar__left,
.ontology-toolbar__right {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.ontology-toolbar__icon {
  flex-shrink: 0;
  color: var(--primary-text);
}

.ontology-toolbar__ontology {
  font-weight: var(--font-weight-semibold);
  font-size: var(--font-size-sm);
  color: var(--foreground);
}

.ontology-toolbar__separator {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

 .ontology-toolbar__overview {
   display: inline-flex;
   align-items: center;
   min-height: var(--target-min-size);
   color: var(--foreground);
   font-size: var(--font-size-xs);
   text-decoration: underline;
   text-underline-offset: 2px;
 }

.ontology-toolbar__overview:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.ontology-toolbar__create {
  position: relative;
}

.toolbar-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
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
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.toolbar-btn:hover:not(:disabled) {
  background: var(--surface-hover);
}

.toolbar-btn:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.toolbar-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.toolbar-btn--primary {
  border-color: var(--primary-border);
  background: var(--primary);
  color: var(--primary-foreground);
}

.toolbar-btn--primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.toolbar-btn--active {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.toolbar-create-dropdown {
  position: absolute;
  top: calc(100% + var(--space-1));
  right: 0;
  z-index: var(--z-dropdown);
  min-width: 190px;
  padding: var(--space-1);
  display: flex;
  flex-direction: column;
  background: var(--card);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
}

.toolbar-create-dropdown button {
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.toolbar-create-dropdown button:hover,
.toolbar-create-dropdown button:focus-visible {
  background: var(--surface-hover);
  outline: none;
}

.btn-spinner {
  width: 12px;
  height: 12px;
  border: 2px solid var(--primary-foreground);
  border-right-color: transparent;
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .btn-spinner {
    animation: none;
  }
}

@media (max-width: 640px) {
  .ontology-toolbar {
    gap: var(--space-2);
    padding: var(--space-2);
  }

  .ontology-toolbar__left,
  .ontology-toolbar__right {
    width: 100%;
    gap: var(--space-1);
  }

  .ontology-toolbar__right {
    justify-content: flex-start;
  }

  .toolbar-btn {
    padding: 0 var(--space-2);
    font-size: var(--font-size-xs);
  }
}
</style>
