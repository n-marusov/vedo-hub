<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism PropertyPanel — tabbed entity properties, inline edit/delete, annotations, individual values -->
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

      <div v-if="!readonly" class="property-panel__actions">
        <GhostButton size="sm" data-testid="organism-property-panel-edit" :data-tooltip="t('editor_tooltips.property_edit')" @click="startEdit">
          {{ t('property_panel.edit') }}
        </GhostButton>
        <GhostButton
          size="sm"
          variant="danger"
          data-testid="organism-property-panel-delete"
          :data-tooltip="t('editor_tooltips.property_delete')"
          @click="deleteConfirmOpen = true"
        >
          {{ t('property_panel.delete') }}
        </GhostButton>
        <GhostButton
          size="sm"
          data-testid="organism-property-panel-add-annotation"
          :data-tooltip="t('editor_tooltips.property_add_annotation')"
          @click="$emit('annotate')"
        >
          {{ t('property_panel.add_annotation') }}
        </GhostButton>
        <GhostButton
          v-if="entity.type === 'class'"
          size="sm"
          data-testid="workspace-create-property"
          :data-tooltip="t('editor_tooltips.property_create')"
          @click="$emit('create-property')"
        >
          <Plus :size="14" aria-hidden="true" />
          {{ t('ontology_workspace.create_property') }}
        </GhostButton>
      </div>

      <div class="property-panel__tabs">
        <Tab
          :model-value="activeTab"
          :tabs="tabs"
          :label="t('property_panel.tabs_label')"
          @update:model-value="onTabChange"
        />
      </div>

      <div v-if="activeTab === 'general'" class="property-panel__section">
        <div v-if="editing" class="property-panel__edit">
          <label class="property-panel__field">
            <span>{{ t('property_panel.edit_label') }}</span>
            <input
              v-model="editLabel"
              class="ui-input"
              type="text"
              data-testid="organism-property-panel-label-input"
              :data-tooltip="t('editor_tooltips.property_edit_label')"
              :disabled="readonly"
              @keyup.enter="submitEdit"
            />
          </label>
          <label class="property-panel__field">
            <span>{{ t('property_panel.edit_description') }}</span>
            <textarea
              v-model="editDescription"
              class="ui-textarea"
              rows="2"
              data-testid="organism-property-panel-description-input"
              :data-tooltip="t('editor_tooltips.property_edit_description')"
            />
          </label>
          <p
            v-if="validationError"
            class="property-panel__error"
            role="alert"
            data-testid="organism-property-panel-validation"
          >
            {{ validationError }}
          </p>
          <div class="property-panel__edit-actions">
            <PrimaryButton size="sm" data-testid="organism-property-panel-save" :data-tooltip="t('editor_tooltips.property_save')" @click="submitEdit">
              {{ t('property_panel.save') }}
            </PrimaryButton>
            <GhostButton size="sm" data-testid="organism-property-panel-cancel" :data-tooltip="t('editor_tooltips.property_cancel')" @click="cancelEdit">
              {{ t('property_panel.cancel') }}
            </GhostButton>
          </div>
        </div>
        <dl v-else class="property-panel__list">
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
              <th v-if="entity.type === 'individual' && !readonly" scope="col"><span class="sr-only">{{ t('property_panel.remove_value') }}</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="prop in entity.properties" :key="prop.id || `${prop.name}-${prop.value}`">
              <td>
                <GhostButton
                  v-if="entity.type === 'class' && prop.id"
                  size="sm"
                  data-testid="organism-property-panel-property-link"
                  :data-tooltip="t('editor_tooltips.property_link')"
                  @click="emit('select-property', prop.id)"
                >
                  {{ prop.name }}
                </GhostButton>
                <template v-else>{{ prop.name }}</template>
              </td>
              <td>{{ prop.type }}</td>
              <td>{{ prop.value }}</td>
              <td v-if="entity.type === 'individual' && !readonly">
                <IconButton
                  v-if="prop.id"
                  size="sm"
                  :label="`${t('property_panel.remove_value')}: ${prop.name}`"
                  :data-tooltip="t('editor_tooltips.property_value_remove', { name: prop.name })"
                  data-testid="organism-property-panel-value-remove"
                  @click="removeValue(prop)"
                >
                  <X :size="14" aria-hidden="true" />
                </IconButton>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="entity.type === 'individual' && !readonly" class="property-panel__value-forms">
          <div class="property-panel__value-form">
            <input
              v-model="literalProperty"
              class="ui-input"
              type="text"
              :placeholder="t('property_panel.property_id')"
              :aria-label="t('property_panel.property_id')"
              :data-tooltip="t('editor_tooltips.literal_property')"
              data-testid="organism-property-panel-literal-property"
            />
            <input
              v-model="literalValue"
              class="ui-input"
              type="text"
              :placeholder="t('property_panel.value')"
              :aria-label="t('property_panel.value')"
              :data-tooltip="t('editor_tooltips.literal_value')"
              data-testid="organism-property-panel-literal-value"
            />
            <GhostButton size="sm" data-testid="organism-property-panel-value-add" :data-tooltip="t('editor_tooltips.literal_add')" @click="addLiteral">
              {{ t('property_panel.values_add_literal') }}
            </GhostButton>
          </div>
          <div class="property-panel__value-form">
            <input
              v-model="referenceProperty"
              class="ui-input"
              type="text"
              :placeholder="t('property_panel.property_id')"
              :aria-label="t('property_panel.property_id')"
              :data-tooltip="t('editor_tooltips.reference_property')"
              data-testid="organism-property-panel-reference-property"
            />
            <input
              v-model="referenceTarget"
              class="ui-input"
              type="text"
              :placeholder="t('property_panel.target_id')"
              :aria-label="t('property_panel.target_id')"
              :data-tooltip="t('editor_tooltips.reference_target')"
              data-testid="organism-property-panel-reference-target"
            />
            <GhostButton
              size="sm"
              data-testid="organism-property-panel-reference-add"
              :data-tooltip="t('editor_tooltips.reference_add')"
              @click="addReference"
            >
              {{ t('property_panel.values_add_reference') }}
            </GhostButton>
          </div>
        </div>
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

      <ConfirmDialog
        :open="deleteConfirmOpen"
        :title="t('property_panel.delete_confirm_title')"
        :description="t('property_panel.delete_confirm_description')"
        test-id="property-panel-delete-confirm"
        @confirm="confirmDelete"
        @cancel="deleteConfirmOpen = false"
      />
    </template>
  </div>
