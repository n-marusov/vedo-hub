<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Theme-aware VEDO Core brand mark — vector, transparent background, no dark tile on light surfaces -->
<template>
  <svg
    class="brand-logo"
    :class="`brand-logo--${variant}`"
    :width="size"
    :height="size"
    viewBox="0 0 32 32"
    fill="none"
    :role="decorative ? undefined : 'img'"
    :aria-label="decorative ? undefined : 'VEDO Core'"
    :aria-hidden="decorative ? 'true' : undefined"
    focusable="false"
  >
    <path
      d="M16 3.5 27 10v12L16 28.5 5 22V10L16 3.5Z"
      :stroke="palette.frame"
      stroke-width="2.2"
      stroke-linejoin="round"
    />
    <path
      d="M10.5 11.5 16 19l5.5-7.5"
      :stroke="palette.accent"
      stroke-width="2.4"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <circle cx="16" cy="19" r="2" :fill="palette.frame" />
    <circle cx="10.5" cy="11.5" r="1.6" :fill="palette.accent" />
    <circle cx="21.5" cy="11.5" r="1.6" :fill="palette.accent" />
  </svg>
</template>

<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    size?: number
    variant?: 'auto' | 'dark' | 'light'
    decorative?: boolean
  }>(),
  {
    size: 32,
    variant: 'auto',
    decorative: false
  }
)

const palette = computed(() => {
  if (props.variant === 'dark') {
    return {
      frame: 'var(--brand-mark-on-dark-frame)',
      accent: 'var(--brand-mark-on-dark-accent)'
    }
  }
  if (props.variant === 'light') {
    return {
      frame: 'var(--brand-mark-on-light-frame)',
      accent: 'var(--brand-mark-on-light-accent)'
    }
  }
  return { frame: 'var(--primary-text)', accent: 'var(--graph-individual)' }
})
</script>

<style scoped>
.brand-logo {
	display: block;
	flex-shrink: 0;
	background: transparent;
}
</style>
