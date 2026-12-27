<!-- @m4 — Create Class Dialog -->
<!-- @hlv:artifact create-class-dialog implements GUI-OW-001 -->
<template>
  <Teleport to="body">
    <div v-if="open" class="dialog-overlay" role="dialog" aria-modal="true" aria-labelledby="create-class-dialog-title" @click.self="onOverlayClick">
      <div ref="modalRef" class="dialog-card" tabindex="-1">
        <!-- Close button — absolute top-right -->
        <button class="dialog-close" :aria-label="t('common.close')" @click="$emit('close')">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 4l8 8M12 4l-8 8" />
          </svg>
        </button>

        <!-- Header -->
        <h2 id="create-class-dialog-title" class="dialog-header">{{ t('create_class.title') }}</h2>

        <!-- Form body -->
        <div class="dialog-form">
          <!-- Class IRI — readonly, auto-generated -->
          <div class="form-field">
            <span id="create-class-iri-label" class="ff-label">{{ t('create_class.class_iri') }}</span>
            <div
              id="create-class-iri"
              class="ff-input ff-input--disabled"
              role="textbox"
              aria-readonly="true"
              aria-labelledby="create-class-iri-label"
              aria-describedby="create-class-iri-hint"
            >
              <span class="ff-placeholder">{{ classIriPreview || t('create_class.iri_placeholder') }}</span>
            </div>
            <span id="create-class-iri-hint" class="ff-hint">{{ t('create_class.iri_hint') }}</span>
          </div>

          <!-- rdfs:label * -->
          <div class="form-field">
            <label class="ff-label" for="create-class-name">rdfs:label *</label>
            <input
              id="create-class-name"
              v-model="className"
              class="ff-input form-input"
              type="text"
              :placeholder="t('create_class.name_placeholder')"
              :disabled="submitting"
              :aria-invalid="validationError?.field === 'name' ? 'true' : undefined"
              :aria-describedby="validationError?.field === 'name' ? 'create-class-name-error' : undefined"
              @keyup.enter="submit"
            />
            <span
              v-if="validationError?.field === 'name'"
              id="create-class-name-error"
              class="ff-error"
              role="alert"
            >{{ validationError.message }}</span>
          </div>

          <!-- rdfs:comment -->
          <div class="form-field">
            <label class="ff-label" for="create-class-comment">rdfs:comment</label>
            <textarea
              id="create-class-comment"
              v-model="description"
              class="ff-input ff-textarea"
              :placeholder="t('create_class.description_placeholder')"
              :disabled="submitting"
            ></textarea>
          </div>

          <!-- Subclass of (multiple inheritance) -->
          <div class="form-field">
            <label class="ff-label" for="create-class-parents">{{ t('create_class.subclass_of') }}</label>
            <select
              id="create-class-parents"
              v-model="selectedParents"
              class="ff-input ff-multiselect"
              multiple
              :disabled="submitting"
              :aria-describedby="'create-class-parents-hint'"
            >
              <option v-for="option in parentOptions" :key="option.value" :value="option.value">
                {{ option.label }}
              </option>
            </select>
            <span id="create-class-parents-hint" class="ff-hint">{{ t('create_class.parents_hint') }}</span>
          </div>

          <!-- Flags -->
          <div class="form-checks">
            <label class="check-item" :class="{ 'check-item--disabled': submitting }">
              <span class="check-box" aria-hidden="true">
                <svg v-if="isAbstract" width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M2 5l2 2 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </span>
              <input v-model="isAbstract" type="checkbox" class="check-input" :disabled="submitting" />
              <span class="check-label">{{ t('create_class.abstract') }}</span>
            </label>
            <label class="check-item" :class="{ 'check-item--disabled': submitting }">
              <span class="check-box" aria-hidden="true">
                <svg v-if="isDeprecated" width="10" height="10" viewBox="0 0 10 10" fill="none">
                  <path d="M2 5l2 2 4-4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
              </span>
              <input v-model="isDeprecated" type="checkbox" class="check-input" :disabled="submitting" />
              <span class="check-label">{{ t('create_class.deprecated') }}</span>
            </label>
          </div>
        </div>

        <!-- Footer actions -->
        <div class="dialog-actions">
          <button class="btn btn--ghost" :disabled="submitting" @click="$emit('close')">{{ t('common.cancel') }}</button>
          <button class="btn btn--primary" :disabled="submitting" @click="submit">
            <span v-if="submitting" class="btn-spinner"></span>
            {{ submitting ? t('common.creating') : t('common.create') }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
// @aif — Migrated from Apollo GraphQL `CREATE_CLASS_MUTATION` to REST
// `POST /api/v1/ontologies/:id/classes` per ADR-DES.API.rest-graphql-mutation-boundary.md.
import { createClass } from '@/api/ontology'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { useModalFocus } from '@/composables/useModalFocus'
import { computed, ref } from 'vue'

const props = defineProps<{
  open: boolean
  ontologyId: string
  availableClasses?: Array<{ id: string; label: string }>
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
  display: flex;
  align-items: center;
  justify-content: center;
  width: var(--control-height-md);
  height: var(--control-height-md);
  border: none;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}

.dialog-close:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.dialog-close:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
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

.form-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.ff-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.ff-input {
  display: flex;
  align-items: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  outline: none;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.ff-input::placeholder,
.ff-placeholder {
  color: var(--text-muted);
  font-size: var(--font-size-base);
}

.ff-input:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.ff-input:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: var(--focus-ring);
}

.ff-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ff-input:disabled,
.ff-input--disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  opacity: 1;
  cursor: not-allowed;
}

