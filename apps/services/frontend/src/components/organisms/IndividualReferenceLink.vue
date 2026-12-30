<!-- @ctx: Reference link — navigates to a linked individual with keyboard semantics -->
<template>
	<span class="individual-ref">
		<button
			type="button"
			class="individual-ref__link"
			:class="{ 'individual-ref__link--missing': missing }"
			:data-testid="`individual-ref-${targetId}`"
			:aria-label="t('abox.reference_open', { label: label || targetId })"
			:data-tooltip="t('editor_tooltips.reference_link', { label: label || targetId })"
			:disabled="disabled"
			@click="$emit('navigate', targetId)"
		>
			{{ label || targetId }}
		</button>
		<span v-if="missing" class="individual-ref__missing" role="alert" data-testid="individual-ref-missing">
			{{ t("abox.reference_missing") }}
		</span>
	</span>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

withDefaults(
  defineProps<{
    targetId: string
    label?: string
    missing?: boolean
    disabled?: boolean
  }>(),
  { label: '', missing: false, disabled: false }
)

defineEmits<{
  navigate: [targetId: string]
}>()

const { t } = useI18n()
</script>

<style scoped>
.individual-ref {
	display: inline-flex;
	align-items: center;
	gap: var(--space-1);
}

.individual-ref__link {
	padding: 0;
	border: 0;
	background: none;
	color: var(--primary);
	font-size: inherit;
	text-decoration: underline;
	cursor: pointer;
}

.individual-ref__link:hover,
.individual-ref__link:focus-visible {
	text-decoration-thickness: 2px;
}

.individual-ref__link--missing {
	color: var(--status-error);
}

.individual-ref__missing {
	font-size: var(--font-size-xs);
	color: var(--status-error);
}
</style>
