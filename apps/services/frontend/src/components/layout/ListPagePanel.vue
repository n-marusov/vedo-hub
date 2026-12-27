<!-- @hlv:artifact code-frontend implements spec-ux-theme-001 -->
<template>
  <Panel class="ui-list-panel" flush :aria-label="ariaLabel" :data-testid="testid">
    <div v-if="$slots.tabs" class="ui-list-tabs" role="tablist" :aria-label="tabsLabel">
      <slot name="tabs" />
    </div>
    <div v-if="$slots.toolbar && showToolbar !== false" class="ui-list-toolbar">
      <slot name="toolbar" />
    </div>
    <div
      class="ui-list-body"
      :id="bodyId"
      :role="bodyRole"
      :aria-labelledby="bodyAriaLabelledby"
    >
      <slot />
    </div>
  </Panel>
</template>

<script setup lang="ts">
import Panel from '@/components/ui-kit/Panel.vue'

withDefaults(
  defineProps<{
    ariaLabel?: string
    tabsLabel?: string
    testid?: string
    showToolbar?: boolean
    bodyId?: string
    bodyRole?: string
    bodyAriaLabelledby?: string
  }>(),
  { showToolbar: true }
)
</script>
