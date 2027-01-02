<!-- @ctx: LLM policy indicator for query AI surface — visibility/provider status with accessible tooltip -->
<template>
  <span
    class="llm-policy-indicator"
    :class="`llm-policy-indicator--${tone}`"
    :title="tooltip"
    :data-testid="testid"
    role="status"
  >
    <span aria-hidden="true">{{ icon }}</span>
    <span>{{ label }}</span>
  </span>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    externalProvider?: boolean
    visibility?: string
    providerName?: string
    blocked?: boolean
    testid?: string
  }>(),
  {
    externalProvider: false,
    visibility: 'private',
    providerName: '',
    blocked: false,
    testid: 'llm-policy-indicator'
  }
)
const { t } = useI18n()

const tone = computed(() => {
  if (props.blocked) return 'blocked'
  if (!props.externalProvider) return 'local'
  if (props.visibility === 'public') return 'public'
  return 'warning'
})
const icon = computed(() =>
  tone.value === 'local' ? '🏠' : tone.value === 'blocked' ? '🔒' : '🌐'
)
const label = computed(() =>
  tone.value === 'local'
    ? t('sparql.policy_local')
    : tone.value === 'blocked'
      ? t('sparql.policy_blocked')
      : t('sparql.policy_external', { provider: props.providerName || 'LLM' })
)
const tooltip = computed(() =>
  t('sparql.policy_tooltip', {
    visibility: props.visibility,
    provider: props.providerName || 'LLM'
  })
)
</script>

<style scoped>
.llm-policy-indicator {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding: var(--space-1) var(--space-2);
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
  background: var(--surface-tertiary);
  border: 1px solid var(--border-default);
}

.llm-policy-indicator--public { color: var(--status-success); border-color: var(--status-success); }
.llm-policy-indicator--local { color: var(--text-secondary); }
.llm-policy-indicator--warning { color: var(--status-warning); border-color: var(--status-warning); }
.llm-policy-indicator--blocked { color: var(--status-error); border-color: var(--status-error); }
</style>
