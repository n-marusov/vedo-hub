<!-- OntologyMetadata.vue -->
<template>
  <div class="ontology-metadata" role="region" :aria-label="t('ontology_metadata.label')">
    <h3 class="ontology-metadata__title">{{ t('merge_requests.metadata_title') }}</h3>
    <dl class="ontology-metadata__list">
      <div v-for="(value, key) in metadata" :key="key" class="ontology-metadata__item">
        <dt>{{ formatKey(key) }}</dt>
        <dd>{{ value }}</dd>
      </div>
    </dl>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

const { t } = useI18n()

defineProps<{ metadata: Record<string, string> }>()

function formatKey(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}
</script>

<style scoped>
.ontology-metadata { padding: var(--space-4); }
.ontology-metadata__title { font-size: var(--font-size-sm); font-weight: var(--font-weight-semibold); margin-bottom: var(--space-3); }
.ontology-metadata__list { display: flex; flex-direction: column; gap: var(--space-2); }
.ontology-metadata__item dt { font-size: var(--font-size-xs); color: var(--text-muted); }
.ontology-metadata__item dd { font-size: var(--font-size-sm); }
</style>
