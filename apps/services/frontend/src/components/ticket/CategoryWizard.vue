<!-- @hlv:artifact code-frontend implements spec-gui-ticket-001 -->
<!-- @ctx: Category wizard — conditional field display based on selected category -->
<!-- @hlv:sec [INPUT_VALIDATION] — category selection drives conditional validation rules -->

<template>
  <div class="category-wizard" role="group" aria-labelledby="category-wizard-title">
    <h3 id="category-wizard-title" class="category-wizard__title">{{ t('tickets.category') }}</h3>

    <div class="category-wizard__selector">
      <label for="category-select" class="sr-only">{{ t('tickets.select_category_label') }}</label>
      <select
        id="category-select"
        :value="modelValue.category"
        @change="onCategoryChange"
        class="category-wizard__select"
        :aria-invalid="showCategoryError"
        aria-describedby="category-error"
      >
        <option value="" disabled>{{ t('tickets.select_category') }}</option>
        <option v-for="cat in categories" :key="cat" :value="cat">{{ catLabels[cat] }}</option>
      </select>
      <span v-if="showCategoryError" id="category-error" class="category-wizard__error" role="alert">
        {{ t('tickets.category_required') }}
      </span>
    </div>

    <div class="category-wizard__severity">
      <label for="severity-select" class="category-wizard__label">{{ t('tickets.severity') }}</label>
      <select
        id="severity-select"
        :value="modelValue.user_severity"
        @change="onSeverityChange"
        class="category-wizard__select"
        :aria-invalid="showSeverityError"
        aria-describedby="severity-error"
      >
        <option value="" disabled>{{ t('tickets.select_severity') }}</option>
        <option v-for="sev in severities" :key="sev" :value="sev">{{ sevLabels[sev] }}</option>
      </select>
      <span v-if="showSeverityError" id="severity-error" class="category-wizard__error" role="alert">
        {{ t('tickets.severity_required') }}
      </span>
    </div>

    <!-- @ctx: conditional fields — bug requires steps_to_reproduce -->
    <!-- @hlv TICKET-UI-MISSING-STEPS -->
    <div v-if="modelValue.category === 'bug'" class="category-wizard__conditional">
      <label for="steps-reproduce" class="category-wizard__label">
        {{ t('tickets.steps_label') }} <span class="required" aria-hidden="true">*</span>
      </label>
      <textarea
        id="steps-reproduce"
        :value="modelValue.steps_to_reproduce"
        @input="onStepsInput"
        class="category-wizard__textarea"
        rows="4"
        :placeholder="t('tickets.steps_placeholder')"
        :aria-invalid="showStepsError"
        aria-describedby="steps-error"
      />
      <span v-if="showStepsError" id="steps-error" class="category-wizard__error" role="alert">
        {{ t('tickets.steps_required') }}
      </span>
    </div>

    <!-- @ctx: conditional fields — feature requires expected_behavior -->
    <!-- @hlv TICKET-UI-MISSING-EXPECTED -->
    <div v-if="modelValue.category === 'feature'" class="category-wizard__conditional">
      <label for="expected-behavior" class="category-wizard__label">
        {{ t('tickets.expected_label') }} <span class="required" aria-hidden="true">*</span>
      </label>
      <textarea
        id="expected-behavior"
        :value="modelValue.expected_behavior"
        @input="onExpectedInput"
        class="category-wizard__textarea"
        rows="4"
        :placeholder="t('tickets.expected_placeholder')"
        :aria-invalid="showExpectedError"
        aria-describedby="expected-error"
      />
      <span v-if="showExpectedError" id="expected-error" class="category-wizard__error" role="alert">
        {{ t('tickets.expected_required') }}
      </span>
    </div>

    <!-- @ctx: conditional fields — performance shows duration fields -->
    <div v-if="modelValue.category === 'performance'" class="category-wizard__conditional">
      <label for="expected-duration" class="category-wizard__label">{{ t('tickets.expected_duration') }}</label>
      <input
        id="expected-duration"
        type="text"
        :value="modelValue.expected_duration || ''"
        @input="onExpectedDurationInput"
        class="category-wizard__input"
        :placeholder="t('tickets.expected_duration_placeholder')"
      />
      <label for="actual-duration" class="category-wizard__label">{{ t('tickets.actual_duration') }}</label>
      <input
        id="actual-duration"
        type="text"
        :value="modelValue.actual_duration || ''"
        @input="onActualDurationInput"
        class="category-wizard__input"
        :placeholder="t('tickets.actual_duration_placeholder')"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const { t } = useI18n()

const props = defineProps<{
  modelValue: {
    category: string
    user_severity: string
    steps_to_reproduce: string
    expected_behavior: string
    expected_duration?: string
    actual_duration?: string
  }
  errors: {
    category?: boolean
    severity?: boolean
    steps?: boolean
    expected?: boolean
  }
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, string>]
}>()

const categories = ['bug', 'performance', 'question', 'feature', 'documentation', 'access'] as const
const severities = ['critical', 'high', 'medium', 'low'] as const

const catLabels = computed<Record<string, string>>(() => ({
  bug: t('tickets.cat_bug'),
  performance: t('tickets.cat_performance'),
  question: t('tickets.cat_question'),
  feature: t('tickets.cat_feature'),
  documentation: t('tickets.cat_documentation'),
  access: t('tickets.cat_access')
}))

const sevLabels = computed<Record<string, string>>(() => ({
  critical: t('tickets.sev_critical'),
  high: t('tickets.sev_high'),
  medium: t('tickets.sev_medium'),
  low: t('tickets.sev_low')
}))

const showCategoryError = computed(() => !!props.errors.category)
const showSeverityError = computed(() => !!props.errors.severity)
const showStepsError = computed(() => !!props.errors.steps)
const showExpectedError = computed(() => !!props.errors.expected)

function onCategoryChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:modelValue', { category: target.value })
}

function onSeverityChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:modelValue', { user_severity: target.value })
}

function onStepsInput(event: Event) {
  const target = event.target as HTMLTextAreaElement
  emit('update:modelValue', { steps_to_reproduce: target.value })
}

function onExpectedInput(event: Event) {
  const target = event.target as HTMLTextAreaElement
  emit('update:modelValue', { expected_behavior: target.value })
}

function onExpectedDurationInput(event: Event) {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', { expected_duration: target.value })
}

function onActualDurationInput(event: Event) {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', { actual_duration: target.value })
}
</script>

<style scoped>
.category-wizard {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.category-wizard__title {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
  margin: 0;
}

.category-wizard__selector,
.category-wizard__severity,
.category-wizard__conditional {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.category-wizard__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.category-wizard__select,
.category-wizard__input,
.category-wizard__textarea {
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

.category-wizard__textarea {
  min-height: 104px;
  padding: var(--space-3);
  line-height: var(--line-height-normal);
  resize: vertical;
}

.category-wizard__select:hover,
.category-wizard__input:hover,
.category-wizard__textarea:hover {
  border-color: var(--primary-border);
}

.category-wizard__select:focus-visible,
.category-wizard__input:focus-visible,
.category-wizard__textarea:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.category-wizard__select[aria-invalid='true'],
.category-wizard__textarea[aria-invalid='true'] {
  border-color: var(--border-error);
}

.category-wizard__error {
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}

.category-wizard__conditional {
  padding: var(--space-3);
  background: var(--surface-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
}

.required { color: var(--destructive-text); }
</style>
