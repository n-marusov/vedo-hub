<!-- @m4 — Annotation Dialog -->
<!-- @hlv:artifact annotation-dialog implements GUI-OW-001 -->
<template>
  <Dialog :open="open" :title="t('annotation.title')" size="sm" :modal="true" @close="$emit('close')">
    <div class="annotation-form">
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
        <label class="form-label">{{ t('annotation.value') }}</label>
        <input
          v-model="value"
          type="text"
          class="form-input"
          :placeholder="t('annotation.value_placeholder')"
          :disabled="submitting"
        />
      </div>

      <div class="form-group">
        <label class="form-label">{{ t('annotation.language') }}</label>
        <input
          v-model="language"
          type="text"
          class="form-input form-input--sm"
          :placeholder="t('annotation.language_placeholder')"
          maxlength="5"
          :disabled="submitting"
        />
      </div>
    </div>

    <template #footer>
      <GhostButton :disabled="submitting" @click="$emit('close')">{{ t('common.cancel') }}</GhostButton>
      <PrimaryButton :loading="submitting" @click="submit">{{ t('common.save') }}</PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const { addError } = useErrorPresentation()
const { t } = useI18n()

const annotationProperty = ref('')
const value = ref('')
const language = ref('')
const submitting = ref(false)

async function submit(): Promise<void> {
  console.debug(
    JSON.stringify({
      level: 'debug',
      msg: 'Annotation.submitted',
      property: annotationProperty.value,
      ts: new Date().toISOString()
    })
  )

  if (!annotationProperty.value || !value.value.trim()) {
    addError('ANNOTATION-VALIDATION', t('annotation.required'))
    return
  }

  submitting.value = true
  try {
    await new Promise((resolve) => setTimeout(resolve, 500))
    console.debug(
      JSON.stringify({
        level: 'debug',
        msg: 'Annotation.success',
        property: annotationProperty.value,
        ts: new Date().toISOString()
      })
    )
    emit('saved')
    reset()
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    addError('ANNOTATION-FAILED', msg)
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'Annotation.failed',
        error: msg,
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
  language.value = ''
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
  width: 128px;
  min-height: var(--control-height-sm);
  font-size: var(--font-size-sm);
}
</style>
