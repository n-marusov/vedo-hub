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
			<GhostButton
				size="sm"
				data-testid="abox-bulk-edit"
				:disabled="disabled || busy || selectedCount === 0"
				:data-tooltip="t('editor_tooltips.bulk_edit')"
				@click="$emit('edit')"
			>
				{{ t("abox.bulk_edit") }}
			</GhostButton>
			<GhostButton
				size="sm"
				data-testid="abox-bulk-export"
				:disabled="disabled || busy || selectedCount === 0"
				:data-tooltip="t('editor_tooltips.bulk_export')"
				@click="$emit('export')"
			>
				{{ t("abox.bulk_export") }}
			</GhostButton>
			<GhostButton
				size="sm"
				variant="danger"
				data-testid="abox-bulk-delete"
				:disabled="disabled || busy || selectedCount === 0"
				:data-tooltip="t('editor_tooltips.bulk_delete')"
				@click="$emit('delete')"
			>
				{{ t("abox.bulk_delete") }}
			</GhostButton>
			<GhostButton
				size="sm"
				data-testid="abox-bulk-clear"
				:disabled="disabled || busy || selectedCount === 0"
				:data-tooltip="t('editor_tooltips.bulk_clear')"
				@click="$emit('clear')"
			>
				{{ t("abox.bulk_clear") }}
			</GhostButton>
		</div>
	</section>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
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

</style>
