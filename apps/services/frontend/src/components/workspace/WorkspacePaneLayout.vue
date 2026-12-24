<!-- @hlv:artifact code-frontend implements spec-gui-workspace-001 -->
<!-- @ctx: Three-pane Lattice workspace layout — tree / center / inspector with responsive drawers -->
<template>
  <div class="pane-layout">
    <aside v-if="$slots.leading" class="pane-layout__leading" :aria-label="leadingLabel">
      <slot name="leading" />
    </aside>
    <div v-if="$slots.center" class="pane-layout__center">
      <slot name="center" />
    </div>
    <aside v-if="$slots.trailing" class="pane-layout__trailing" :aria-label="trailingLabel">
      <slot name="trailing" />
    </aside>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    leadingLabel?: string
    trailingLabel?: string
  }>(),
  {
    leadingLabel: 'Tree',
    trailingLabel: 'Inspector'
  }
)
</script>

<style scoped>
.pane-layout {
  display: flex;
  flex: 1;
  min-height: 0;
  min-width: 0;
  background: var(--background);
}
.pane-layout__leading {
  width: var(--workspace-tree-width);
  flex-shrink: 0;
  border-right: 1px solid var(--border-subtle);
  background: var(--card);
  overflow-y: auto;
  min-height: 0;
}
.pane-layout__center {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.pane-layout__trailing {
  width: var(--workspace-inspector-width);
  flex-shrink: 0;
  border-left: 1px solid var(--border-subtle);
  background: var(--card);
  overflow-y: auto;
  min-height: 0;
}
@media (max-width: 1023px) {
  .pane-layout {
    position: relative;
  }
  .pane-layout__leading,
  .pane-layout__trailing {
    position: absolute;
    top: 0;
    bottom: 0;
    z-index: var(--z-overlay);
    width: min(var(--workspace-tree-width), 86vw);
    box-shadow: var(--shadow-xl);
  }
  .pane-layout__leading { left: 0; }
  .pane-layout__trailing { right: 0; }
}
</style>
