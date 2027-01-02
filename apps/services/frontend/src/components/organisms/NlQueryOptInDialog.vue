<!-- @ctx: Explicit NL query consent dialog — AC-3 confirmation checkbox gates Allow -->
<template>
  <Dialog
    :open="open"
    :title="t('sparql.nl_dialog_title')"
    :description="warning"
    size="md"
    dialog-name="nl-query-consent"
    @close="$emit('cancel')"
  >
    <div class="nl-dialog">
      <p class="nl-dialog__meta">{{ t('sparql.nl_dialog_ontology', { ontology: ontologyName }) }}</p>
      <p class="nl-dialog__meta">{{ t('sparql.nl_dialog_visibility', { visibility }) }}</p>
      <p class="nl-dialog__meta">{{ t('sparql.nl_dialog_provider', { provider: providerName }) }}</p>
      <Checkbox
        v-model="confirmed"
        :label="t('sparql.nl_dialog_checkbox')"
        testid="nl-query-opt-in-checkbox"
      />
    </div>
    <template #footer>
      <GhostButton data-testid="nl-query-opt-in-cancel" @click="$emit('cancel')">
        {{ t('sparql.nl_dialog_cancel') }}
      </GhostButton>
      <PrimaryButton
        data-testid="nl-query-opt-in-allow"
        :disabled="!confirmed"
        @click="$emit('allow')"
      >
        {{ t('sparql.nl_dialog_allow') }}
      </PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import Checkbox from '@/components/ui-kit/Checkbox.vue'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { computed, ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    open: boolean
    ontologyName?: string
    visibility?: string
    providerName?: string
  }>(),
  { ontologyName: '', visibility: 'private', providerName: '' }
)

defineEmits<{ allow: []; cancel: [] }>()
const { t } = useI18n()
const confirmed = ref(false)
const warning = computed(() =>
  t('sparql.nl_dialog_warning', { provider: props.providerName || 'LLM' })
)
watch(
  () => props.open,
  () => {
    confirmed.value = false
  }
)
</script>

<style scoped>
.nl-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.nl-dialog__meta {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}
</style>