.ff-placeholder {
  font-size: var(--font-size-base);
}

.ff-textarea {
  min-height: 96px;
  padding: var(--space-3);
  resize: vertical;
  align-items: flex-start;
}

.ff-multiselect {
  min-height: 96px;
  padding: var(--space-2);
  align-items: flex-start;
}

.ff-hint {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  line-height: var(--line-height-normal);
}

.ff-error {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
  line-height: var(--line-height-normal);
}

.ff-select-wrapper {
  position: relative;
  display: flex;
}

.ff-select {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-8) 0 var(--space-3);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background-color: color-mix(in srgb, var(--surface-sunken) 62%, var(--card));
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  outline: none;
  appearance: none;
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    box-shadow var(--transition-fast);
}

.ff-select:hover:not(:disabled) {
  border-color: var(--border-strong);
}

.ff-select:focus {
  outline: none;
  border-color: var(--border-focus);
  box-shadow: var(--focus-ring);
}

.ff-select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ff-select:disabled {
  background-color: var(--disabled-bg);
  color: var(--disabled-fg);
  border-color: var(--disabled-border);
  opacity: 1;
  cursor: not-allowed;
}

.ff-select-chevron {
  position: absolute;
  right: var(--space-3);
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
  color: var(--text-muted);
}

.form-checks {
  display: flex;
  gap: var(--space-6);
  flex-wrap: wrap;
}

.check-item {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-height: var(--control-height-sm);
  cursor: pointer;
  user-select: none;
}

.check-item--disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.check-input {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
}

.check-box {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--border-default);
  border-radius: var(--radius-sm);
  background: var(--surface-sunken);
  color: var(--primary-foreground);
  flex-shrink: 0;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.check-input:focus-visible + .check-box {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.check-input:checked + .check-box,
.check-item:has(.check-input:checked) .check-box {
  background: var(--primary);
  border-color: var(--primary);
}

.check-box::after {
  content: "";
  width: 5px;
  height: 9px;
  border-right: 2px solid var(--primary-foreground);
  border-bottom: 2px solid var(--primary-foreground);
  transform: rotate(45deg) translate(-1px, -1px) scale(0);
}

.check-input:checked + .check-box::after,
.check-item:has(.check-input:checked) .check-box::after {
  transform: rotate(45deg) translate(-1px, -1px) scale(1);
}

.check-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-normal);
  color: var(--text-primary);
}

.dialog-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding-top: var(--space-4);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.005em;
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.btn--primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.btn--ghost {
  background: transparent;
  border-color: var(--border-default);
  color: var(--text-primary);
}

.btn--ghost:hover:not(:disabled) {
  background: var(--surface-hover);
}

.btn-spinner {
  width: 14px;
  height: 14px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .btn-spinner { animation: none; }
}

@media (max-width: 640px) {
  .dialog-card {
    padding: var(--space-4);
  }
}
</style>
