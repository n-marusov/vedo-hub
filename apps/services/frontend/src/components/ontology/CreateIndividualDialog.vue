<!-- @m4 — Create Individual Dialog -->
<!-- @hlv:artifact create-individual-dialog implements GUI-OW-001 -->
<template>
  <Dialog :open="open" :title="t('create_individual.title')" size="md" :modal="true" @close="$emit('close')">
    <div class="create-individual-form">
      <div class="form-group">
        <label class="form-label" for="create-individual-name">{{ t('create_individual.name') }}</label>
        <input
          id="create-individual-name"
          v-model="individualName"
          type="text"
          class="form-input"
          :placeholder="t('create_individual.name_placeholder')"
          :disabled="submitting"
          :aria-invalid="validationError?.field === 'name' ? 'true' : undefined"
          :aria-describedby="validationError?.field === 'name' ? 'create-individual-name-error' : undefined"
          @keyup.enter="submit"
        />
        <p
          v-if="validationError?.field === 'name'"
          id="create-individual-name-error"
          class="form-error"
          role="alert"
        >{{ validationError.message }}</p>
      </div>

      <div class="form-group">
        <Select
          v-model="selectedClass"
          class="form-select"
          :label="t('create_individual.class')"
          :disabled="submitting"
          :options="[
            { value: '', label: t('create_individual.select_class') },
            { value: 'owl:Thing', label: 'owl:Thing' },
            { value: 'Person', label: t('create_individual.person') },
            { value: 'Organization', label: t('create_individual.organization') }
          ]"
        />
      </div>

      <div class="form-group">
        <span id="create-individual-properties-label" class="form-label">{{ t('create_individual.properties') }}</span>
        <div class="pv-rows" role="group" aria-labelledby="create-individual-properties-label">
          <div v-for="(pv, i) in propertyValues" :key="i" class="pv-row">
            <input
              v-model="pv.property"
              class="form-input form-input--sm"
              :aria-label="t('create_individual.property_placeholder')"
              :placeholder="t('create_individual.property_placeholder')"
              :disabled="submitting"
            />
            <input
              v-model="pv.value"
              class="form-input form-input--sm"
              :aria-label="t('create_individual.value_placeholder')"
              :placeholder="t('create_individual.value_placeholder')"
              :disabled="submitting"
            />
            <GhostButton :disabled="submitting" @click="propertyValues.splice(i, 1)">✕</GhostButton>
          </div>
        </div>
        <GhostButton :disabled="submitting" @click="propertyValues.push({ property: '', value: '' })">{{ t('create_individual.add_property') }}</GhostButton>
      </div>
    </div>

    <template #footer>
      <GhostButton :disabled="submitting" @click="$emit('close')">{{ t('common.cancel') }}</GhostButton>
      <PrimaryButton :loading="submitting" @click="submit">{{ submitting ? t('common.creating') : t('common.create') }}</PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
// @aif — Migrated from Apollo GraphQL `CREATE_INDIVIDUAL_MUTATION` to REST
// `POST /api/v1/ontologies/:id/individuals` per ADR-DES.API.rest-graphql-mutation-boundary.md.
import { createIndividual } from '@/api/ontology'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { reactive, ref } from 'vue'

const props = defineProps<{ open: boolean; ontologyId: string }>()
const emit = defineEmits<{ close: []; created: [individualName: string] }>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

const individualName = ref('')
const selectedClass = ref('')
const propertyValues = reactive<Array<{ property: string; value: string }>>([])
const submitting = ref(false)
const validationError = ref<{ field: string; message: string } | null>(null)

async function submit(): Promise<void> {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'CreateIndividual.submitted',
      indName: individualName.value,
      className: selectedClass.value,
      ontologyId: props.ontologyId,
      ts: new Date().toISOString()
    })
  )

  validationError.value = null

  if (!individualName.value.trim()) {
    validationError.value = {
      field: 'name',
      message: t('create_individual.name_required')
    }
    return
  }

  if (!selectedClass.value.trim()) {
    validationError.value = {
      field: 'class',
      message: t('create_individual.class_required')
    }
    return
  }

  submitting.value = true
  try {
    const result = await createIndividual({
      ontologyId: props.ontologyId,
      label: individualName.value.trim(),
      classId: selectedClass.value.trim(),
      literalValues: propertyValues
        .filter((pv) => pv.property.trim() && pv.value.trim())
        .map((pv) => ({ propertyId: pv.property.trim(), value: pv.value.trim() }))
    })

    console.debug(
      JSON.stringify({
        level: 'debug',
        msg: 'CreateIndividual.success',
        indName: individualName.value,
        indId: result.id,
        ts: new Date().toISOString()
      })
    )
    emit('created', individualName.value)
    reset()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    addError('CREATE-INDIVIDUAL-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'CreateIndividual.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    submitting.value = false
  }
}

function reset(): void {
  individualName.value = ''
  selectedClass.value = ''
  propertyValues.length = 0
  validationError.value = null
}
</script>

<style scoped>
.create-individual-form {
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

.form-input--sm {
  flex: 1;
  min-height: var(--control-height-sm);
  font-size: var(--font-size-sm);
}

.form-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
  margin: 0;
}

.pv-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
</style>
