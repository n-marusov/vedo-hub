<!-- @ctx: Public ontology view — Lattice read-only published snapshot -->
<template>
  <div class="public-page" role="main" :aria-label="t('public_ontology.page_label')">
    <header class="public-header">
      <div class="public-brand">
        <BrandLogo :size="32" class="public-brand-logo" />
        <h1 class="public-brand-text">{{ t('public_ontology.title') }}</h1>
      </div>
      <span v-if="metadata" class="public-center">{{ metadata.name }}</span>
      <span class="public-readonly" role="status">{{ t('public_ontology.readonly') }}</span>
    </header>

    <div v-if="loading" class="public-loading" aria-busy="true">
      <Skeleton :lines="4" :height="14" :width="70" />
    </div>
    <div v-else-if="error" class="public-error" role="alert">
      <ErrorState
        :title="t('public_ontology.load_failed')"
        :message="error === 'PUBLISHED_ONTOLOGY_NOT_FOUND' ? t('public_ontology.not_found') : t('errors.unknown')"
        :retry-label="t('common.retry')"
        @retry="reload"
      />
    </div>

    <div v-else class="public-main">
      <aside class="public-class card-side" :aria-label="t('graph.classes')">
        <div class="public-tools">
          <Search :size="14" class="muted" aria-hidden="true" />
          <span class="panel-input">{{ t('public_ontology.filter_classes') }}</span>
        </div>
        <button
          v-for="node in classTree"
          :key="node.id"
          type="button"
          :class="['public-tree-row', { 'public-tree-row--active': selectedClassId === node.id }]"
          :aria-pressed="selectedClassId === node.id"
          @click="selectClass(node.id)"
        >
          <ChevronDown :size="12" aria-hidden="true" />
          <Folder :size="14" aria-hidden="true" />
          <span>{{ node.label }}</span>
        </button>
        <div v-if="classTree.length === 0" class="public-tree-row muted" role="status" data-testid="public-classes-empty">
          {{ t('public_ontology.no_classes') }}
        </div>
      </aside>

      <section class="public-graph card-side" :aria-label="t('graph.graph_label')">
        <div class="graph-head">
          <span class="col-ind">{{ t('public_ontology.col_individual') }}</span>
          <span class="col-prop">{{ t('public_ontology.col_property') }}</span>
          <span class="col-val">{{ t('public_ontology.col_value') }}</span>
        </div>
        <div class="public-empty" v-if="metadata">{{ t('public_ontology.published_summary', { classes: String(metadata.classCount), properties: String(metadata.propertyCount), individuals: String(metadata.individualCount) }) }}</div>
      </section>

      <aside class="public-props card-side" :aria-label="t('graph.properties')">
        <h2 class="prop-title">{{ t('public_ontology.properties') }}</h2>
        <div v-for="prop in properties" :key="prop.id" class="prop-row">
          <span>{{ prop.label }}</span>
          <span class="muted">{{ prop.propertyType }}</span>
        </div>
        <div v-if="properties.length === 0" class="muted prop-row" role="status" data-testid="public-properties-empty">
          {{ t('public_ontology.no_properties') }}
        </div>
      </aside>
    </div>

    <footer v-if="!loading && !error && metadata" class="public-banner" role="note">
      <Globe :size="14" class="muted" aria-hidden="true" />
      <span>{{ t('public_ontology.snapshot_banner') }}</span>
    </footer>
  </div>
</template>

<script setup lang="ts">
import BrandLogo from '@/components/brand/BrandLogo.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { usePublicOntology } from '@/composables/usePublicOntology'
import { logUiEvent } from '@/utils/structured-logger'
import { ChevronDown, Folder, Globe, Search } from '@lucide/vue'
import { watch } from 'vue'
import { useRoute } from 'vue-router'

const { t } = useI18n()
const route = useRoute()
const slug = (route.params.id as string) || 'default'
const { metadata, classTree, properties, loading, error, selectedClassId, selectClass, reload } =
  usePublicOntology(slug)

watch(error, (value) => {
  if (value) {
    logUiEvent('public_ontology.load.failed', { errorKind: 'public' }, 'error')
  }
})
</script>

<style scoped>
.public-page {
  min-height: 100vh;
  background: var(--background);
  color: var(--foreground);
  display: flex;
  flex-direction: column;
}

.public-loading,
.public-error {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-6);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--muted-foreground);
}

.public-empty {
  padding: var(--space-4);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.public-header {
  height: var(--header-height);
  border-bottom: 1px solid var(--border-subtle);
  background: var(--card);
  padding: 0 var(--space-6);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.public-brand {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.public-brand-logo {
  flex-shrink: 0;
}

.public-brand-text {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  white-space: nowrap;
}

.public-center {
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.public-readonly {
  border-radius: var(--radius-full);
  border: 1px solid var(--border-subtle);
  padding: var(--space-1) var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  white-space: nowrap;
}

.public-main {
  flex: 1;
  display: flex;
  min-height: 0;
}

.card-side { background: var(--card); }

.public-class {
  width: var(--workspace-tree-width);
  flex-shrink: 0;
  border-right: 1px solid var(--border-subtle);
  padding: var(--space-2);
  overflow-y: auto;
}

.public-tools {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}

.panel-input {
  flex: 1;
  min-height: var(--control-height-sm);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-secondary);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.public-tree-row {
  width: 100%;
  border-radius: var(--radius-md);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.public-tree-row:hover {
  background: var(--surface-hover);
}

.public-tree-row:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: -2px;
}

.public-tree-row--active {
  background: var(--primary-muted);
  border: 1px solid var(--primary-border);
  color: var(--primary-text);
  font-weight: var(--font-weight-semibold);
}

.public-graph {
  flex: 1;
  min-width: 0;
  border-right: 1px solid var(--border-subtle);
}

.graph-head,
.graph-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-family-sans);
}

.graph-head {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
  text-transform: uppercase;
  letter-spacing: 0.05em;
  border-bottom: 1px solid var(--border-subtle);
}

.col-ind { width: 220px; }
.col-prop { width: 240px; }
.col-val { flex: 1; }

.public-props {
  width: var(--workspace-inspector-width);
  flex-shrink: 0;
  border-left: 1px solid var(--border-subtle);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  overflow-y: auto;
}

.prop-title {
  margin: 0 0 var(--space-1);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.prop-row {
  border-radius: var(--radius-sm);
  border: 1px solid var(--border-subtle);
  padding: var(--space-2) var(--space-3);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}

.public-banner {
  border-top: 1px solid var(--border-subtle);
  background: var(--surface-tertiary);
  padding: var(--space-2) var(--space-4);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
}

.muted { color: var(--text-muted); }

@media (max-width: 1279px) {
  .public-props { display: none; }
}

@media (max-width: 1023px) {
  .public-class { display: none; }
  .public-header { padding: 0 var(--space-3); }
  .public-center { display: none; }
}
</style>
