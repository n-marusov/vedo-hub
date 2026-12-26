<!-- @m4 — Create Property Dialog -->
<!-- @hlv:artifact create-property-dialog implements GUI-OW-001 -->
<template>
  <Dialog :open="open" :title="t('create_property.title')" size="md" :modal="true" @close="$emit('close')">
    <div class="create-property-form">
      <div class="form-tabs">
        <button
          :class="['tab', { 'tab--active': activeTab === 'config' }]"
          @click="activeTab = 'config'"
        >
          {{ t('create_property.config') }}
        </button>
        <button
          :class="['tab', { 'tab--active': activeTab === 'preview' }]"
          @click="activeTab = 'preview'"
        >
          {{ t('create_property.preview') }}
        </button>
      </div>

      <div v-if="activeTab === 'config'" class="tab-content">
        <div class="form-group">
          <label class="form-label" for="create-property-name">{{ t('create_property.name') }}</label>
          <input
            id="create-property-name"
            v-model="propertyName"
            type="text"
            class="form-input"
            :placeholder="t('create_property.name_placeholder')"
            :disabled="submitting"
            :aria-invalid="validationError?.field === 'name' ? 'true' : undefined"
            :aria-describedby="validationError?.field === 'name' ? 'create-property-name-error' : undefined"
            @keyup.enter="submit"
          />
          <p
            v-if="validationError?.field === 'name'"
            id="create-property-name-error"
            class="form-error"
            role="alert"
          >{{ validationError.message }}</p>
        </div>

        <div class="form-group">
          <Select
            v-model="propertyType"
            class="form-select"
            :label="t('create_property.type')"
            :disabled="submitting"
            :options="[
              { value: 'object', label: t('create_property.object') },
              { value: 'datatype', label: t('create_property.datatype') },
              { value: 'annotation', label: t('create_property.annotation') }
            ]"
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="create-property-domain">{{ t('create_property.domain') }}</label>
          <input
            id="create-property-domain"
            v-model="domain"
            type="text"
            class="form-input"
            :placeholder="t('create_property.domain_placeholder')"
            :disabled="submitting"
          />
        </div>

        <div class="form-group">
          <label class="form-label" for="create-property-range">{{ t('create_property.range') }}</label>
          <input
            id="create-property-range"
            v-model="range"
            type="text"
            class="form-input"
            :placeholder="propertyType === 'datatype' ? t('create_property.range_datatype_placeholder') : t('create_property.range_object_placeholder')"
            :disabled="submitting"
          />
        </div>
      </div>

      <div v-if="activeTab === 'preview'" class="tab-content">
        <pre class="turtle-preview">:{{ propertyName || 'propertyName' }} a {{ typeToRdf(propertyType) }} ;
    rdfs:domain :{{ domain || 'DomainClass' }} ;
    rdfs:range {{ propertyType === 'datatype' ? (range || 'xsd:string') : ':' + (range || 'RangeClass') }} .</pre>
      </div>
    </div>

    <template #footer>
      <GhostButton :disabled="submitting" @click="$emit('close')">{{ t('common.cancel') }}</GhostButton>
      <PrimaryButton :loading="submitting" @click="submit">{{ submitting ? t('common.creating') : t('common.create') }}</PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
// @aif — Migrated from Apollo GraphQL `CREATE_PROPERTY_MUTATION` to REST
// `POST /api/v1/ontologies/:id/properties` per ADR-DES.API.rest-graphql-mutation-boundary.md.
import { type PropertyType, createProperty } from '@/api/ontology'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

const props = defineProps<{ open: boolean; ontologyId: string }>()
const emit = defineEmits<{ close: []; created: [propertyName: string] }>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

const activeTab = ref<'config' | 'preview'>('config')
const propertyName = ref('')
const propertyType = ref<PropertyType>('object')
const domain = ref('')
const range = ref('')
const submitting = ref(false)
const validationError = ref<{ field: string; message: string } | null>(null)

function typeToRdf(type: string): string {
  switch (type) {
    case 'object':
      return 'owl:ObjectProperty'
    case 'datatype':
      return 'owl:DatatypeProperty'
    case 'annotation':
      return 'owl:AnnotationProperty'
    default:
      return 'rdf:Property'
  }
}

async function submit(): Promise<void> {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'CreateProperty.submitted',
      propName: propertyName.value,
      propType: propertyType.value,
      ontologyId: props.ontologyId,
      ts: new Date().toISOString()
    })
  )

  validationError.value = null

  if (!propertyName.value.trim()) {
    validationError.value = {
      field: 'name',
      message: t('create_property.name_required')
    }
    return
  }

  submitting.value = true
  try {
    const label = propertyName.value.trim()
    const domainList = domain.value.trim() ? [domain.value.trim()] : []
    const rangeList = range.value.trim() ? [range.value.trim()] : []
    const property = await createProperty({
      ontologyId: props.ontologyId,
      id: label.replace(/\s+/g, '_'),
      label,
      propertyType: propertyType.value,
      domains: domainList,
      ranges: rangeList,
      xsdType: propertyType.value === 'datatype' ? range.value.trim() || 'string' : undefined
    })

    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'CreateProperty.success',
        propName: propertyName.value,
        propId: property.id,
        ts: new Date().toISOString()
      })
    )
    emit('created', propertyName.value)
    reset()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    addError('CREATE-PROPERTY-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'CreateProperty.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    submitting.value = false
  }
}

function reset(): void {
  propertyName.value = ''
  propertyType.value = 'object'
  domain.value = ''
  range.value = ''
  activeTab.value = 'config'
  validationError.value = null
}
</script>

<style scoped>
.create-property-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-tabs {
  display: flex;
  gap: var(--space-1);
  border-bottom: 1px solid var(--border-default);
}

.tab {
  padding: var(--space-2) var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  background: none;
  border: none;
  color: var(--text-secondary);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition:
    color var(--transition-fast),
    border-color var(--transition-fast);
}

.tab:hover {
  color: var(--text-primary);
}

.tab:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.tab--active {
  color: var(--text-primary);
  border-bottom-color: var(--primary);
}

.tab-content {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.form-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.form-input,
.form-select {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  outline: none;
  transition: border-color var(--transition-fast);
}

.form-input:hover:not(:disabled),
.form-select:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.form-input:focus-visible,
.form-select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.form-input::placeholder {
  color: var(--text-muted);
}

.form-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
  margin: 0;
}

.turtle-preview {
  background: var(--surface-sunken);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-relaxed);
  color: var(--text-primary);
  overflow-x: auto;
  white-space: pre-wrap;
}
</style>
