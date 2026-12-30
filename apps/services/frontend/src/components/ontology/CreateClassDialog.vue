<!-- @m4 — Create Class Dialog -->
<!-- @hlv:artifact create-class-dialog implements GUI-OW-001 -->
<template>
  <Teleport to="body">
    <div v-if="open" class="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="create-class-dialog-title" @click.self="onOverlayClick">
      <div ref="modalRef" class="dialog-card" tabindex="-1">
        <!-- Close button — absolute top-right -->
        <IconButton class="dialog-close" :label="t('common.close')" :data-tooltip="t('editor_tooltips.dialog_close')" @click="$emit('close')">
          <X :size="16" aria-hidden="true" />
        </IconButton>

        <!-- Header -->
        <h2 id="create-class-dialog-title" class="dialog-header">{{ t('create_class.title') }}</h2>

        <!-- Form body -->
        <div class="dialog-form">
          <!-- Class IRI — readonly, auto-generated -->
          <div class="form-field">
            <span id="create-class-iri-label" class="form-label ui-label">{{ t('create_class.class_iri') }}</span>
            <div
              id="create-class-iri"
              class="ui-input ui-input--readonly"
              role="textbox"
              aria-readonly="true"
              aria-labelledby="create-class-iri-label"
              aria-describedby="create-class-iri-hint"
            >
              <span class="ui-help">{{ classIriPreview || t('create_class.iri_placeholder') }}</span>
            </div>
            <span id="create-class-iri-hint" class="ui-help">{{ t('create_class.iri_hint') }}</span>
          </div>

          <!-- rdfs:label * -->
          <div class="form-field">
            <label class="form-label ui-label" for="create-class-name">rdfs:label *</label>
            <input
              id="create-class-name"
              v-model="className"
              class="form-input ui-input"
              type="text"
              :placeholder="t('create_class.name_placeholder')"
              :data-tooltip="t('editor_tooltips.create_class_name')"
              :disabled="submitting"
              :aria-invalid="validationError?.field === 'name' ? 'true' : undefined"
              :aria-describedby="validationError?.field === 'name' ? 'create-class-name-error' : undefined"
              @keyup.enter="submit"
            />
            <span
              v-if="validationError?.field === 'name'"
              id="create-class-name-error"
              class="ui-error-text"
              role="alert"
            >{{ validationError.message }}</span>
          </div>

          <!-- rdfs:comment -->
          <div class="form-field">
            <label class="form-label ui-label" for="create-class-comment">rdfs:comment</label>
            <textarea
              id="create-class-comment"
              v-model="description"
              class="form-textarea form-input ui-textarea"
              :placeholder="t('create_class.description_placeholder')"
              :data-tooltip="t('editor_tooltips.create_class_comment')"
              :disabled="submitting"
            ></textarea>
          </div>

          <!-- Subclass of (multiple inheritance) -->
          <div class="form-field">
            <label class="form-label ui-label" for="create-class-parents">{{ t('create_class.subclass_of') }}</label>
            <select
              id="create-class-parents"
              v-model="selectedParents"
              class="form-select form-input ui-select"
              multiple
              :data-tooltip="t('editor_tooltips.create_class_parents')"
              :disabled="submitting"
              :aria-describedby="'create-class-parents-hint'"
            >
              <option v-for="option in parentOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <span id="create-class-parents-hint" class="ui-help">{{ t('create_class.parents_hint') }}</span>
          </div>

          <!-- Flags -->
          <div class="form-checks">
            <Checkbox v-model="isAbstract" :label="t('create_class.abstract')" :tooltip="t('editor_tooltips.create_class_abstract')" :disabled="submitting" />
            <Checkbox v-model="isDeprecated" :label="t('create_class.deprecated')" :tooltip="t('editor_tooltips.create_class_deprecated')" :disabled="submitting" />
          </div>
        </div>

        <!-- Footer actions -->
        <div class="ui-form-actions">
          <GhostButton :disabled="submitting" :data-tooltip="t('editor_tooltips.dialog_cancel')" @click="$emit('close')">{{ t('common.cancel') }}</GhostButton>
          <PrimaryButton :loading="submitting" :disabled="submitting" :data-tooltip="t('editor_tooltips.dialog_create')" @click="submit">
            {{ submitting ? t('common.creating') : t('common.create') }}
          </PrimaryButton>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// @aif — Migrated from Apollo GraphQL `CREATE_CLASS_MUTATION` to REST
