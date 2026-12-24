<!-- @ctx: Shared page shell — Dashboard paddings, gap and width scale for every page -->
<template>
  <div class="page-shell" :class="`page-shell--${width}`">
    <slot />
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    width?: 'full' | 'wide' | 'narrow'
  }>(),
  { width: 'full' }
)
</script>

<style scoped>
.page-shell {
  width: 100%;
  min-width: 0;
  max-width: 1360px;
  margin-inline: auto;
  padding: clamp(20px, 2.6vw, 32px);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.page-shell--narrow {
  max-width: 900px;
  margin-inline: 0;
}
</style>
