<!-- @m4 — Annotation Dialog (real create-only annotation API) -->
<!-- @hlv:artifact annotation-dialog implements GUI-OW-001 -->
<template>
  <Dialog :open="open" :title="t('annotation.title')" size="sm" :modal="true" @close="$emit('close')">
    <div class="annotation-form">
      <div class="form-group">
        <span class="form-label">{{ t('annotation.target') }}</span>
        <p class="annotation-target" data-testid="dialog-annotation-target">
          {{ targetId || '—' }}
        </p>
      </div>

      <div class="form-group">
        <Select
          v-model="annotationProperty"
          class="form-select"
          :label="t('annotation.property')"
          :disabled="submitting"
          :options="[
            { value: '', label: t('annotation.select') },
            { value: 'rdfs:label', label: 'rdfs:label' },
            { value: 'rdfs:comment', label: 'rdfs:comment' },
            { value: 'rdfs:seeAlso', label: 'rdfs:seeAlso' },
            { value: 'skos:definition', label: 'skos:definition' },
            { value: 'skos:note', label: 'skos:note' }
          ]"
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="annotation-value">{{ t('annotation.value') }}</label>
        <input
          id="annotation-value"
          v-model="value"
          type="text"
          class="form-input"
          :placeholder="t('annotation.value_placeholder')"
          :disabled="submitting"
          @keyup.enter="submit"
        />
      </div>

      <p
        v-if="errorMessage"
        class="annotation-error"
        role="alert"
        data-testid="dialog-annotation-error"
      >
        {{ errorMessage }}
      </p>
    </div>

    <template #footer>
      <GhostButton :disabled="submitting" data-testid="dialog-annotation-cancel" @click="$emit('close')">
        {{ t('common.cancel') }}
      </GhostButton>
      <PrimaryButton
        :loading="submitting"
        data-testid="dialog-annotation-submit"
        @click="submit"
      >
        {{ t('common.save') }}
      </PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { createAnnotation } from '@/api/annotations'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { errorCodeOf } from '@/utils/user-facing-error'
import { ref } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    ontologyId?: string
    targetId?: string
    refName?: string
  }>(),
  { ontologyId: '', targetId: '', refName: '' }
)
const emit = defineEmits<{ close: []; saved: [] }>()

const { addError, addApiError } = useErrorPresentation()
const { t } = useI18n()

const annotationProperty = ref('')
const value = ref('')
const submitting = ref(false)
const errorMessage = ref('')

async function submit(): Promise<void> {
  errorMessage.value = ''
  if (!props.ontologyId || !props.targetId) {
    errorMessage.value = t('annotation.target_required')
    addError('ANNOTATION-VALIDATION', errorMessage.value)
    return
  }
  if (!annotationProperty.value || !value.value.trim()) {
    errorMessage.value = t('annotation.required')
    addError('ANNOTATION-VALIDATION', errorMessage.value)
    return
  }

  submitting.value = true
  try {
    await createAnnotation({
      ontologyId: props.ontologyId,
      targetId: props.targetId,
      propertyIri: annotationProperty.value,
      value: value.value.trim(),
      ref: props.refName || undefined
    })
    console.info(
      JSON.stringify({
        level: 'info',
        msg: 'Annotation.success',
        property: annotationProperty.value,
        targetId: props.targetId,
        ts: new Date().toISOString()
      })
    )
    emit('saved')
    reset()
  } catch (e) {
    const message = addApiError(e, t, 'annotation')
    errorMessage.value = message
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'Annotation.failed',
        errorCode: errorCodeOf(e),
        ts: new Date().toISOString()
      })
    )
  } finally {
    submitting.value = false
  }
}

function reset(): void {
  annotationProperty.value = ''
  value.value = ''
  errorMessage.value = ''
}
</script>

<style scoped>
.annotation-form {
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

.annotation-target {
  margin: 0;
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  color: var(--text-secondary);
  word-break: break-all;
}

.annotation-error {
  margin: 0;
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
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
</style>
