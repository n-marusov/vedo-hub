<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared page header with breadcrumbs, title, and actions slot -->
<template>
  <header class="page-header">
    <div class="page-header__text">
      <nav v-if="breadcrumbs?.length" class="page-header__crumbs" :aria-label="t('common.breadcrumb')">
        <ol class="page-header__list">
          <li
            v-for="(crumb, index) in breadcrumbs"
            :key="`${crumb.label}-${index}`"
            class="page-header__item"
          >
            <span v-if="index > 0" class="page-header__sep" aria-hidden="true">/</span>
            <RouterLink v-if="crumb.to" :to="crumb.to" class="page-header__crumb">
              {{ crumb.label }}
            </RouterLink>
            <span v-else class="page-header__crumb page-header__crumb--current" aria-current="page">
              {{ crumb.label }}
            </span>
          </li>
        </ol>
      </nav>
      <h1 class="page-header__title">{{ title }}</h1>
      <p v-if="subtitle" class="page-header__subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="page-header__actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { RouterLink } from 'vue-router'

defineProps<{
  title: string
  subtitle?: string
  breadcrumbs?: Array<{ label: string; to?: string }>
}>()

const { t } = useI18n()
</script>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  padding: var(--space-2) 0 var(--space-6);
}
.page-header__text {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  min-width: 0;
}
.page-header__crumbs {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
.page-header__list {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}
.page-header__item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}
.page-header__sep {
  color: var(--text-muted);
}
.page-header__crumb {
  color: var(--text-secondary);
}
.page-header__crumb:hover {
  color: var(--primary-text);
}
.page-header__crumb--current {
  color: var(--text-muted);
}
.page-header__title {
  margin: 0;
  font-size: clamp(24px, 2.4vw, 30px);
  font-weight: var(--font-weight-bold);
  letter-spacing: -0.03em;
  line-height: 1.15;
  color: var(--text-primary);
}
.page-header__subtitle {
  margin: 0;
  max-width: 72ch;
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}
.page-header__actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
</style>
