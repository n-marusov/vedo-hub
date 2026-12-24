<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit Spacer component — flexible spacing utility -->
<template>
  <div :class="['spacer', `spacer--${size}`]" :style="customStyle" />
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  custom?: string
}>()

const customStyle = computed(() => {
  if (props.custom) return { height: props.custom }
  return {}
})
</script>

<style scoped>
.spacer { width: 100%; }
.spacer--xs { height: var(--space-1); }
.spacer--sm { height: var(--space-2); }
.spacer--md { height: var(--space-4); }
.spacer--lg { height: var(--space-8); }
.spacer--xl { height: var(--space-16); }
</style>
