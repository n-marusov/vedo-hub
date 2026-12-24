<!-- @ctx: Star toggle for ontologies/projects — idempotent visual state with count -->
<template>
	<button
		type="button"
		class="star-button"
		:class="{ 'star-button--active': starred }"
		:aria-pressed="starred"
		:aria-label="starred ? t('social.star_remove') : t('social.star_add')"
		:disabled="disabled || loading"
		data-testid="star-button"
		@click="$emit('toggle', !starred)"
	>
		<span class="star-button__icon" aria-hidden="true">{{ starred ? "★" : "☆" }}</span>
		<span class="star-button__count" data-testid="star-count">{{ count }}</span>
	</button>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

withDefaults(
  defineProps<{
    starred?: boolean
    count?: number
    disabled?: boolean
    loading?: boolean
  }>(),
  { starred: false, count: 0, disabled: false, loading: false }
)

defineEmits<{
  toggle: [next: boolean]
}>()

const { t } = useI18n()
</script>

<style scoped>
.star-button {
	display: inline-flex;
	align-items: center;
	gap: var(--spacing-1);
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-full);
	background-color: var(--card);
	color: var(--text-secondary);
	font-size: var(--font-size-sm);
	cursor: pointer;
	transition: border-color var(--transition-fast), color var(--transition-fast);
}

.star-button:hover:not(:disabled),
.star-button:focus-visible {
	border-color: var(--primary);
	color: var(--primary);
}

.star-button--active {
	border-color: var(--status-warning);
	color: var(--status-warning);
}

.star-button:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.star-button__icon {
	font-size: var(--font-size-base);
	line-height: 1;
}

.star-button__count {
	font-variant-numeric: tabular-nums;
}
</style>
