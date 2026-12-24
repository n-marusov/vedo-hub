<!-- @ctx: Sponsorship panel — tier selection and sponsor action with unavailable/error states -->
<template>
	<section
		class="sponsorship-panel"
		data-testid="sponsorship-panel"
		:aria-label="t('social.sponsorship_label')"
	>
		<header class="sponsorship-panel__header">
			<h2 class="sponsorship-panel__title">
				{{ t("social.sponsorship_title", { author: authorName || "—" }) }}
			</h2>
		</header>

		<p v-if="unavailable" class="sponsorship-panel__state" role="status" data-testid="sponsorship-unavailable">
			{{ t("social.sponsorship_unavailable") }}
		</p>
		<p v-else-if="error" class="sponsorship-panel__state sponsorship-panel__state--error" role="alert">
			{{ error }}
		</p>
		<template v-else>
			<div class="sponsorship-panel__tiers" role="radiogroup" :aria-label="t('social.sponsorship_tiers')">
				<label v-for="tier in tiers" :key="tier.id" class="sponsorship-panel__tier">
					<input
						v-model="selectedTier"
						type="radio"
						name="sponsorship-tier"
						:value="tier.id"
						:data-testid="`sponsorship-tier-${tier.id}`"
						:disabled="disabled || processing"
					/>
					<span class="sponsorship-panel__tier-label">{{ tier.label }}</span>
					<span class="sponsorship-panel__amount">{{ tier.amount }}</span>
				</label>
			</div>
			<button
				type="button"
				class="sponsorship-panel__submit"
				data-testid="sponsorship-submit"
				:disabled="disabled || processing || !selectedTier"
				@click="submit"
			>
				{{ processing ? t("social.sponsorship_processing") : t("social.sponsorship_submit") }}
			</button>
		</template>
	</section>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

const { t } = useI18n()

withDefaults(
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

function submit(): void {
  if (!selectedTier.value) return
  emit('sponsor', selectedTier.value)
}
</script>

<style scoped>
.sponsorship-panel {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-2);
	padding: var(--spacing-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--surface-secondary);
}

.sponsorship-panel__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.sponsorship-panel__state {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.sponsorship-panel__state--error {
	color: var(--status-error);
}

.sponsorship-panel__tiers {
	display: flex;
	flex-wrap: wrap;
	gap: var(--spacing-2);
}

.sponsorship-panel__tier {
	display: flex;
	align-items: center;
	gap: var(--spacing-1);
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	font-size: var(--font-size-sm);
	cursor: pointer;
}

.sponsorship-panel__amount {
	color: var(--text-muted);
}

.sponsorship-panel__submit {
	align-self: flex-start;
	padding: var(--spacing-1) var(--spacing-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--primary);
	color: var(--text-inverse);
	font-size: var(--font-size-sm);
	cursor: pointer;
}

.sponsorship-panel__submit:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
