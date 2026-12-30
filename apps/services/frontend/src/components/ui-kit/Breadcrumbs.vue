<!-- @ctx: Shared accessible breadcrumb trail for every page -->
<template>
  <nav class="breadcrumbs" :aria-label="ariaLabel || t('common.breadcrumb')">
    <ol class="breadcrumbs__list">
      <li v-for="(item, index) in items" :key="`${item.label}-${index}`" class="breadcrumbs__item">
        <ChevronRight v-if="index > 0" :size="12" class="breadcrumbs__sep" aria-hidden="true" />
        <RouterLink
          v-if="item.to && index < items.length - 1"
          :to="item.to"
          class="breadcrumbs__link"
          :title="item.label"
          :data-tooltip="t('editor_tooltips.breadcrumb_link', { label: item.label })"
        >
          {{ item.label }}
        </RouterLink>
        <span
          v-else
          class="breadcrumbs__current"
          :aria-current="index === items.length - 1 ? 'page' : undefined"
          :title="item.label"
        >
          {{ item.label }}
        </span>
      </li>
    </ol>
  </nav>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ChevronRight } from '@lucide/vue'
import type { RouteLocationRaw } from 'vue-router'
import { RouterLink } from 'vue-router'

export interface BreadcrumbItem {
  label: string
  to?: string | RouteLocationRaw
}

withDefaults(
  defineProps<{
    items: BreadcrumbItem[]
    ariaLabel?: string
  }>(),
  { ariaLabel: undefined }
)

const { t } = useI18n()
</script>

<style scoped>
.breadcrumbs {
  min-width: 0;
  max-width: 100%;
}

.breadcrumbs__list {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.breadcrumbs__item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-width: 0;
  max-width: 100%;
}

.breadcrumbs__sep {
  flex-shrink: 0;
  color: var(--text-muted);
}

.breadcrumbs__link,
.breadcrumbs__current {
  display: inline-flex;
  align-items: center;
  min-height: 24px;
  max-width: 36ch;
  padding: 0 var(--space-1);
  border-radius: var(--radius-sm);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: 1.4;
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.breadcrumbs__link {
  color: var(--text-secondary);
  transition:
    color var(--transition-fast),
    background-color var(--transition-fast);
}

.breadcrumbs__link:hover {
  color: var(--text-primary);
  background: var(--surface-hover);
  text-decoration: none;
}

.breadcrumbs__current {
  color: var(--text-muted);
  font-weight: var(--font-weight-medium);
}
</style>