// `POST /api/v1/ontologies/:id/classes` per ADR-DES.API.rest-graphql-mutation-boundary.md.
import { createClass } from '@/api/ontology'
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { X } from '@lucide/vue'
import { computed, ref, watch } from 'vue'

const props = defineProps<{
  open: boolean
  ontologyId: string
  availableClasses?: Array<{ id: string; label: string }>
  initialParentId?: string | null
}>()
const emit = defineEmits<{ close: []; created: [className: string] }>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

const className = ref('')
const selectedParents = ref<string[]>([])
const description = ref('')
const isAbstract = ref(false)
const isDeprecated = ref(false)
const submitting = ref(false)
const validationError = ref<{ field: string; message: string } | null>(null)

/** Preview of the auto-generated IRI based on the class name. */
const classIriPreview = computed(() => {
  const trimmed = className.value.trim()
  return trimmed
    ? `https://vedo-hub.ru/ontologies/${props.ontologyId}/${trimmed.replace(/\s+/g, '_')}`
    : ''
})

/** Parent choices: owl:Thing plus existing classes from the current ontology. */
const parentOptions = computed(() => {
  const options = [{ value: 'owl:Thing', label: 'owl:Thing' }]
  const seen = new Set(options.map((option) => option.value))
  for (const cls of props.availableClasses ?? []) {
    if (!cls.id || seen.has(cls.id)) continue
    seen.add(cls.id)
    options.push({ value: cls.id, label: cls.label || cls.id })
  }
  return options
})

function onOverlayClick() {
  // modal — do not close on overlay click
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return
    const preferred = props.initialParentId
    selectedParents.value =
      preferred && parentOptions.value.some((option) => option.value === preferred)
        ? [preferred]
        : []
  },
  { immediate: true }
)

const modalRef = ref<HTMLElement | null>(null)

useModalFocus(() => props.open, { container: modalRef, onClose: () => emit('close') })

async function submit(): Promise<void> {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'CreateClass.submitted',
      className: className.value,
      ontologyId: props.ontologyId,
      isAbstract: isAbstract.value,
      isDeprecated: isDeprecated.value,
      ts: new Date().toISOString()
    })
  )

  validationError.value = null

  if (!className.value.trim()) {
    validationError.value = {
      field: 'name',
      message: t('create_class.name_required')
    }
    return
  }

  submitting.value = true
  try {
    const label = className.value.trim()
    const result = await createClass({
      ontologyId: props.ontologyId,
      id: label.replace(/\s+/g, '_'),
      label,
      parents: [...selectedParents.value],
      comment: description.value.trim() || undefined
    })

    console.debug(
      JSON.stringify({
        level: 'debug',
        msg: 'CreateClass.success',
        className: className.value,
        classId: result.id,
        ts: new Date().toISOString()
      })
    )
    emit('created', className.value)
    reset()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    addError('CREATE-CLASS-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'CreateClass.failed',
        error: msg,
        ts: new Date().toISOString()
      })
    )
  } finally {
    submitting.value = false
  }
}

function reset(): void {
  className.value = ''
  selectedParents.value = []
  description.value = ''
  isAbstract.value = false
  isDeprecated.value = false
  validationError.value = null
}
</script>

<style scoped>
.dialog-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, var(--background) 78%, transparent);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--space-4);
  z-index: var(--z-modal);
}

.dialog-card {
  position: relative;
  width: min(calc(100vw - 32px), 640px);
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface-overlay);
  color: var(--text-primary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-xl);
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  font-family: var(--font-family-sans);
}

.dialog-close {
  position: absolute;
  top: var(--space-3);
  right: var(--space-3);
}

.dialog-header {
  margin: 0;
  padding-right: var(--space-8);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  font-family: var(--font-family-heading);
  letter-spacing: -0.015em;
  color: var(--text-primary);
  line-height: var(--line-height-tight);
}

.dialog-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-checks {
  display: flex;
  gap: var(--space-6);
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .dialog-card {
    padding: var(--space-4);
  }
}
</style>
