<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism ApplyProgressModal — workflow: Confirm → Progress → Success/Error -->
<template>
  <Teleport to="body">
    <div v-if="visible" class="modal-overlay" @click.self="onOverlayClick" role="dialog" aria-modal="true" aria-label="Apply import">
      <div ref="modalRef" class="modal" tabindex="-1">
        <!-- Confirm step -->
        <div v-if="status === 'confirming'" class="modal__body">
          <h3 class="modal__title">Confirm Import</h3>
          <p class="modal__desc">
            This will import <strong>{{ totalSteps }}</strong> ontology {{ totalSteps === 1 ? 'entity' : 'entities' }}
            from the document extraction.
          </p>

          <div class="modal__summary">
            <div class="modal__summary-row">
              <span>Classes</span>
              <span class="modal__summary-value">{{ classCount }}</span>
            </div>
            <div class="modal__summary-row">
              <span>Properties</span>
              <span class="modal__summary-value">{{ propertyCount }}</span>
            </div>
            <div class="modal__summary-row">
              <span>Individuals</span>
              <span class="modal__summary-value">{{ individualCount }}</span>
            </div>
            <div class="modal__summary-row">
              <span>Updates / other</span>
              <span class="modal__summary-value">{{ otherCount }}</span>
            </div>
          </div>

          <div class="modal__field">
            <label class="modal__label" for="commit-msg">Commit message</label>
            <input
              id="commit-msg"
              :value="commitMessage"
              class="modal__input"
              placeholder="Describe the import..."
              @input="$emit('update:commitMessage', ($event.target as HTMLInputElement).value)"
            />
          </div>

          <div class="modal__footer">
            <button class="modal__btn modal__btn--secondary" type="button" @click="$emit('cancel')">
              Cancel
            </button>
            <button class="modal__btn modal__btn--primary" type="button" :disabled="!commitMessage.trim()" @click="$emit('confirm')">
              Import {{ totalSteps }} {{ totalSteps === 1 ? 'entity' : 'entities' }}
            </button>
          </div>
        </div>

        <!-- Applying step -->
        <div v-if="status === 'applying'" class="modal__body">
          <h3 class="modal__title">Importing...</h3>
          <div class="modal__progress">
            <div class="modal__progress-track">
              <div
                class="modal__progress-fill"
                :style="{ width: `${percentage}%` }"
                role="progressbar"
                :aria-valuenow="completedSteps"
                aria-valuemin="0"
                :aria-valuemax="totalSteps"
              ></div>
            </div>
            <span class="modal__progress-text">
              {{ completedSteps }} of {{ totalSteps }} steps
            </span>
          </div>
          <p class="modal__step-label">{{ currentStepLabel }}</p>
        </div>

        <!-- Success step -->
        <div v-if="status === 'success'" class="modal__body">
          <div class="modal__success-icon">
            <CheckCircle :size="48" />
          </div>
          <h3 class="modal__title modal__title--success">Import Successful</h3>
          <p class="modal__desc">
            Imported <strong>{{ applyResult?.appliedCount || totalSteps }}</strong> {{ (applyResult?.appliedCount || totalSteps) === 1 ? 'entity' : 'entities' }}.
          </p>
          <div v-if="applyResult?.commitId" class="modal__commit-link">
            <a
              :href="applyResult.commitUrl || '#'"
              class="modal__commit-hash"
              target="_blank"
              rel="noopener noreferrer"
            >
              <GitCommit :size="14" />
              Commit {{ applyResult.commitId.substring(0, 7) }}
            </a>
          </div>
          <div class="modal__footer modal__footer--center">
            <button class="modal__btn modal__btn--primary" type="button" @click="$emit('close')">
              Done
            </button>
          </div>
        </div>

        <!-- Error step -->
        <div v-if="status === 'error'" class="modal__body">
          <div class="modal__error-icon">
            <AlertCircle :size="48" />
          </div>
          <h3 class="modal__title modal__title--error">Import Failed</h3>
          <p class="modal__desc">{{ errorMessage || 'An unknown error occurred during import.' }}</p>
          <div v-if="applyResult?.appliedCount && applyResult.appliedCount > 0" class="modal__partial">
            <p class="modal__partial-text">
              Partially applied: {{ applyResult.appliedCount }} of {{ totalSteps }} steps completed.
            </p>
          </div>
          <div class="modal__footer modal__footer--center">
            <button class="modal__btn modal__btn--secondary" type="button" @click="$emit('close')">
              Close
            </button>
            <button class="modal__btn modal__btn--primary" type="button" @click="$emit('retry')">
              Retry
            </button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { useModalFocus } from '@/composables/useModalFocus'
