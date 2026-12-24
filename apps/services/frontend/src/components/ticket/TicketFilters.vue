<!-- @hlv:artifact code-frontend implements spec-gui-ticket-001 -->
<!-- @ctx: Ticket filters — status, category, date range filtering -->
<!-- @hlv:sec [INPUT_VALIDATION] — filter values validated against known enums -->

<template>
  <div class="ticket-filters" role="search" :aria-label="t('tickets.filters_label')">
    <div class="ticket-filters__row">
      <!-- Status filter -->
      <div class="ticket-filters__group">
        <label for="filter-status" class="ticket-filters__label">{{ t('tickets.filters_status') }}</label>
        <select
          id="filter-status"
          :value="modelValue.status"
          @change="onStatusChange"
          class="ticket-filters__select"
        >
          <option value="">{{ t('tickets.filters_all') }}</option>
          <option v-for="s in statuses" :key="s" :value="s">{{ statusLabels[s] }}</option>
        </select>
      </div>

      <!-- Category filter -->
      <div class="ticket-filters__group">
        <label for="filter-category" class="ticket-filters__label">{{ t('tickets.filters_category') }}</label>
        <select
          id="filter-category"
          :value="modelValue.category"
          @change="onCategoryChange"
          class="ticket-filters__select"
        >
          <option value="">{{ t('tickets.filters_all') }}</option>
          <option v-for="c in categories" :key="c" :value="c">{{ catLabels[c] }}</option>
        </select>
      </div>

      <!-- Date range filter -->
      <div class="ticket-filters__group">
        <label for="filter-date-from" class="ticket-filters__label">{{ t('tickets.filters_from') }}</label>
        <input
          id="filter-date-from"
          type="date"
          :value="modelValue.dateFrom"
          @change="onDateFromChange"
          class="ticket-filters__input"
        />
      </div>

      <div class="ticket-filters__group">
        <label for="filter-date-to" class="ticket-filters__label">{{ t('tickets.filters_to') }}</label>
        <input
          id="filter-date-to"
          type="date"
          :value="modelValue.dateTo"
          @change="onDateToChange"
          class="ticket-filters__input"
        />
      </div>

      <!-- Clear filters -->
      <button class="ticket-filters__clear" @click="onClear" :aria-label="t('tickets.filters_clear_label')">
        {{ t('tickets.filters_clear') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const { t } = useI18n()

const props = defineProps<{
  modelValue: {
    status: string
    category: string
    dateFrom: string
    dateTo: string
  }
}>()

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, string>]
}>()

const statuses = ['new', 'in_review', 'in_progress', 'resolved', 'closed', 'reopened'] as const
const categories = ['bug', 'performance', 'question', 'feature', 'documentation', 'access'] as const

const statusLabels = computed<Record<string, string>>(() => ({
  new: t('tickets.status_new'),
  in_review: t('tickets.status_in_review'),
  in_progress: t('tickets.status_in_progress'),
  resolved: t('tickets.status_resolved'),
  closed: t('tickets.status_closed'),
  reopened: t('tickets.status_reopened')
}))

const catLabels = computed<Record<string, string>>(() => ({
  bug: t('tickets.cat_bug'),
  performance: t('tickets.cat_performance'),
  question: t('tickets.cat_question'),
  feature: t('tickets.cat_feature'),
  documentation: t('tickets.cat_documentation'),
  access: t('tickets.cat_access')
}))

function onStatusChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:modelValue', { ...props.modelValue, status: target.value })
}

function onCategoryChange(event: Event) {
  const target = event.target as HTMLSelectElement
  emit('update:modelValue', { ...props.modelValue, category: target.value })
}

function onDateFromChange(event: Event) {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', { ...props.modelValue, dateFrom: target.value })
}

function onDateToChange(event: Event) {
  const target = event.target as HTMLInputElement
  emit('update:modelValue', { ...props.modelValue, dateTo: target.value })
}

function onClear() {
  emit('update:modelValue', { status: '', category: '', dateFrom: '', dateTo: '' })
}
</script>

<style scoped>
.ticket-filters {
  padding: var(--space-4);
  background: var(--surface-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
}

.ticket-filters__row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  align-items: flex-end;
}

.ticket-filters__group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.ticket-filters__label {
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-secondary);
}

.ticket-filters__select,
.ticket-filters__input {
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

.ticket-filters__select:hover,
.ticket-filters__input:hover {
  border-color: var(--primary-border);
}

.ticket-filters__select:focus-visible,
.ticket-filters__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.ticket-filters__clear {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  font-family: var(--font-family-sans);
  background: transparent;
  cursor: pointer;
  color: var(--text-primary);
  margin-left: auto;
  transition: background-color var(--transition-fast);
}

.ticket-filters__clear:hover {
  background: var(--surface-hover);
}

.ticket-filters__clear:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}
</style>
