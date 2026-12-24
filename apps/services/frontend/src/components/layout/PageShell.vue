<!-- @ctx: Shared page shell — Dashboard paddings, gap and width scale for every page -->
<template>
  <div class="page-shell" :class="`page-shell--${width}`">
    <slot />
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    width?: 'full' | 'wide' | 'default' | 'narrow' | 'form'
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

.page-shell--default,
.page-shell--narrow,
.page-shell--form {
  margin-inline: 0;
}

.page-shell--default {
  max-width: 1120px;
}

.page-shell--narrow {
  max-width: 900px;
}

.page-shell--form {
  max-width: 760px;
}
</style>
