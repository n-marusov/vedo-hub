<!-- ValidationReport.vue -->
<template>
  <div class="validation-report" role="region" :aria-label="t('validation.report_label')">
    <div class="validation-report__summary">
      <Badge :text="t('validation.passed', { count: String(summary.passed) })" variant="success" />
      <Badge :text="t('validation.failed', { count: String(summary.failed) })" variant="error" />
      <Badge :text="t('validation.warnings', { count: String(summary.warnings) })" variant="warning" />
      <span class="validation-report__total">{{ t('validation.total', { count: String(summary.total_rules) }) }}</span>
    </div>
    <table class="validation-report__table">
      <thead>
        <tr>
          <th scope="col">{{ t('validation.col_rule') }}</th>
          <th scope="col">{{ t('validation.col_severity') }}</th>
          <th scope="col">{{ t('validation.col_focus') }}</th>
          <th scope="col">{{ t('validation.col_message') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="result in results" :key="result.rule_id">
          <td>{{ result.rule_name }}</td>
          <td><Badge :text="result.severity" :variant="result.severity === 'error' ? 'error' : 'warning'" /></td>
          <td><code>{{ result.focus_node }}</code></td>
          <td>{{ result.message }}</td>
        </tr>
      </tbody>
    </table>
    <div v-if="!results.length" class="validation-report__empty">
      {{ t('validation.all_passed') }}
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import Badge from '../ui-kit/Badge.vue'

const { t } = useI18n()

defineProps<{
  summary: { total_rules: number; passed: number; failed: number; warnings: number }
  results: Array<{
    rule_id: string
    rule_name: string
    severity: string
    focus_node: string
    message: string
  }>
}>()
</script>

<style scoped>
.validation-report { padding: var(--space-4); }
.validation-report__summary { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-4); }
.validation-report__total { font-size: var(--font-size-sm); color: var(--text-secondary); }
.validation-report__table { font-size: var(--font-size-sm); }
.validation-report__table th, .validation-report__table td { padding: var(--space-2); border-bottom: 1px solid var(--border-default); text-align: left; }
.validation-report__empty { padding: var(--space-8); text-align: center; color: var(--status-success); font-weight: var(--font-weight-medium); }
</style>
