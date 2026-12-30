<!-- @ctx: Visual SPARQL builder — drag-n-drop classes/properties with domain/range gating -->
<template>
  <Panel
    class="sparql-builder"
    flush
    data-testid="sparql-builder"
    :aria-label="t('sparql.builder_label')"
    :title="t('sparql.builder_title')"
  >
    <template #actions>
      <GhostButton
        size="sm"
        :disabled="disabled"
        data-testid="sparql-builder-reset"
        @click="reset"
      >
        {{ t("sparql.builder_reset") }}
      </GhostButton>
    </template>

    <div class="sparql-builder__body">
      <div class="sparql-builder__grid">
        <div class="sparql-builder__field ui-field">
          <Select
            v-model="subjectClass"
            class="sparql-builder__select"
            data-testid="sparql-builder-subject-class"
            :label="t('sparql.builder_subject_class')"
            :disabled="disabled"
            :options="[
              { value: '', label: t('sparql.builder_select_class') },
              ...classes.map((cls) => ({ value: cls.id, label: cls.label }))
            ]"
          />
        </div>

        <div
          class="sparql-builder__field ui-field"
          data-testid="sparql-builder-property-drop"
          @dragover.prevent="onDragOver"
          @drop.prevent="onDrop"
        >
          <span class="ui-label">{{ t("sparql.builder_property") }}</span>
          <ul class="sparql-builder__chips" role="list">
            <li v-for="prop in availableProperties" :key="prop.id">
              <button
                type="button"
                class="sparql-builder__chip"
                :class="{
                  'sparql-builder__chip--selected': selectedProperty === prop.id
                }"
                :disabled="disabled"
                :data-testid="`sparql-builder-property-${prop.id}`"
                :draggable="!disabled"
                @click="selectedProperty = prop.id"
                @dragstart="onDragStart(prop.id, $event)"
              >
                {{ prop.label }}
              </button>
            </li>
          </ul>
          <p
            v-if="subjectClass && availableProperties.length === 0"
            class="ui-help"
            data-testid="sparql-builder-no-properties"
          >
            {{ t("sparql.builder_no_available_properties") }}
          </p>
          <p
            v-else-if="hiddenPropertyCount > 0"
            class="ui-help"
            data-testid="sparql-builder-domain-hint"
          >
            {{ t("sparql.builder_domain_filtered_hint") }}
          </p>
        </div>

        <div class="sparql-builder__field ui-field">
          <Select
            v-model="objectClass"
            class="sparql-builder__select"
            data-testid="sparql-builder-object-class"
            :label="t('sparql.builder_object_class')"
            :disabled="disabled"
            :options="[
              { value: '', label: t('sparql.builder_select_class') },
              ...classes.map((cls) => ({ value: cls.id, label: cls.label }))
            ]"
          />
        </div>

        <div class="sparql-builder__field ui-field">
          <span class="ui-label">{{ t("sparql.builder_filter") }}</span>
          <div class="sparql-builder__filter-row">
            <input
              v-model="filterProperty"
              class="sparql-builder__input ui-input"
              type="text"
              :placeholder="t('sparql.builder_filter_property')"
              :aria-label="t('sparql.builder_filter_property')"
              data-testid="sparql-builder-filter-property"
              :disabled="disabled"
            />
            <input
              v-model="filterValue"
              class="sparql-builder__input ui-input"
              type="text"
              :placeholder="t('sparql.builder_filter_value')"
              :aria-label="t('sparql.builder_filter_value')"
              data-testid="sparql-builder-filter-value"
              :disabled="disabled"
            />
          </div>
        </div>
      </div>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref, watch } from 'vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import Panel from '../ui-kit/Panel.vue'
import Select from '../ui-kit/Select.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    classes?: Array<{ id: string; iri?: string; label: string; parents?: string[] }>
    properties?: Array<{
      id: string
      iri?: string
      label: string
      property_type?: string
      domains?: string[]
      xsd_type?: string
    }>
    disabled?: boolean
  }>(),
  { classes: () => [], properties: () => [], disabled: false }
)

const emit = defineEmits<{
  'update:query': [query: string]
}>()

