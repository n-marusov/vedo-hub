<!-- @ctx: 404 Not Found page per GUI-OW-001 error GUI_ROUTE_NOT_FOUND -->
<template>
  <div class="not-found-page" role="main" aria-labelledby="nf-title">
    <BrandLogo :size="40" />
    <h1 id="nf-title" class="nf-code">404</h1>
    <p class="nf-message">{{ t('not_found.message') }}</p>
    <PrimaryButton size="lg" :aria-label="t('not_found.go_dashboard')" :data-tooltip="t('ui_tooltips.not_found_home')" @click="goHome">{{ t('not_found.go_dashboard') }}</PrimaryButton>
  </div>
</template>

<script setup lang="ts">
import BrandLogo from '@/components/brand/BrandLogo.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const router = useRouter()

function goHome(): void {
  router.push({ name: 'dashboard-home' })
}
</script>

<style scoped>
.not-found-page {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-4);
  min-height: 60vh;
  padding: var(--space-6);
  text-align: center;
  background: var(--background);
}

.nf-code {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: 72px;
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.04em;
  line-height: 1;
  color: var(--primary-text);
}

.nf-message {
  margin: 0;
  max-width: 48ch;
  font-size: var(--font-size-lg);
  color: var(--text-secondary);
}
</style>
