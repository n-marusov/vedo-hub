<!-- @ctx: ABox bulk selection toolbar — edit, delete, export selected individuals -->
<template>
	<section
		class="abox-bulk-toolbar"
		data-testid="abox-bulk-toolbar"
		role="toolbar"
		:aria-label="t('abox.bulk_toolbar_label')"
	>
		<span class="abox-bulk-toolbar__count" data-testid="abox-bulk-count" aria-live="polite">
			{{ t("abox.bulk_selected", { count: String(selectedCount), total: String(totalCount) }) }}
		</span>
		<div class="abox-bulk-toolbar__actions">
			<button
				type="button"
				class="abox-bulk-toolbar__btn"
				data-testid="abox-bulk-edit"
				:disabled="disabled || busy || selectedCount === 0"
				@click="$emit('edit')"
			>
				{{ t("abox.bulk_edit") }}
			</button>
			<button
				type="button"
				class="abox-bulk-toolbar__btn"
				data-testid="abox-bulk-export"
				:disabled="disabled || busy || selectedCount === 0"
				@click="$emit('export')"
			>
				{{ t("abox.bulk_export") }}
			</button>
			<button
				type="button"
				class="abox-bulk-toolbar__btn abox-bulk-toolbar__btn--danger"
				data-testid="abox-bulk-delete"
				:disabled="disabled || busy || selectedCount === 0"
				@click="$emit('delete')"
			>
				{{ t("abox.bulk_delete") }}
			</button>
			<button
				type="button"
				class="abox-bulk-toolbar__btn"
				data-testid="abox-bulk-clear"
				:disabled="disabled || busy || selectedCount === 0"
				@click="$emit('clear')"
			>
				{{ t("abox.bulk_clear") }}
			</button>
		</div>
	</section>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'

withDefaults(
  defineProps<{
    selectedCount?: number
    totalCount?: number
    disabled?: boolean
    busy?: boolean
  }>(),
  { selectedCount: 0, totalCount: 0, disabled: false, busy: false }
)

defineEmits<{
  edit: []
  delete: []
  export: []
  clear: []
}>()

const { t } = useI18n()
</script>

<style scoped>
.abox-bulk-toolbar {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-2);
	padding: var(--space-2) var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--surface-secondary);
}

.abox-bulk-toolbar__count {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.abox-bulk-toolbar__actions {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-1);
	max-width: 100%;
}

.abox-bulk-toolbar__btn {
	min-height: var(--control-height-sm);
	max-width: 100%;
	padding: 0 var(--space-2);
	white-space: nowrap;
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--card);
	color: var(--text-primary);
	font-family: var(--font-family-sans);
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-medium);
	cursor: pointer;
	transition: background-color var(--transition-fast);
}

.abox-bulk-toolbar__btn:hover:not(:disabled) {
	background: var(--surface-hover);
}

.abox-bulk-toolbar__btn:focus-visible {
	outline: 2px solid var(--border-focus);
	outline-offset: 2px;
}

.abox-bulk-toolbar__btn--danger {
	border-color: var(--border-error);
	color: var(--destructive-text);
}

.abox-bulk-toolbar__btn:disabled {
	opacity: 0.5;
	background: var(--surface-secondary);
	color: var(--text-muted);
	cursor: not-allowed;
}
</style>
