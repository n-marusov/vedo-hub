<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism OntologyToolbar — branch switcher, AI import trigger and commit action only -->
<template>
  <div class="ontology-toolbar" role="toolbar" :aria-label="t('ontology_workspace.toolbar_label')">
    <div class="ontology-toolbar__left">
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
        :data-tooltip="isReadOnly ? t('editor_tooltips.readonly_action') : t('editor_tooltips.ai_import')"
        @click="$emit('toggleAi')"
      >
        <Zap :size="14" aria-hidden="true" />
        {{ t('ontology_workspace.ai_import') }}
      </GhostButton>

      <GhostButton
        size="sm"
        data-testid="workspace-commit"
        :disabled="isReadOnly"
        :title="isReadOnly ? t('ontology_workspace.readonly_disabled') : t('ontology_workspace.commit_changes')"
        :data-tooltip="isReadOnly ? t('editor_tooltips.readonly_action') : t('editor_tooltips.commit')"
        @click="$emit('commit')"
      >
        {{ t('ontology_workspace.commit') }}
      </GhostButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { RefInfo } from '@/api/versioning'
import RevisionContextSwitcher from '@/components/organisms/RevisionContextSwitcher.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import { useI18n } from '@/composables/useI18n'
import type { RefType } from '@/composables/useVersionContext'
import { Zap } from '@lucide/vue'
import { ref } from 'vue'

withDefaults(
  defineProps<{
    refs: RefInfo[]
    currentRef: string | null
    refType?: RefType
    workingBranch: string | null
    dirty?: boolean
    isReadOnly?: boolean
    aiOpen?: boolean
    refsLoading?: boolean
    refsError?: string | null
  }>(),
  {
    refType: 'branch',
    dirty: false,
    isReadOnly: false,
    aiOpen: false,
    refsLoading: false,
    refsError: null
  }
)

defineEmits<{
  selectRef: [payload: { ref: RefInfo; force: boolean }]
  returnToBranch: []
  commit: []
  toggleAi: []
}>()

const { t } = useI18n()

const aiTriggerRef = ref<{ focus: () => void } | null>(null)

function focusAiTrigger(): void {
  aiTriggerRef.value?.focus()
}

defineExpose({
  focusAiTrigger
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
