<template>
  <div class="page">
    <h1 class="page-title">{{ t('nav.commits') }}</h1>
    <p class="page-empty">{{ t('commits.no_commits') }}</p>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

const { t } = useI18n()
</script>

<style scoped>
.page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.page-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
}

.page-empty {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
}

@media (max-width: 768px) {
  .page { padding: var(--space-4); }
}
</style>
