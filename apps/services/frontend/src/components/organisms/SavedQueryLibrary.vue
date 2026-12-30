<!-- @ctx: Saved SPARQL query library — list, load, save, delete saved queries -->
<template>
	<Panel
		class="saved-queries"
		data-testid="saved-query-library"
		:aria-label="t('saved_queries.label')"
		:title="t('saved_queries.title')"
	>
		<div class="saved-queries__body">
		<div v-if="loading" class="saved-queries__state" role="status" aria-busy="true">
			<span>{{ t("saved_queries.loading") }}</span>
			<Skeleton :lines="2" :height="12" :width="60" />
		</div>
		<div v-else-if="error" class="saved-queries__state saved-queries__state--error" data-testid="saved-queries-error">
			<ErrorState
				:title="t('common.load_error')"
				:message="error"
				:retry-label="t('common.retry')"
				retry-testid="saved-queries-retry"
				@retry="$emit('retry')"
			/>
		</div>
		<div v-else-if="queries.length === 0" class="saved-queries__state" data-testid="saved-queries-empty">
			<EmptyState :title="t('saved_queries.empty')" />
		</div>
		<ul v-else class="saved-queries__list">
			<li
				v-for="item in queries"
				:key="item.id"
				class="saved-queries__item"
				:data-testid="`saved-query-${item.id}`"
			>
				<GhostButton
					size="sm"
					class="saved-queries__load"
					@click="$emit('load', item)"
				>
					{{ item.name }}
				</GhostButton>
				<IconButton
					size="sm"
					:label="t('saved_queries.delete_aria', { name: item.name })"
					@click="requestRemove(item)"
				>
					<X :size="14" aria-hidden="true" />
				</IconButton>
			</li>
		</ul>

		<form class="saved-queries__form ui-form-inline" @submit.prevent="onSave">
			<input
				v-model="name"
				class="saved-queries__input ui-input"
				type="text"
				:placeholder="t('saved_queries.name_placeholder')"
				:aria-label="t('saved_queries.name_label')"
				data-testid="saved-query-name"
				:disabled="disabled || saving"
			/>
			<Select
				v-model="visibility"
				data-testid="saved-query-visibility"
				:label="t('sparql.saved_query_visibility')"
				hide-label
				:options="visibilityOptions"
				:disabled="disabled || saving"
			/>
			<PrimaryButton
				type="submit"
				class="saved-queries__save"
				data-testid="saved-query-save"
				:loading="saving"
				:disabled="disabled || saving || !name.trim()"
			>
				{{ t("saved_queries.save") }}
			</PrimaryButton>
		</form>

		<ConfirmDialog
			:open="pendingRemove !== null"
			:title="t('saved_queries.delete_confirm_title')"
			:description="t('saved_queries.delete_confirm_description', { name: pendingRemove?.name || '' })"
			test-id="saved-query-delete-confirm"
			@confirm="confirmRemove"
			@cancel="pendingRemove = null"
		/>
		</div>
	</Panel>
</template>

<script setup lang="ts">
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import IconButton from '@/components/ui-kit/IconButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { X } from '@lucide/vue'
import { computed, ref } from 'vue'

export interface SavedQuerySummary {
  id: string
  name: string
  query_text: string
  dialect?: string
  visibility?: string
}

withDefaults(
  defineProps<{
    queries?: SavedQuerySummary[]
    loading?: boolean
    error?: string | null
    disabled?: boolean
    saving?: boolean
  }>(),
  {
    queries: () => [],
    loading: false,
    error: null,
    disabled: false,
    saving: false
  }
)

const emit = defineEmits<{
  load: [query: SavedQuerySummary]
  save: [payload: { name: string; visibility: 'private' | 'project' }]
  remove: [id: string]
  retry: []
}>()

const { t } = useI18n()
const name = ref('')
const visibility = ref<'private' | 'project'>('private')
const visibilityOptions = computed(() => [
  { value: 'private', label: t('sparql.saved_query_visibility_private') },
  { value: 'project', label: t('sparql.saved_query_visibility_project') }
])

const pendingRemove = ref<SavedQuerySummary | null>(null)

function requestRemove(item: SavedQuerySummary): void {
  pendingRemove.value = item
}

function confirmRemove(): void {
  const item = pendingRemove.value
  pendingRemove.value = null
  if (item) emit('remove', item.id)
}

function onSave(): void {
  const trimmed = name.value.trim()
  if (!trimmed) return
  emit('save', { name: trimmed, visibility: visibility.value })
  name.value = ''
}
</script>

<style scoped>
.saved-queries__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.saved-queries__state {
  margin: 0;
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.saved-queries__state--error { color: var(--destructive-text); }

.saved-queries__list {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.saved-queries__item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.saved-queries__load.btn {
  flex: 1;
  justify-content: flex-start;
  padding: 0 var(--space-2);
  border-color: transparent;
  background: transparent;
  color: var(--primary-text);
  text-align: left;
}

.saved-queries__load.btn:hover:not(.btn--disabled) {
  background: var(--surface-hover);
  border-color: transparent;
  box-shadow: none;
}

.saved-queries__form {
  display: flex;
  gap: var(--space-2);
}

.saved-queries__input {
  flex: 1;
  min-width: 0;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background-color: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
}

.saved-queries__input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

</style>
