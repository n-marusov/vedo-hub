<!-- @ctx: Saved SPARQL query library — list, load, save, delete saved queries -->
<template>
	<section
		class="saved-queries"
		data-testid="saved-query-library"
		:aria-label="t('saved_queries.label')"
	>
		<header class="saved-queries__header">
			<h2 class="saved-queries__title">{{ t("saved_queries.title") }}</h2>
		</header>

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
				<button
					type="button"
					class="saved-queries__load"
					@click="$emit('load', item)"
				>
					{{ item.name }}
				</button>
				<button
					type="button"
					class="saved-queries__remove"
					:aria-label="t('saved_queries.delete_aria', { name: item.name })"
					@click="requestRemove(item)"
				>
					✕
				</button>
			</li>
		</ul>

		<form class="saved-queries__form" @submit.prevent="onSave">
			<input
				v-model="name"
				class="saved-queries__input"
				type="text"
				:placeholder="t('saved_queries.name_placeholder')"
				:aria-label="t('saved_queries.name_label')"
				data-testid="saved-query-name"
				:disabled="disabled || saving"
			/>
			<button
				type="submit"
				class="saved-queries__save"
				data-testid="saved-query-save"
				:disabled="disabled || saving || !name.trim()"
			>
				{{ t("saved_queries.save") }}
			</button>
		</form>

		<ConfirmDialog
			:open="pendingRemove !== null"
			:title="t('saved_queries.delete_confirm_title')"
			:description="t('saved_queries.delete_confirm_description', { name: pendingRemove?.name || '' })"
			test-id="saved-query-delete-confirm"
			@confirm="confirmRemove"
			@cancel="pendingRemove = null"
		/>
	</section>
</template>

<script setup lang="ts">
import ConfirmDialog from '@/components/ui-kit/ConfirmDialog.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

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
  save: [name: string]
  remove: [id: string]
  retry: []
}>()

const { t } = useI18n()
const name = ref('')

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
  emit('save', trimmed)
  name.value = ''
}
</script>

<style scoped>
.saved-queries {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background-color: var(--surface-secondary);
}

.saved-queries__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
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

.saved-queries__load {
  flex: 1;
  min-height: var(--control-height-sm);
  text-align: left;
  padding: 0 var(--space-2);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--primary-text);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  cursor: pointer;
}

.saved-queries__load:hover { background: var(--surface-hover); }

.saved-queries__load:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.saved-queries__remove {
  width: var(--control-height-sm);
  height: var(--control-height-sm);
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--text-muted);
  cursor: pointer;
}

.saved-queries__remove:hover {
  background: var(--surface-hover);
  color: var(--text-primary);
}

.saved-queries__remove:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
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

.saved-queries__save {
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--primary-border);
  border-radius: var(--radius-md);
  background-color: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.saved-queries__save:hover:not(:disabled) { background: var(--primary-hover); }

.saved-queries__save:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.saved-queries__save:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