const subjectClass = ref('')
const objectClass = ref('')
const selectedProperty = ref('')
const filterProperty = ref('')
const filterValue = ref('')

const selectedClassIds = computed<Set<string> | null>(() => {
  if (!subjectClass.value) return null
  const ids = new Set<string>([subjectClass.value])
  const parentsById = new Map(props.classes.map((cls) => [cls.id, cls.parents ?? []]))
  const queue = [subjectClass.value]
  while (queue.length > 0) {
    const current = queue.pop() as string
    for (const parent of parentsById.get(current) ?? []) {
      if (!ids.has(parent)) {
        ids.add(parent)
        queue.push(parent)
      }
    }
  }
  return ids
})

function isPropertyAvailable(prop: { id: string; domains?: string[] }): boolean {
  const allowedClassIds = selectedClassIds.value
  if (!allowedClassIds) return true
  const domains = prop.domains ?? []
  if (domains.length === 0) return true
  return domains.some((domain) => allowedClassIds.has(domain))
}

const availableProperties = computed(() =>
  props.properties.filter((prop) => isPropertyAvailable(prop))
)

const hiddenPropertyCount = computed(
  () => props.properties.length - availableProperties.value.length
)

function escapeIri(value: string): string {
  return value.replace(/[<>"\\]/g, '')
}

function escapeLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function classToken(id: string): string {
  const cls = props.classes.find((item) => item.id === id)
  return cls?.iri ? `<${escapeIri(cls.iri)}>` : `<${escapeIri(id)}>`
}

function propertyToken(id: string): string {
  const prop = props.properties.find((item) => item.id === id)
  return prop?.iri ? `<${escapeIri(prop.iri)}>` : `<${escapeIri(id)}>`
}

const generatedQuery = computed(() => {
  const lines: string[] = ['SELECT ?subject ?object WHERE {']
  if (subjectClass.value) {
    lines.push(`  ?subject a ${classToken(subjectClass.value)} .`)
  }
  if (selectedProperty.value) {
    lines.push(`  ?subject ${propertyToken(selectedProperty.value)} ?object .`)
  }
  if (objectClass.value) {
    lines.push(`  ?object a ${classToken(objectClass.value)} .`)
  }
  const filterProp = filterProperty.value.trim()
  const filterVal = filterValue.value.trim()
  if (filterProp && filterVal) {
    lines.push(`  FILTER(?${escapeIri(filterProp)} = "${escapeLiteral(filterVal)}")`)
  }
  lines.push('}')
  lines.push('LIMIT 100')
  return lines.join('\n')
})

watch(generatedQuery, (query) => {
  emit('update:query', query)
})

watch(subjectClass, () => {
  if (
    selectedProperty.value &&
    !availableProperties.value.some((prop) => prop.id === selectedProperty.value)
  ) {
    selectedProperty.value = ''
  }
})

function onDragStart(propertyId: string, event: DragEvent): void {
  event.dataTransfer?.setData('text/plain', propertyId)
}

function onDragOver(event: DragEvent): void {
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
}

function onDrop(event: DragEvent): void {
  const propertyId = event.dataTransfer?.getData('text/plain') ?? ''
  if (!availableProperties.value.some((prop) => prop.id === propertyId)) return
  selectedProperty.value = propertyId
}

function reset(): void {
  subjectClass.value = ''
  objectClass.value = ''
  selectedProperty.value = ''
  filterProperty.value = ''
  filterValue.value = ''
}
</script>

<style scoped>
.sparql-builder__body {
  padding: var(--space-4);
}

.sparql-builder__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.sparql-builder__field {
  min-width: 0;
}

.sparql-builder__filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
}

.sparql-builder__filter-row .sparql-builder__input {
  flex: 1 1 140px;
  min-width: 0;
  width: 100%;
  box-sizing: border-box;
}

.sparql-builder__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.sparql-builder__chip {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-full);
  background-color: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: grab;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.sparql-builder__chip:hover:not(:disabled) {
  border-color: var(--primary-border);
  background: var(--surface-hover);
}

.sparql-builder__chip--selected {
  border-color: var(--primary-border);
  background: var(--primary-muted);
  color: var(--primary-text);
}

</style>
