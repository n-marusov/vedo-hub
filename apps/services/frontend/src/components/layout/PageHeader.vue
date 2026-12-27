<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Shared page header with unified breadcrumbs, title, subtitle and actions slot -->
<template>
  <header class="page-header">
    <div class="page-header__text">
      <Breadcrumbs
        v-if="breadcrumbs?.length"
        :items="breadcrumbs"
        class="page-header__crumbs"
      />
      <p v-if="eyebrow" class="page-header__eyebrow">{{ eyebrow }}</p>
      <div class="page-header__title-row">
        <h1 :id="titleId" :class="['page-header__title', titleClass]">
          <component
            :is="icon"
            v-if="icon"
            :size="22"
            class="page-header__title-icon"
            aria-hidden="true"
          />
          <span>{{ title }}</span>
        </h1>
        <InfoHint v-if="hint" :text="hint" />
      </div>
      <p v-if="subtitle" class="page-header__subtitle">{{ subtitle }}</p>
    </div>
    <div v-if="$slots.actions" class="page-header__actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
import Breadcrumbs, { type BreadcrumbItem } from '@/components/ui-kit/Breadcrumbs.vue'
import InfoHint from '@/components/ui-kit/InfoHint.vue'
import type { Component } from 'vue'

defineProps<{
  title: string
  titleId?: string
  subtitle?: string
  hint?: string
  eyebrow?: string
  titleClass?: string
  icon?: Component
  breadcrumbs?: BreadcrumbItem[]
}>()
</script>

<style scoped>
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  flex-wrap: wrap;
  min-width: 0;
}

.page-header__text {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.page-header__eyebrow {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-3xs);
  font-weight: var(--font-weight-semibold);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--primary-text);
}

.page-header__title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
}

.page-header__title {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--text-primary);
}

.page-header__title-icon {
  flex-shrink: 0;
  color: var(--primary-text);
}

.page-header__subtitle {
  margin: 0;
  max-width: 72ch;
  font-family: var(--font-family-sans);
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
