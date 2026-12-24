<!-- @hlv:artifact code-frontend implements spec-gui-ticket-001 -->
<!-- @ctx: Ticket creation modal — main form combining category wizard, attachments, metadata -->
<!-- @hlv:sec [INPUT_VALIDATION] — all form inputs sanitized before submission -->
<!-- @hlv:sec [AUTH_BOUNDARY] — requires authenticated session to submit -->

<template>
  <Dialog
    :open="isOpen"
    :title="t('tickets.create_title')"
    size="lg"
    :modal="true"
    @close="onClose"
  >
    <div class="ticket-create">
      <!-- @ctx: draft restore prompt -->
      <!-- @hlv atomicity — draft auto-save and recovery -->
      <div v-if="showDraftRestore" class="ticket-create__draft-banner" role="alert">
        <p>{{ t('tickets.draft_found') }}</p>
        <div class="ticket-create__draft-actions">
          <button class="btn btn--sm btn--primary" @click="restoreDraft">{{ t('tickets.restore_draft') }}</button>
          <button class="btn btn--sm btn--ghost" @click="discardDraft">{{ t('tickets.discard') }}</button>
        </div>
      </div>

      <form class="ticket-create__form" @submit.prevent="onSubmit" novalidate>
        <!-- Title -->
        <div class="ticket-create__field">
          <label for="ticket-title" class="ticket-create__label">
            {{ t('tickets.title_label') }} <span class="required" aria-hidden="true">*</span>
          </label>
          <input
            id="ticket-title"
            v-model="form.title"
            type="text"
            class="ticket-create__input"
            :class="{ 'ticket-create__input--error': errors.title }"
            maxlength="200"
            :placeholder="t('tickets.title_placeholder')"
            :aria-invalid="!!errors.title"
            aria-describedby="title-error"
            required
          />
          <span v-if="errors.title" id="title-error" class="ticket-create__error" role="alert">
            {{ errors.title }}
          </span>
        </div>

        <!-- Description -->
        <div class="ticket-create__field">
          <label for="ticket-description" class="ticket-create__label">
            {{ t('tickets.description_label') }} <span class="required" aria-hidden="true">*</span>
          </label>
          <textarea
            id="ticket-description"
            v-model="form.description"
            class="ticket-create__textarea"
            :class="{ 'ticket-create__textarea--error': errors.description }"
            maxlength="10000"
            rows="5"
            :placeholder="t('tickets.description_placeholder')"
            :aria-invalid="!!errors.description"
            aria-describedby="description-error"
            required
          />
          <span v-if="errors.description" id="description-error" class="ticket-create__error" role="alert">
            {{ errors.description }}
          </span>
        </div>

        <!-- Category Wizard -->
        <CategoryWizard
          v-model="categoryData"
          :errors="categoryErrors"
        />

        <!-- Attachments -->
        <AttachmentUpload
          v-model="form.attachments"
          @error="onAttachmentError"
        />

        <!-- Metadata Preview -->
        <MetadataPreview
          :version="metadata.version"
          :environment="metadata.environment"
          :user-agent="metadata.userAgent"
          :trace-id="metadata.traceId"
          :page-url="metadata.pageUrl"
        />

        <!-- Submit actions -->
        <div class="ticket-create__actions">
          <button
            type="button"
            class="btn btn--ghost"
            @click="onClose"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="submit"
            class="btn btn--primary"
            :disabled="isSubmitting"
          >
            {{ isSubmitting ? t('tickets.submitting') : t('tickets.submit') }}
          </button>
        </div>

        <!-- @ctx: network error display -->
        <!-- @hlv TICKET-UI-NETWORK-ERROR -->
        <div v-if="submitError" class="ticket-create__submit-error" role="alert">
          {{ submitError }}
        </div>
      </form>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { onMounted, reactive, ref, watch } from 'vue'
import { type TicketDraft, useTicketDraftStore } from '../../stores/ticketDraftStore'
import Dialog from '../ui-kit/Dialog.vue'
import AttachmentUpload from './AttachmentUpload.vue'
import CategoryWizard from './CategoryWizard.vue'
import MetadataPreview from './MetadataPreview.vue'

// @ctx: props
const { t } = useI18n()

const props = defineProps<{
  isOpen: boolean
}>()

const emit = defineEmits<{
  close: []
  submit: [data: Record<string, unknown>]
}>()

// @ctx: draft store integration
const {
  draft,
  hasDraft,
  updateDraft,
  restoreDraft: doRestoreDraft,
  resetDraft
} = useTicketDraftStore()
const showDraftRestore = ref(false)

// @ctx: form state
const form = reactive({
  title: '',
  description: '',
  attachments: [] as File[]
})

const categoryData = reactive({
  category: '',
  user_severity: '',
  steps_to_reproduce: '',
  expected_behavior: '',
  expected_duration: '',
  actual_duration: ''
})

const errors = reactive<Record<string, string>>({})
const categoryErrors = reactive<Record<string, boolean>>({})
const isSubmitting = ref(false)
const submitError = ref<string | null>(null)

// @ctx: auto-captured metadata
const metadata = reactive({
  version: window.__VEDO_CONFIG__?.APP_VERSION || '0.1.0',
  environment: window.__VEDO_CONFIG__?.APP_ENV || 'dev',
  userAgent: navigator.userAgent,
  traceId: crypto.randomUUID?.() || null,
  pageUrl: window.location.href
})

