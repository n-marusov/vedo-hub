<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism PropertyPanel — tabbed entity properties, relations, and history -->
<template>
  <div class="property-inspector" role="complementary" :aria-label="t('property_panel.label')">
    <div v-if="!entity" class="property-panel__empty">
      <p>{{ t('property_panel.empty') }}</p>
    </div>

    <template v-else>
      <div class="property-panel__header">
        <h3 class="property-panel__title">{{ entity.label }}</h3>
        <Badge :text="entityTypeLabel(entity.type, t)" variant="info" />
        <Badge v-if="readonly" :text="t('property_panel.readonly')" variant="warning" />
      </div>

      <div class="property-panel__tabs" role="tablist" :aria-label="t('property_panel.tabs_label')">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          class="property-panel__tab"
          :class="{ 'property-panel__tab--active': activeTab === tab.id }"
          type="button"
          role="tab"
          :aria-selected="activeTab === tab.id"
          :data-testid="`property-panel-tab-${tab.id}`"
          @click="activeTab = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <div v-if="activeTab === 'general'" class="property-panel__section">
        <dl class="property-panel__list">
          <div class="property-panel__item">
            <dt>{{ t('property_panel.id') }}</dt>
            <dd class="property-panel__value">{{ entity.id }}</dd>
          </div>
          <div class="property-panel__item">
            <dt>{{ t('property_panel.type') }}</dt>
            <dd class="property-panel__value">{{ entityTypeLabel(entity.type, t) }}</dd>
          </div>
          <div v-if="entity.description" class="property-panel__item">
            <dt>{{ t('property_panel.description') }}</dt>
            <dd class="property-panel__value">{{ entity.description }}</dd>
          </div>
        </dl>
      </div>

      <div v-else-if="activeTab === 'properties'" class="property-panel__section">
        <p v-if="!entity.properties?.length" class="property-panel__muted">{{ t('property_panel.no_properties') }}</p>
        <table v-else class="property-panel__table">
          <thead>
            <tr>
              <th scope="col">{{ t('property_panel.name') }}</th>
              <th scope="col">{{ t('property_panel.type') }}</th>
              <th scope="col">{{ t('property_panel.value') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="prop in entity.properties" :key="prop.name">
              <td>{{ prop.name }}</td>
              <td>{{ prop.type }}</td>
              <td>{{ prop.value }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else-if="activeTab === 'relations'" class="property-panel__section">
        <p v-if="!entity.relations?.length" class="property-panel__muted">{{ t('property_panel.no_relations') }}</p>
        <ul v-else class="property-panel__relations">
          <li v-for="rel in entity.relations" :key="rel.target">
            {{ rel.type }} → {{ rel.target }}
          </li>
        </ul>
      </div>

      <div v-else class="property-panel__section">
        <EntityHistoryPanel
          v-if="ontologyId"
          :ontology-id="ontologyId"
          :entity-id="entity.id"
          :entity-label="entity.label"
          :entity-iri="entity.id"
          :current-ref="currentRef"
          :embedded="true"
          :tab="activeTab === 'blame' ? 'blame' : 'history'"
        />
        <p v-else class="property-panel__muted">{{ t('entity_history.unavailable') }}</p>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import EntityHistoryPanel from '@/components/organisms/EntityHistoryPanel.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import { useI18n } from '@/composables/useI18n'
import { entityTypeLabel } from '@/utils/presentation'
import { computed, ref } from 'vue'

interface EntityProperty {
  name: string
  type: string
  value: string
}

interface EntityRelation {
  type: string
  target: string
}

interface Entity {
  id: string
  label: string
  type: string
  description?: string
  properties?: EntityProperty[]
  relations?: EntityRelation[]
}

withDefaults(
  defineProps<{
    entity?: Entity | null
    readonly?: boolean
    ontologyId?: string
    currentRef?: string | null
  }>(),
  { readonly: false, ontologyId: '', currentRef: null }
)

const { t } = useI18n()
const activeTab = ref<'general' | 'properties' | 'relations' | 'history' | 'blame'>('general')

const tabs = computed(() => [
  { id: 'general' as const, label: t('property_panel.tab_general') },
  { id: 'properties' as const, label: t('property_panel.tab_properties') },
  { id: 'relations' as const, label: t('property_panel.tab_relations') },
  { id: 'history' as const, label: t('property_panel.tab_history') },
  { id: 'blame' as const, label: t('property_panel.tab_blame') }
])
</script>

<style scoped>
.property-inspector {
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: transparent;
}

.property-panel__empty {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  color: var(--text-muted);
  font-size: var(--font-size-sm);
}

.property-panel__header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4);
  border-bottom: 1px solid var(--border-default);
}

.property-panel__title {
  flex: 1;
  font-size: var(--font-size-lg);
  font-weight: var(--font-weight-semibold);
}

.property-panel__tabs {
  display: flex;
  gap: 2px;
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  flex-wrap: nowrap;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.property-panel__tab {
  flex: 0 0 auto;
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  white-space: nowrap;
  cursor: pointer;
}

.property-panel__tab--active {
  border-color: var(--primary-border);
  background: var(--surface-raised);
  color: var(--primary-text);
}

.property-panel__tab:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.property-panel__section {
  padding: var(--space-4);
  border-bottom: 1px solid var(--border-default);
}

.property-panel__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.property-panel__item dt {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.property-panel__value {
  font-size: var(--font-size-sm);
  word-break: break-all;
}

.property-panel__muted {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.property-panel__table {
  font-size: var(--font-size-sm);
}

.property-panel__table th,
.property-panel__table td {
  padding: var(--space-1) var(--space-2);
  text-align: left;
  border-bottom: 1px solid var(--border-default);
}

.property-panel__relations {
  font-size: var(--font-size-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
</style>
