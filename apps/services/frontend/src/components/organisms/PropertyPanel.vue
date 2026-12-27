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
        <button
          type="button"
          class="property-panel__action"
          data-testid="organism-property-panel-edit"
          @click="startEdit"
        >
          {{ t('property_panel.edit') }}
        </button>
        <button
          type="button"
          class="property-panel__action property-panel__action--danger"
          data-testid="organism-property-panel-delete"
          @click="deleteConfirmOpen = true"
        >
          {{ t('property_panel.delete') }}
        </button>
        <button
          type="button"
          class="property-panel__action"
          data-testid="organism-property-panel-add-annotation"
          @click="$emit('annotate')"
        >
          {{ t('property_panel.add_annotation') }}
        </button>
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
        <div v-if="editing" class="property-panel__edit">
          <label class="property-panel__field">
            <span>{{ t('property_panel.edit_label') }}</span>
            <input
              v-model="editLabel"
              class="property-panel__input"
              type="text"
              data-testid="organism-property-panel-label-input"
              :disabled="readonly"
              @keyup.enter="submitEdit"
            />
          </label>
          <label class="property-panel__field">
            <span>{{ t('property_panel.edit_description') }}</span>
            <textarea
              v-model="editDescription"
              class="property-panel__input property-panel__textarea"
              rows="2"
              data-testid="organism-property-panel-description-input"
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
            <button
              type="button"
              class="property-panel__action property-panel__action--primary"
              data-testid="organism-property-panel-save"
              @click="submitEdit"
            >
              {{ t('property_panel.save') }}
            </button>
            <button
              type="button"
              class="property-panel__action"
              data-testid="organism-property-panel-cancel"
              @click="cancelEdit"
            >
              {{ t('property_panel.cancel') }}
            </button>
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
                <button
                  v-if="entity.type === 'class' && prop.id"
                  type="button"
                  class="property-panel__link"
                  data-testid="organism-property-panel-property-link"
                  @click="emit('select-property', prop.id)"
                >
                  {{ prop.name }}
                </button>
                <template v-else>{{ prop.name }}</template>
              </td>
              <td>{{ prop.type }}</td>
              <td>{{ prop.value }}</td>
              <td v-if="entity.type === 'individual' && !readonly">
                <button
                  v-if="prop.id"
                  type="button"
                  class="property-panel__remove"
                  data-testid="organism-property-panel-value-remove"
                  :aria-label="`${t('property_panel.remove_value')}: ${prop.name}`"
                  @click="removeValue(prop)"
                >
                  ✕
                </button>
              </td>
            </tr>
          </tbody>
        </table>

        <div v-if="entity.type === 'individual' && !readonly" class="property-panel__value-forms">
          <div class="property-panel__value-form">
            <input
              v-model="literalProperty"
              class="property-panel__input"
              type="text"
              :placeholder="t('property_panel.property_id')"
              :aria-label="t('property_panel.property_id')"
              data-testid="organism-property-panel-literal-property"
            />
            <input
              v-model="literalValue"
              class="property-panel__input"
              type="text"
              :placeholder="t('property_panel.value')"
              :aria-label="t('property_panel.value')"
              data-testid="organism-property-panel-literal-value"
            />
            <button
              type="button"
              class="property-panel__action"
              data-testid="organism-property-panel-value-add"
              @click="addLiteral"
            >
              {{ t('property_panel.values_add_literal') }}
            </button>
          </div>
          <div class="property-panel__value-form">
            <input
              v-model="referenceProperty"
              class="property-panel__input"
              type="text"
              :placeholder="t('property_panel.property_id')"
              :aria-label="t('property_panel.property_id')"
              data-testid="organism-property-panel-reference-property"
            />
            <input
              v-model="referenceTarget"
              class="property-panel__input"
              type="text"
              :placeholder="t('property_panel.target_id')"
              :aria-label="t('property_panel.target_id')"
              data-testid="organism-property-panel-reference-target"
            />
            <button
              type="button"
              class="property-panel__action"
              data-testid="organism-property-panel-reference-add"
              @click="addReference"
            >
              {{ t('property_panel.values_add_reference') }}
            </button>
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
import { useI18n } from '@/composables/useI18n'
import { entityTypeLabel } from '@/utils/presentation'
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
  'update-values': [
    payload: {
      addLiterals?: Array<{ propertyId: string; value: string }>
      addReferences?: Array<{ propertyId: string; targetId: string }>
      removeLiteralIds?: string[]
      removeReferenceIds?: string[]
    }
  ]
}>()

const { t } = useI18n()
const activeTab = ref<'general' | 'properties' | 'relations' | 'history' | 'blame'>('general')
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
  { id: 'general' as const, label: t('property_panel.tab_general') },
  { id: 'properties' as const, label: t('property_panel.tab_properties') },
  { id: 'relations' as const, label: t('property_panel.tab_relations') },
  { id: 'history' as const, label: t('property_panel.tab_history') },
  { id: 'blame' as const, label: t('property_panel.tab_blame') }
])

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

.property-panel__action {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-secondary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.property-panel__action:hover {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.property-panel__action:focus-visible,
.property-panel__remove:focus-visible,
.property-panel__input:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.property-panel__action--primary {
  border-color: var(--primary-border);
  color: var(--primary-text);
}

.property-panel__action--danger {
  border-color: var(--border-error);
  color: var(--destructive-text);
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

.property-panel__input {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-2);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
}

.property-panel__textarea {
  padding: var(--space-1) var(--space-2);
  resize: vertical;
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

.property-panel__link {
  padding: 0;
  border: none;
  background: transparent;
  color: var(--primary-text);
  font: inherit;
  text-align: left;
  text-decoration: underline;
  cursor: pointer;
}

.property-panel__link:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.property-panel__remove {
  min-width: var(--target-min-size);
  min-height: var(--target-min-size);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--destructive-text);
  cursor: pointer;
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

.property-panel__value-form .property-panel__input {
  flex: 1 1 90px;
  min-width: 0;
}
</style>
