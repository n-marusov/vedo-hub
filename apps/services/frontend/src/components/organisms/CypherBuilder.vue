<!-- @ctx: Visual CYPHER builder — node/relationship/class selection with read-only MATCH generation -->
<template>
  <Panel
    class="cypher-builder"
    flush
    data-testid="cypher-builder"
    :aria-label="t('sparql.cypher_builder_label')"
    :title="t('sparql.cypher_builder_title')"
  >
    <template #actions>
      <GhostButton
        size="sm"
        :disabled="disabled"
        data-testid="cypher-builder-reset"
        @click="reset"
      >
        {{ t("sparql.builder_reset") }}
      </GhostButton>
    </template>

    <div class="cypher-builder__body ui-field">
      <Select
        v-model="nodeClass"
        data-testid="cypher-builder-node-class"
        :label="t('sparql.cypher_builder_node_class')"
        :disabled="disabled"
        :options="classOptions"
      />
      <Select
        v-model="relationship"
        data-testid="cypher-builder-relationship"
        :label="t('sparql.cypher_builder_relationship')"
        :disabled="disabled"
        :options="relationshipOptions"
      />
      <Select
        v-model="targetClass"
        data-testid="cypher-builder-target-class"
        :label="t('sparql.cypher_builder_target_class')"
        :disabled="disabled"
        :options="classOptions"
      />
    </div>
  </Panel>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import { computed, ref, watch } from 'vue'

const { t } = useI18n()
const props = withDefaults(
  defineProps<{
    classes?: Array<{ id: string; label: string }>
    relationshipTypes?: string[]
    disabled?: boolean
  }>(),
  { classes: () => [], relationshipTypes: () => [], disabled: false }
)
const emit = defineEmits<{ 'update:query': [query: string] }>()

const nodeClass = ref('')
const relationship = ref('')
const targetClass = ref('')

const classOptions = computed(() => [
  { value: '', label: t('sparql.cypher_builder_select_class') },
  ...props.classes.map((item) => ({ value: item.id, label: item.label }))
])
const relationshipOptions = computed(() => [
  { value: '', label: t('sparql.cypher_builder_select_relationship') },
  ...props.relationshipTypes.map((item) => ({ value: item, label: item }))
])

function escapeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_]/g, '')
}

const generatedQuery = computed(() => {
  const label = escapeId(nodeClass.value) || 'Class'
  const relation = escapeId(relationship.value)
  const target = escapeId(targetClass.value)
  const rel = relation ? `-[r:${relation}]->` : '-[r]->'
  const targetLabel = target ? `:${target}` : ''
  return `MATCH (n:${label})${rel}(m${targetLabel}) RETURN n, r, m LIMIT 100`
})

watch(generatedQuery, (query) => emit('update:query', query), { immediate: true })

function reset(): void {
  nodeClass.value = ''
  relationship.value = ''
  targetClass.value = ''
}
</script>

<style scoped>
.cypher-builder__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-3);
}
</style>
