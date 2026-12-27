<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Project-scoped page frame — PageShell layout with PageHeader, breadcrumbs, tabs slot and body -->
<template>
  <PageShell class="project-page" :class="[`project-page--${width}`]" :width="width">
    <PageHeader
      v-if="title"
      class="project-page__header"
      :icon="icon"
      :eyebrow="eyebrow"
      :title="title"
      :title-id="titleId"
      :title-class="titleClass"
      :hint="hint"
      :subtitle="subtitle"
      :breadcrumbs="breadcrumbs"
    >
      <template v-if="$slots.actions" #actions>
        <slot name="actions" />
      </template>
    </PageHeader>
    <Breadcrumbs v-else-if="breadcrumbs?.length" :items="breadcrumbs" />

    <div v-if="$slots.tabs" class="project-page__tabs">
      <slot name="tabs" />
    </div>

    <div class="project-page__body">
      <slot />
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import Breadcrumbs, { type BreadcrumbItem } from '@/components/ui-kit/Breadcrumbs.vue'
import type { Component } from 'vue'

withDefaults(
  defineProps<{
    title?: string
    titleId?: string
    titleClass?: string
    subtitle?: string
    hint?: string
    eyebrow?: string
    icon?: Component
    breadcrumbs?: BreadcrumbItem[]
    width?: 'full' | 'narrow'
  }>(),
  {
    title: undefined,
    titleId: undefined,
    titleClass: undefined,
    subtitle: undefined,
    hint: undefined,
    eyebrow: undefined,
    icon: undefined,
    breadcrumbs: () => [],
    width: 'full'
  }
)
</script>

<style scoped>
.project-page {
  min-width: 0;
}

.project-page__tabs {
  display: flex;
  align-items: center;
  min-width: 0;
}

.project-page__body {
  min-width: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}
</style>
