<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared toolbar primitive for list/filter/action rows -->
<template>
  <div class="toolbar" role="toolbar" :aria-label="label">
    <div v-if="$slots.leading" class="toolbar__group"><slot name="leading" /></div>
    <div class="toolbar__group toolbar__group--grow"><slot /></div>
    <div v-if="$slots.trailing" class="toolbar__group"><slot name="trailing" /></div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ label?: string }>();
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  width: 100%;
  min-height: 44px;
  padding: var(--space-1) 0;
}
.toolbar__group {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.toolbar__group--grow {
  flex: 1;
  min-width: 0;
}
</style>
