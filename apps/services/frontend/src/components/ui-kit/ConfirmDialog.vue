<!-- @ctx: UI-Kit ConfirmDialog — destructive-action confirmation with optional typed confirmation -->
<template>
  <Dialog
    :open="open"
    :title="title"
    :description="description"
    size="sm"
    :modal="true"
    :dialog-name="testId"
    @close="onCancel"
  >
    <div v-if="requireTyped" class="confirm-dialog__typed">
      <label class="confirm-dialog__label" :for="inputId">
        {{ t('confirm_dialog.typed_label', { text: requireTyped }) }}
      </label>
      <input
        :id="inputId"
        v-model="typedValue"
        class="confirm-dialog__input"
        type="text"
        autocomplete="off"
        :data-testid="`${testId}-input`"
        :data-tooltip="t('editor_tooltips.confirm_typed_input', { text: requireTyped })"
        :aria-invalid="!typedMatches"
        :aria-describedby="!typedMatches ? `${inputId}-hint` : undefined"
        @keyup.enter="onConfirm"
      />
      <p v-if="!typedMatches" :id="`${inputId}-hint`" class="confirm-dialog__hint" role="status">
        {{ t('confirm_dialog.typed_mismatch', { text: requireTyped }) }}
      </p>
    </div>

    <template #footer>
      <button
        type="button"
        class="confirm-dialog__btn confirm-dialog__btn--ghost"
        :data-testid="`${testId}-cancel`"
        :data-tooltip="t('editor_tooltips.confirm_cancel')"
        :disabled="busy"
        @click="onCancel"
      >
        {{ cancelLabel || t('common.cancel') }}
      </button>
      <button
        type="button"
        :class="['confirm-dialog__btn', danger ? 'confirm-dialog__btn--danger' : 'confirm-dialog__btn--primary']"
        :data-testid="`${testId}-confirm`"
        :data-tooltip="t('editor_tooltips.confirm_submit')"
        :disabled="busy || !typedMatches"
        :aria-busy="busy"
        @click="onConfirm"
      >
        {{ confirmLabel || t('common.confirm') }}
      </button>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import Dialog from '@/components/ui-kit/Dialog.vue'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, ref, useId, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    title: string
    description?: string
    confirmLabel?: string
    cancelLabel?: string
    danger?: boolean
    requireTyped?: string
    busy?: boolean
    testId?: string
  }>(),
  {
    description: '',
    confirmLabel: '',
    cancelLabel: '',
    danger: true,
    requireTyped: '',
    busy: false,
    testId: 'confirm-dialog'
  }
)

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const { t } = useI18n()
const inputId = useId()
const typedValue = ref('')
const typedMatches = computed(() => !props.requireTyped || typedValue.value === props.requireTyped)

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) typedValue.value = ''
  }
)

function onConfirm(): void {
  if (props.busy || !typedMatches.value) return
  logUiEvent('ui.confirm_dialog.confirm', { dialog: props.testId }, 'debug')
  emit('confirm')
}

function onCancel(): void {
  logUiEvent('ui.confirm_dialog.cancel', { dialog: props.testId }, 'debug')
  emit('cancel')
}
</script>

<style scoped>
.confirm-dialog__typed {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4) var(--space-6);
}

.confirm-dialog__label {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.confirm-dialog__input {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--foreground);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-sm);
}

.confirm-dialog__input[aria-invalid='true'] {
  border-color: var(--destructive-text);
}

.confirm-dialog__hint {
  margin: 0;
  color: var(--destructive-text);
  font-size: var(--font-size-xs);
}

.confirm-dialog__btn {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.confirm-dialog__btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.confirm-dialog__btn--ghost {
  background-color: color-mix(in srgb, var(--card) 72%, var(--surface-sunken));
  border-color: var(--border-subtle);
  color: var(--text-primary);
}

.confirm-dialog__btn--primary {
  background: var(--primary);
  color: var(--primary-foreground);
}

.confirm-dialog__btn--danger {
  background: var(--destructive);
  color: var(--destructive-foreground, var(--foreground));
}
</style>