</template>

<script setup lang="ts">
import EntityHistoryPanel from '@/components/organisms/EntityHistoryPanel.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Tab from '@/components/ui-kit/Tab.vue'
import { useI18n } from '@/composables/useI18n'
import { entityTypeLabel } from '@/utils/presentation'
import { Plus, X } from '@lucide/vue'
import { computed, ref } from 'vue'

interface EntityProperty {
  id?: string
  name: string
  type: string
  value: string
  kind?: 'literal' | 'reference'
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

const props = withDefaults(
  defineProps<{
    entity?: Entity | null
    readonly?: boolean
    ontologyId?: string
    currentRef?: string | null
  }>(),
  { readonly: false, ontologyId: '', currentRef: null }
)

const emit = defineEmits<{
  save: [payload: { label: string; description: string }]
  delete: []
  annotate: []
  'select-property': [propertyId: string]
  'create-property': []
  'update-values': [
    payload: {
      addLiterals?: Array<{ propertyId: string; value: string }>
      addReferences?: Array<{ propertyId: string; targetId: string }>
      removeLiteralIds?: string[]
      removeReferenceIds?: string[]
    }
  ]
}>()

type PropertyTabId = 'general' | 'properties' | 'relations' | 'history' | 'blame'

const { t } = useI18n()
const activeTab = ref<PropertyTabId>('general')
const editing = ref(false)
const editLabel = ref('')
const editDescription = ref('')
const validationError = ref('')
const deleteConfirmOpen = ref(false)
const literalProperty = ref('')
const literalValue = ref('')
const referenceProperty = ref('')
const referenceTarget = ref('')

const tabs = computed(() => [
  {
    value: 'general',
    label: t('property_panel.tab_general'),
    testid: 'property-panel-tab-general',
    tooltip: t('editor_tooltips.property_tab_general')
  },
  {
    value: 'properties',
    label: t('property_panel.tab_properties'),
    testid: 'property-panel-tab-properties',
    tooltip: t('editor_tooltips.property_tab_properties')
  },
  {
    value: 'relations',
    label: t('property_panel.tab_relations'),
    testid: 'property-panel-tab-relations',
    tooltip: t('editor_tooltips.property_tab_relations')
  },
  {
    value: 'history',
    label: t('property_panel.tab_history'),
    testid: 'property-panel-tab-history',
    tooltip: t('editor_tooltips.property_tab_history')
  },
  {
    value: 'blame',
    label: t('property_panel.tab_blame'),
    testid: 'property-panel-tab-blame',
    tooltip: t('editor_tooltips.property_tab_blame')
  }
])

function onTabChange(value: string): void {
  if (
    value === 'general' ||
    value === 'properties' ||
    value === 'relations' ||
    value === 'history' ||
    value === 'blame'
  ) {
    activeTab.value = value
  }
}

function startEdit(): void {
  if (props.readonly || !props.entity) return
  editLabel.value = props.entity.label
  editDescription.value = props.entity.description ?? ''
  validationError.value = ''
  activeTab.value = 'general'
  editing.value = true
}

function cancelEdit(): void {
  editing.value = false
  validationError.value = ''
}

function submitEdit(): void {
  const label = editLabel.value.trim()
  if (!label) {
    validationError.value = t('property_panel.label_required')
    return
  }
  emit('save', { label, description: editDescription.value.trim() })
  editing.value = false
  validationError.value = ''
}

function confirmDelete(): void {
  deleteConfirmOpen.value = false
  emit('delete')
}

function removeValue(prop: EntityProperty): void {
  if (!prop.id) return
  if (prop.kind === 'reference') {
    emit('update-values', { removeReferenceIds: [prop.id] })
  } else {
    emit('update-values', { removeLiteralIds: [prop.id] })
  }
}

function addLiteral(): void {
  const propertyId = literalProperty.value.trim()
  const value = literalValue.value.trim()
  if (!propertyId || !value) return
  emit('update-values', { addLiterals: [{ propertyId, value }] })
  literalProperty.value = ''
  literalValue.value = ''
}

function addReference(): void {
  const propertyId = referenceProperty.value.trim()
  const targetId = referenceTarget.value.trim()
  if (!propertyId || !targetId) return
  emit('update-values', { addReferences: [{ propertyId, targetId }] })
  referenceProperty.value = ''
  referenceTarget.value = ''
}
</script>

<style scoped>
.property-inspector {
  display: flex;
  flex: 0 0 auto;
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

.property-panel__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  border-bottom: 1px solid var(--border-default);
}

.property-panel__tabs {
  padding: var(--space-2) var(--space-3);
  border-bottom: 1px solid var(--border-default);
  min-width: 0;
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

.property-panel__edit {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.property-panel__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.property-panel__error {
  margin: 0;
  color: var(--destructive-text);
  font-size: var(--font-size-xs);
}

.property-panel__edit-actions {
  display: flex;
  gap: var(--space-2);
}

.property-panel__value-forms {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.property-panel__value-form {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

.property-panel__value-form .ui-input {
  flex: 1 1 90px;
  min-width: 0;
}
</style>
