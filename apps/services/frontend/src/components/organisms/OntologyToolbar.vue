<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism OntologyToolbar — revision switcher + save/commit/publish/fullscreen/AI actions with overflow menu -->
<template>
  <div class="ontology-toolbar" role="toolbar" :aria-label="t('ontology_workspace.toolbar_label')">
    <div class="ontology-toolbar__left">
      <FolderTree :size="18" class="ontology-toolbar__icon" aria-hidden="true" />
      <LinkButton
        class="ontology-toolbar__overview"
        :to="`/project/${ontologyId}/overview`"
        data-testid="workspace-overview-link"
      >
        {{ t('ontology_workspace.overview') }}
      </LinkButton>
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
      <GhostButton
        ref="aiTriggerRef"
        size="sm"
        :class="{ 'ui-btn-active': aiOpen }"
        data-testid="workspace-ai-import"
        :aria-expanded="aiOpen ? 'true' : 'false'"
        aria-controls="workspace-ai-panel"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.ai_import')"
        @click="$emit('toggleAi')"
      >
        <Zap :size="14" aria-hidden="true" />
        {{ t('ontology_workspace.ai_import') }}
      </GhostButton>

      <IconButton
        ref="fullscreenToggleRef"
        size="sm"
        data-testid="workspace-fullscreen-toggle"
        :pressed="fullscreen"
        :label="fullscreen ? t('ontology_workspace.exit_fullscreen') : t('ontology_workspace.enter_fullscreen')"
        :title="fullscreen ? t('ontology_workspace.exit_fullscreen') : t('ontology_workspace.enter_fullscreen')"
        @click="$emit('toggleFullscreen')"
      >
        <Minimize2 v-if="fullscreen" :size="16" aria-hidden="true" />
        <Maximize2 v-else :size="16" aria-hidden="true" />
      </IconButton>

      <GhostButton
        size="sm"
        class="ontology-toolbar__inline-secondary"
        data-testid="workspace-publish"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.publish')"
        @click="$emit('publish')"
      >
        {{ t('ontology_workspace.publish') }}
      </GhostButton>

      <GhostButton
        size="sm"
        class="ontology-toolbar__inline-secondary"
        data-testid="workspace-commit"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.commit_changes')"
        @click="$emit('commit')"
      >
        {{ t('ontology_workspace.commit') }}
      </GhostButton>

      <DropdownMenu
        :items="overflowItems"
        :label="t('ontology_workspace.more_actions')"
        align="end"
        @select="onOverflowSelect"
      >
        <template #trigger="{ attrs }">
          <GhostButton
            size="sm"
            class="ontology-toolbar__overflow-trigger"
            data-testid="workspace-more"
            :aria-label="t('ontology_workspace.more_actions')"
            :title="t('ontology_workspace.more_actions')"
            v-bind="attrs"
          >
            <Ellipsis :size="16" aria-hidden="true" />
          </GhostButton>
        </template>
      </DropdownMenu>

      <PrimaryButton
        size="sm"
        class="toolbar-btn--primary"
        data-testid="workspace-save"
        :loading="saving"
        :disabled="isReadOnly || !dirty || saving"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('common.save')"
        @click="$emit('save')"
      >
        {{ saving ? t('ontology_workspace.saving') : t('common.save') }}
      </PrimaryButton>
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
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import LinkButton from '@/components/ui-kit/LinkButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import type { RefType } from '@/composables/useVersionContext'
import { logUiEvent } from '@/utils/structured-logger'
import { Ellipsis, FolderTree, Maximize2, Minimize2, Zap } from '@lucide/vue'
import { computed, ref } from 'vue'

withDefaults(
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
    fullscreen?: boolean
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
    fullscreen: false,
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
  toggleAi: []
  toggleFullscreen: []
}>()

const { t } = useI18n()

const aiTriggerRef = ref<{ focus: () => void } | null>(null)
const fullscreenToggleRef = ref<{ focus: () => void } | null>(null)

const overflowItems = computed<DropdownMenuEntry[]>(() => [
  {
    id: 'publish',
    label: t('ontology_workspace.publish'),
    testId: 'workspace-more-publish'
  },
  {
    id: 'commit',
    label: t('ontology_workspace.commit'),
    testId: 'workspace-more-commit'
  }
])

function onOverflowSelect(item: DropdownMenuItem): void {
  logUiEvent('workspace.toolbar.overflow', { action: item.id }, 'debug')
  if (item.id === 'publish') emit('publish')
  else if (item.id === 'commit') emit('commit')
}

function focusAiTrigger(): void {
  aiTriggerRef.value?.focus()
}

function focusFullscreenToggle(): void {
  fullscreenToggleRef.value?.focus()
}

defineExpose({
  focusAiTrigger,
  focusFullscreenToggle
})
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
  min-width: 0;
}

.ontology-toolbar__icon {
  flex-shrink: 0;
  color: var(--primary-text);
}

.ontology-toolbar__overview {
  white-space: nowrap;
}

.ontology-toolbar__overflow-trigger {
  display: none;
}

@media (max-width: 1279px) {
  .ontology-toolbar__inline-secondary {
    display: none;
  }

  .ontology-toolbar__overflow-trigger {
    display: inline-flex;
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
}
</style>
