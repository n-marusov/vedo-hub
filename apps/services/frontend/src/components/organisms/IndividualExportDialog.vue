<!-- @ctx: Individual export dialog — XLSX column selection for selected individuals -->
<template>
	<Dialog
		:open="open"
		:title="t('abox.export_title')"
		:description="t('abox.export_description')"
		size="md"
		:modal="true"
		@close="$emit('close')"
	>
		<div class="individual-export" data-testid="individual-export-dialog">
			<p v-if="individuals.length === 0" class="individual-export__empty" role="alert">
				{{ t("abox.export_no_selection") }}
			</p>
			<p v-else class="individual-export__summary">
				{{ t("abox.export_selected", { count: String(individuals.length) }) }}
			</p>

			<fieldset class="individual-export__columns">
				<legend class="individual-export__legend">{{ t("abox.export_columns") }}</legend>
				<label
					v-for="column in availableColumns"
					:key="column.id"
					class="individual-export__column"
				>
					<input
						v-model="selectedColumns"
						type="checkbox"
						:value="column.id"
						:data-testid="`individual-export-column-${column.id}`"
						:data-tooltip="t('editor_tooltips.export_column')"
					/>
					<span>{{ column.label }}</span>
				</label>
			</fieldset>

			<p v-if="error" class="individual-export__error" role="alert">{{ error }}</p>
		</div>

		<template #footer>
			<GhostButton :data-tooltip="t('editor_tooltips.dialog_cancel')" @click="$emit('close')">{{ t("common.cancel") }}</GhostButton>
			<PrimaryButton
				:disabled="!canExport"
				:loading="exporting"
				data-testid="individual-export-submit"
				:data-tooltip="t('editor_tooltips.export_submit')"
				@click="submit"
			>
				{{ t("abox.export_submit") }}
			</PrimaryButton>
		</template>
	</Dialog>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref, watch } from 'vue'
import Dialog from '../ui-kit/Dialog.vue'
import GhostButton from '../ui-kit/GhostButton.vue'
import PrimaryButton from '../ui-kit/PrimaryButton.vue'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    open?: boolean
    individuals?: Array<{ id: string; label?: string }>
    availableColumns?: Array<{ id: string; label: string }>
    exporting?: boolean
    error?: string | null
  }>(),
  {
    open: false,
    individuals: () => [],
    availableColumns: () => [],
    exporting: false,
    error: null
  }
)

const emit = defineEmits<{
  close: []
  export: [payload: { individualIds: string[]; columnIds: string[] }]
}>()

const selectedColumns = ref<string[]>([])

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      selectedColumns.value = props.availableColumns.map((column) => column.id)
    }
  },
  { immediate: true }
)

const canExport = computed(
  () => !props.exporting && props.individuals.length > 0 && selectedColumns.value.length > 0
)

function submit(): void {
  if (!canExport.value) return
  emit('export', {
    individualIds: props.individuals.map((individual) => individual.id),
    columnIds: [...selectedColumns.value]
  })
}
</script>

<style scoped>
.individual-export {
	display: flex;
	flex-direction: column;
	gap: var(--space-3);
}

.individual-export__summary,
.individual-export__empty {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-muted);
}

.individual-export__empty,
.individual-export__error {
	color: var(--status-error);
}

.individual-export__columns {
	display: flex;
	flex-direction: column;
	gap: var(--space-1);
	margin: 0;
	padding: var(--space-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
}

.individual-export__legend {
	padding: 0 var(--space-1);
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.individual-export__column {
	display: flex;
	align-items: center;
	gap: var(--space-2);
	font-size: var(--font-size-sm);
}
</style>
