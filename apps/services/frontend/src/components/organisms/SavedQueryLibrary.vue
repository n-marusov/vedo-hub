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

		<p v-if="loading" class="saved-queries__state" role="status">
			{{ t("saved_queries.loading") }}
		</p>
		<p v-else-if="error" class="saved-queries__state saved-queries__state--error" role="alert">
			{{ error }}
		</p>
		<p v-else-if="queries.length === 0" class="saved-queries__state" data-testid="saved-queries-empty">
			{{ t("saved_queries.empty") }}
		</p>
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
					@click="$emit('remove', item.id)"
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
	</section>
</template>

<script setup lang="ts">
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
}>()

const { t } = useI18n()
const name = ref('')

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
	gap: var(--spacing-2);
	padding: var(--spacing-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--surface-secondary);
}

.saved-queries__title {
	margin: 0;
	font-size: var(--font-size-sm);
	font-weight: var(--font-weight-semibold);
}

.saved-queries__state {
	margin: 0;
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.saved-queries__state--error {
	color: var(--status-error);
}

.saved-queries__list {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-1);
	margin: 0;
	padding: 0;
	list-style: none;
}

.saved-queries__item {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--spacing-2);
}

.saved-queries__load {
	flex: 1;
	text-align: left;
	padding: var(--spacing-1) var(--spacing-2);
	border: 0;
	background: none;
	color: var(--primary);
	font-size: var(--font-size-sm);
	cursor: pointer;
}

.saved-queries__remove {
	border: 0;
	background: none;
	color: var(--text-muted);
	cursor: pointer;
}

.saved-queries__form {
	display: flex;
	gap: var(--spacing-1);
}

.saved-queries__input {
	flex: 1;
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-primary);
	font-size: var(--font-size-sm);
}

.saved-queries__save {
	padding: var(--spacing-1) var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--primary);
	color: var(--text-inverse);
	font-size: var(--font-size-sm);
	cursor: pointer;
}

.saved-queries__save:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
