<!-- @hlv:artifact code-frontend implements spec-ux-theme-001 -->
<template>
  <section class="ui-list-panel" :aria-label="ariaLabel" :data-testid="testid">
    <div
      v-if="$slots.tabs"
      class="ui-list-tabs"
      role="tablist"
      :aria-label="tabsLabel"
    >
      <slot name="tabs" />
    </div>
    <div v-if="$slots.toolbar && showToolbar !== false" class="ui-list-toolbar">
      <slot name="toolbar" />
    </div>
    <div class="ui-list-body">
      <slot />
    </div>
  </section>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    ariaLabel?: string
    tabsLabel?: string
    testid?: string
    showToolbar?: boolean
  }>(),
  { showToolbar: true }
)
</script>
