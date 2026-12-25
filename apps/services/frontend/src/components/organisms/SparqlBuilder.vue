<!-- @ctx: Visual SPARQL builder — drag-n-drop classes/properties with domain/range gating -->
<template>
	<section
		class="sparql-builder"
		data-testid="sparql-builder"
		:aria-label="t('sparql.builder_label')"
	>
		<header class="sparql-builder__header">
			<h2 class="sparql-builder__title">{{ t("sparql.builder_title") }}</h2>
			<GhostButton
				:disabled="disabled"
				data-testid="sparql-builder-reset"
				@click="reset"
			>
				{{ t("sparql.builder_reset") }}
			</GhostButton>
		</header>

		<div class="sparql-builder__grid">
			<div class="sparql-builder__field">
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
				class="sparql-builder__field"
				data-testid="sparql-builder-property-drop"
				@dragover.prevent="onDragOver"
				@drop.prevent="onDrop"
			>
				<span class="sparql-builder__label">{{ t("sparql.builder_property") }}</span>
				<ul class="sparql-builder__chips" role="list">
					<li v-for="prop in properties" :key="prop.id">
						<button
							type="button"
							class="sparql-builder__chip"
							:class="{
								'sparql-builder__chip--selected': selectedProperty === prop.id,
								'sparql-builder__chip--blocked': !isPropertyAvailable(prop),
							}"
							:disabled="disabled || !isPropertyAvailable(prop)"
							:title="
								isPropertyAvailable(prop)
									? prop.label
									: t('sparql.builder_domain_restriction')
							"
							:data-testid="`sparql-builder-property-${prop.id}`"
							:draggable="!disabled && isPropertyAvailable(prop)"
							@click="selectedProperty = prop.id"
							@dragstart="onDragStart(prop.id, $event)"
						>
							{{ prop.label }}
						</button>
					</li>
				</ul>
				<p
					v-if="domainBlockedCount > 0"
					class="sparql-builder__hint"
					data-testid="sparql-builder-domain-hint"
				>
					{{ t("sparql.builder_domain_restriction") }}
				</p>
			</div>

			<div class="sparql-builder__field">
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

			<div class="sparql-builder__field">
				<span class="sparql-builder__label">{{ t("sparql.builder_filter") }}</span>
				<div class="sparql-builder__filter-row">
					<input
						v-model="filterProperty"
						class="sparql-builder__input"
						type="text"
						:placeholder="t('sparql.builder_filter_property')"
						:aria-label="t('sparql.builder_filter_property')"
						data-testid="sparql-builder-filter-property"
						:disabled="disabled"
					/>
					<input
						v-model="filterValue"
						class="sparql-builder__input"
						type="text"
						:placeholder="t('sparql.builder_filter_value')"
						:aria-label="t('sparql.builder_filter_value')"
						data-testid="sparql-builder-filter-value"
						:disabled="disabled"
					/>
				</div>
			</div>
		</div>
	</section>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref, watch } from 'vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import Select from '../ui-kit/Select.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    classes?: Array<{ id: string; label: string }>
    properties?: Array<{
      id: string
      label: string
      domain?: string | null
      range?: string | null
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

function isPropertyAvailable(prop: {
  id: string
  domain?: string | null
}): boolean {
  return !prop.domain || !subjectClass.value || prop.domain === subjectClass.value
}

const domainBlockedCount = computed(
  () => props.properties.filter((prop) => !isPropertyAvailable(prop)).length
)

function escapeIri(value: string): string {
  return value.replace(/[<>"\\]/g, '')
}

function escapeLiteral(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

const generatedQuery = computed(() => {
  const lines: string[] = ['SELECT ?subject ?object WHERE {']
  if (subjectClass.value) {
    lines.push(`  ?subject a <${escapeIri(subjectClass.value)}> .`)
  }
  if (selectedProperty.value) {
    lines.push(`  ?subject <${escapeIri(selectedProperty.value)}> ?object .`)
  }
  if (objectClass.value) {
    lines.push(`  ?object a <${escapeIri(objectClass.value)}> .`)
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
    !isPropertyAvailable(
      props.properties.find((p) => p.id === selectedProperty.value) ?? {
        id: selectedProperty.value
      }
    )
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
  const prop = props.properties.find((candidate) => candidate.id === propertyId)
  if (!prop || !isPropertyAvailable(prop)) return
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
.sparql-builder {
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background-color: var(--surface-secondary);
  min-width: 0;
  max-width: 100%;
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

.sparql-builder__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-3);
}

.sparql-builder__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.sparql-builder__grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: var(--space-3);
  min-width: 0;
}

.sparql-builder__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  min-width: 0;
}

.sparql-builder__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
}

.sparql-builder__select,
.sparql-builder__input {
  min-height: var(--control-height-md);
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background-color: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  transition: border-color var(--transition-fast);
}

.sparql-builder__select:hover,
.sparql-builder__input:hover {
  border-color: var(--primary-border);
}

.sparql-builder__select:focus-visible,
.sparql-builder__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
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

.sparql-builder__chip--blocked {
  opacity: 0.5;
  cursor: not-allowed;
}

.sparql-builder__filter-row {
  display: flex;
  gap: var(--space-2);
}

.sparql-builder__hint {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}
</style>
