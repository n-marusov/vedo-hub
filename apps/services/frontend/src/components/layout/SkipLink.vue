<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Skip link to main content for keyboard users -->
<template>
  <a class="skip-link" href="#main-content" :data-tooltip="t('ui_tooltips.skip_link')">{{ t('a11y.skip_to_content') }}</a>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

const { t } = useI18n()
</script>

<style scoped>
.skip-link {
  position: fixed;
  top: var(--space-2);
  left: var(--space-2);
  z-index: var(--z-toast);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  transform: translateY(-200%);
  transition: transform var(--transition-fast);
}
.skip-link:focus-visible {
  transform: translateY(0);
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