import { AlertCircle, CheckCircle, GitCommit } from '@lucide/vue'
import { computed, ref } from 'vue'
import type { ApplyProgress, ApplyResult, SequenceStep } from '../../types/extraction'

const props = defineProps<{
  visible: boolean
  status: ApplyProgress['status']
  totalSteps: number
  completedSteps: number
  percentage: number
  currentStepLabel: string
  errorMessage?: string
  commitMessage: string
  steps?: SequenceStep[]
  applyResult?: ApplyResult | null
}>()

const emit = defineEmits<{
  confirm: []
  cancel: []
  close: []
  retry: []
  'update:commitMessage': [value: string]
}>()

// ── Summary computation ─────────────────────────────────────────────────────

const classCount = computed(
  () => props.steps?.filter((s) => s.included && s.operation === 'CREATE_CLASS').length ?? 0
)
const propertyCount = computed(
  () => props.steps?.filter((s) => s.included && s.operation === 'CREATE_PROPERTY').length ?? 0
)
const individualCount = computed(
  () => props.steps?.filter((s) => s.included && s.operation === 'CREATE_INDIVIDUAL').length ?? 0
)
const otherCount = computed(
  () =>
    props.steps?.filter(
      (s) =>
        s.included &&
        !['CREATE_CLASS', 'CREATE_PROPERTY', 'CREATE_INDIVIDUAL'].includes(s.operation)
    ).length ?? 0
)

function onOverlayClick() {
  // Only allow close on idle/success/error states — not during confirming/applying
  if (props.status === 'success' || props.status === 'error') {
    emit('close')
  }
}

const modalRef = ref<HTMLElement | null>(null)

function handleEscape(): void {
  if (props.status === 'confirming') {
    emit('cancel')
    return
  }
  onOverlayClick()
}

useModalFocus(() => props.visible, { container: modalRef, onClose: handleEscape })
</script>

<style scoped>
.modal-overlay {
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

.modal {
  width: min(520px, calc(100vw - 32px));
  max-height: 90vh;
  overflow-y: auto;
  background: var(--surface-overlay);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-xl);
  font-family: var(--font-family-sans);
}

.modal__body {
  padding: var(--space-6);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.modal__title {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.015em;
  color: var(--text-primary);
  margin: 0;
  text-align: center;
}

.modal__title--success { color: var(--success); }
.modal__title--error { color: var(--destructive-text); }

.modal__desc {
  font-size: var(--font-size-base);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
  margin: 0;
  text-align: center;
}

.modal__summary {
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  padding: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.modal__summary-row {
  display: flex;
  justify-content: space-between;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.modal__summary-value {
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.modal__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.modal__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.modal__input {
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  font-size: var(--font-size-base);
  font-family: var(--font-family-sans);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--text-primary);
  outline: none;
  transition: border-color var(--transition-fast);
}

.modal__input:hover {
  border-color: var(--primary-border);
}

.modal__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.modal__progress {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.modal__progress-track {
  width: 100%;
  height: 8px;
  background: var(--surface-tertiary);
  border-radius: var(--radius-full);
  overflow: hidden;
}

.modal__progress-fill {
  height: 100%;
  background: var(--primary);
  border-radius: var(--radius-full);
  transition: width 0.3s ease;
}

.modal__progress-text {
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.modal__step-label {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
  text-align: center;
  margin: 0;
}

.modal__success-icon,
.modal__error-icon {
  display: flex;
  justify-content: center;
  color: var(--success);
}

.modal__error-icon { color: var(--destructive-text); }

.modal__commit-link {
  display: flex;
  justify-content: center;
}

.modal__commit-hash {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-sm);
  color: var(--primary-text);
  text-decoration: none;
}

.modal__commit-hash:hover {
  background: var(--surface-hover);
}

.modal__partial {
  border: 1px solid var(--status-warning);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
  background: var(--status-warning-bg);
}

.modal__partial-text {
  font-size: var(--font-size-sm);
  color: var(--text-primary);
  margin: 0;
  text-align: center;
}

.modal__footer {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  margin-top: var(--space-2);
}

.modal__footer--center { justify-content: center; }

.modal__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.005em;
  cursor: pointer;
  border: 1px solid transparent;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.modal__btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.modal__btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.modal__btn--primary:hover:not(:disabled) { background: var(--primary-hover); }

.modal__btn--primary:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.modal__btn--secondary {
  background: transparent;
  border-color: var(--border-default);
  color: var(--text-primary);
}

.modal__btn--secondary:hover { background: var(--surface-hover); }

@media (prefers-reduced-motion: reduce) {
  .modal__progress-fill { transition: none; }
}
</style>
