<!-- @ctx: Sponsorship panel — tier selection and sponsor action with unavailable/error states -->
<template>
  <Panel
    class="sponsorship-panel"
    data-testid="sponsorship-panel"
    :aria-label="t('social.sponsorship_label')"
    :title="t('social.sponsorship_title', { author: authorName || '—' })"
  >
    <div class="sponsorship-panel__body">
      <p v-if="unavailable" class="ui-help" role="status" data-testid="sponsorship-unavailable">
        {{ t("social.sponsorship_unavailable") }}
      </p>
      <p v-else-if="error" class="ui-error-text" role="alert">
        {{ error }}
      </p>
      <template v-else>
        <div class="ui-choice-list sponsorship-panel__tiers" role="radiogroup" :aria-label="t('social.sponsorship_tiers')">
          <Radio
            v-for="tier in tiers"
            :key="tier.id"
            v-model="selectedTier"
            class="sponsorship-panel__tier"
            name="sponsorship-tier"
            :value="tier.id"
            :label="`${tier.label} — ${tier.amount}`"
            :data-testid="`sponsorship-tier-${tier.id}`"
            :disabled="disabled || processing"
          />
        </div>
        <div class="ui-form-actions sponsorship-panel__actions">
          <PrimaryButton
            data-testid="sponsorship-submit"
            :loading="processing"
            :disabled="disabled || processing || !selectedTier"
            @click="submit"
          >
            {{ processing ? t("social.sponsorship_processing") : t("social.sponsorship_submit") }}
          </PrimaryButton>
        </div>
      </template>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Radio from '@/components/ui-kit/Radio.vue'
import { useI18n } from '@/composables/useI18n'
import { ref, watch } from 'vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    authorName?: string
    tiers?: Array<{ id: string; label: string; amount: string }>
    unavailable?: boolean
    disabled?: boolean
    processing?: boolean
    error?: string | null
  }>(),
  {
    authorName: '',
    tiers: () => [],
    unavailable: false,
    disabled: false,
    processing: false,
    error: null
  }
)

const emit = defineEmits<{
  sponsor: [tierId: string]
}>()

const selectedTier = ref('')

watch(
  () => props.tiers,
  (tiers) => {
    if (!selectedTier.value && tiers.length > 0) {
      selectedTier.value = tiers[0].id
    }
  },
  { immediate: true }
)

function submit(): void {
  if (!selectedTier.value) return
  emit('sponsor', selectedTier.value)
}
</script>

<style scoped>
.sponsorship-panel__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.sponsorship-panel__tiers {
  flex-direction: row;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-4);
}

.sponsorship-panel__actions {
  justify-content: flex-start;
  padding-top: 0;
}
</style>
