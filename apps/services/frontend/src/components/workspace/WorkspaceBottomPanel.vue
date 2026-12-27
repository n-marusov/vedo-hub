<!-- @hlv:artifact code-frontend implements spec-gui-workspace-001 -->
<!-- @ctx: Workspace bottom panel with Details / Validation / History / SPARQL tabs -->
<template>
  <section class="bottom-panel" :aria-label="label">
    <Tab
      :model-value="modelValue"
      :tabs="tabs"
      :label="label"
      @update:model-value="$emit('update:modelValue', $event)"
    />
    <div class="bottom-panel__body">
      <slot :active="modelValue" />
    </div>
  </section>
</template>

<script setup lang="ts">
import Tab from '@/components/ui-kit/Tab.vue'

export interface WorkspaceBottomTab {
  value: string
  label: string
  disabled?: boolean
}

withDefaults(
  defineProps<{
    modelValue: string
    tabs: WorkspaceBottomTab[]
    label?: string
  }>(),
  { label: 'Ontology editor panel' }
)

defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<style scoped>
.bottom-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  height: var(--workspace-bottom-height);
  border-top: 1px solid var(--border-subtle);
  background: var(--card);
}
.bottom-panel__body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}
</style>