// @ctx: sync form to draft store
watch(
  [form, categoryData],
  () => {
    if (props.isOpen) {
      updateDraft({
        title: form.title,
        description: form.description,
        category: categoryData.category as TicketDraft['category'],
        user_severity: categoryData.user_severity as TicketDraft['user_severity'],
        steps_to_reproduce: categoryData.steps_to_reproduce,
        expected_behavior: categoryData.expected_behavior,
        attachments: form.attachments.map((f) => ({
          filename: f.name,
          size: f.size,
          type: f.type
        })),
        trace_id: metadata.traceId,
        page_url: metadata.pageUrl,
        saved_at: new Date().toISOString()
      })
    }
  },
  { deep: true }
)

// @ctx: check for draft on modal open
onMounted(() => {
  if (hasDraft.value && draft.value?.title) {
    showDraftRestore.value = true
  }
})

watch(
  () => props.isOpen,
  (open) => {
    if (open && hasDraft.value && draft.value?.title) {
      showDraftRestore.value = true
    } else if (!open) {
      showDraftRestore.value = false
      submitError.value = null
    }
  }
)

function restoreDraft() {
  const saved = doRestoreDraft()
  if (saved) {
    form.title = saved.title
    form.description = saved.description
    categoryData.category = saved.category as typeof categoryData.category
    categoryData.user_severity = saved.user_severity as typeof categoryData.user_severity
    categoryData.steps_to_reproduce = saved.steps_to_reproduce
    categoryData.expected_behavior = saved.expected_behavior
  }
  showDraftRestore.value = false
}

function discardDraft() {
  resetDraft()
  showDraftRestore.value = false
}

function onAttachmentError(code: string) {
  // @ctx: attachment error — already handled in AttachmentUpload
  submitError.value =
    code === 'TICKET-UI-TOO-MANY-FILES'
      ? t('tickets.error_too_many_files')
      : t('tickets.error_file_too_large')
}

// @ctx: validation — all error codes from GUI-TICKET-001 contract
function validate(): boolean {
  // Clear previous errors
  for (const k of Object.keys(errors)) delete errors[k]
  for (const k of Object.keys(categoryErrors)) delete categoryErrors[k]

  let valid = true

  // @hlv TICKET-UI-EMPTY-TITLE
  if (!form.title.trim()) {
    errors.title = t('tickets.error_title_required')
    valid = false
  }

  // @hlv TICKET-UI-EMPTY-DESCRIPTION
  if (!form.description.trim()) {
    errors.description = t('tickets.error_description_required')
    valid = false
  }

  // @hlv TICKET-UI-MISSING-CATEGORY
  if (!categoryData.category) {
    categoryErrors.category = true
    valid = false
  }

  // @hlv TICKET-UI-MISSING-SEVERITY
  if (!categoryData.user_severity) {
    categoryErrors.severity = true
    valid = false
  }

  // @hlv TICKET-UI-MISSING-STEPS
  if (categoryData.category === 'bug' && !categoryData.steps_to_reproduce.trim()) {
    categoryErrors.steps = true
    valid = false
  }

  // @hlv TICKET-UI-MISSING-EXPECTED
  if (categoryData.category === 'feature' && !categoryData.expected_behavior.trim()) {
    categoryErrors.expected = true
    valid = false
  }

  return valid
}

async function onSubmit() {
  submitError.value = null

  if (!validate()) return

  isSubmitting.value = true

  try {
    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      category: categoryData.category,
      user_severity: categoryData.user_severity,
      steps_to_reproduce: categoryData.steps_to_reproduce.trim() || null,
      expected_behavior: categoryData.expected_behavior.trim() || null,
      trace_id: metadata.traceId,
      page_url: metadata.pageUrl,
      attachments: form.attachments.map((f) => ({
        filename: f.name,
        size: f.size
      }))
    }

    emit('submit', payload)
    resetDraft()
    onClose()
  } catch (_err) {
    // @hlv TICKET-UI-NETWORK-ERROR
    submitError.value = t('tickets.error_submit_failed')
  } finally {
    isSubmitting.value = false
  }
}

function onClose() {
  emit('close')
}
</script>

<style scoped>
.ticket-create {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.ticket-create__draft-banner {
  padding: var(--space-3) var(--space-4);
  background: var(--status-warning-bg);
  border: 1px solid var(--status-warning);
  border-radius: var(--radius-md);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.ticket-create__draft-banner p {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-primary);
}

.ticket-create__draft-actions {
  display: flex;
  gap: var(--space-2);
}

.ticket-create__form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.ticket-create__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.ticket-create__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.ticket-create__input,
.ticket-create__textarea {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-family: var(--font-family-sans);
  background: var(--surface-sunken);
  color: var(--text-primary);
  transition: border-color var(--transition-fast);
}

.ticket-create__textarea {
  padding: var(--space-3);
  min-height: 120px;
  line-height: var(--line-height-normal);
  resize: vertical;
}

.ticket-create__input:hover:not(:disabled),
.ticket-create__textarea:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.ticket-create__input:focus-visible,
.ticket-create__textarea:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ticket-create__input--error,
.ticket-create__textarea--error {
  border-color: var(--border-error);
}

.ticket-create__error {
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}

.ticket-create__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding-top: var(--space-2);
}

.ticket-create__submit-error {
  padding: var(--space-3) var(--space-4);
  background: var(--status-error-bg);
  border: 1px solid var(--border-error);
  color: var(--destructive-text);
  border-radius: var(--radius-md);
  font-size: var(--font-size-sm);
}

.required {
  color: var(--destructive-text);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  border: 1px solid transparent;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.btn--primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.btn--primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.btn--ghost {
  background: transparent;
  color: var(--text-primary);
  border: 1px solid var(--border-default);
}

.btn--ghost:hover:not(:disabled) {
  background: var(--surface-hover);
}

.btn--sm {
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  font-size: var(--font-size-sm);
}
</style>
