<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: UI-Kit LinkButton — navigation link styled with shared Lattice button tokens -->
<template>
  <RouterLink
    :to="to"
    :class="[variant === 'primary' ? 'ui-btn-primary' : 'ui-btn-secondary']"
  >
    <slot />
  </RouterLink>
</template>

<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
import { RouterLink } from 'vue-router'

withDefaults(
  defineProps<{
    to: RouteLocationRaw
    variant?: 'primary' | 'ghost'
  }>(),
  { variant: 'ghost' }
)
</script>
