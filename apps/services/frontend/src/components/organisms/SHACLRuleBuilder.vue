<!-- SHACLRuleBuilder.vue -->
<template>
  <div class="shacl-builder" role="region" :aria-label="t('shacl.builder_label')">
    <div class="shacl-builder__toolbar">
      <PrimaryButton @click="$emit('run-validation')">{{ t('shacl.run_validation') }}</PrimaryButton>
    </div>
    <div class="shacl-builder__tree">
      <ExpandableSection v-for="rule in rules" :key="rule.id" :title="rule.name" :badge="rule.severity">
        <dl class="shacl-builder__rule">
          <dt>{{ t('shacl.target') }}</dt>
          <dd>{{ rule.target }}</dd>
          <dt>{{ t('shacl.condition') }}</dt>
          <dd><code>{{ rule.condition }}</code></dd>
          <dt>{{ t('shacl.action') }}</dt>
          <dd>{{ rule.action }}</dd>
        </dl>
      </ExpandableSection>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import ExpandableSection from '../ui-kit/ExpandableSection.vue'
import PrimaryButton from '../ui-kit/PrimaryButton.vue'

const { t } = useI18n()

defineProps<{
  rules: Array<{
    id: string
    name: string
    severity: string
    target: string
    condition: string
    action: string
  }>
}>()
defineEmits<{ 'run-validation': [] }>()
</script>

<style scoped>
.shacl-builder { padding: var(--space-4); }
.shacl-builder__toolbar { margin-bottom: var(--space-4); }
.shacl-builder__tree { display: flex; flex-direction: column; gap: var(--space-2); }
.shacl-builder__rule { display: flex; flex-direction: column; gap: var(--space-1); padding: var(--space-2) 0; font-size: var(--font-size-sm); }
.shacl-builder__rule dt { font-size: var(--font-size-xs); color: var(--text-muted); }
.shacl-builder__rule dd code { font-family: var(--font-family-mono); background: var(--surface-secondary); padding: var(--space-1) var(--space-2); border-radius: var(--radius-sm); }
</style>
