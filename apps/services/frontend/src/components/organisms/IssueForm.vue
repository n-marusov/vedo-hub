<!-- @ctx: Issue creation form — template selection, title/body validation -->
<template>
	<form
		class="issue-form"
		data-testid="issue-form"
		:aria-label="t('social.issue_form_label')"
		@submit.prevent="submit"
	>
		<label class="issue-form__field">
			<span class="issue-form__label">{{ t("social.issue_template") }}</span>
			<select
				v-model="templateId"
				class="issue-form__control"
				data-testid="issue-template-select"
				:disabled="submitting"
			>
				<option value="">{{ t("social.issue_template_none") }}</option>
				<option v-for="tpl in templates" :key="tpl.id" :value="tpl.id">
					{{ tpl.name }}
				</option>
			</select>
		</label>

		<label class="issue-form__field">
			<span class="issue-form__label">{{ t("social.issue_title") }}</span>
			<input
				v-model="title"
				class="issue-form__control"
				type="text"
				required
				data-testid="issue-title-input"
				:disabled="submitting"
			/>
		</label>

		<label class="issue-form__field">
			<span class="issue-form__label">{{ t("social.issue_body") }}</span>
			<textarea
				v-model="body"
				class="issue-form__control issue-form__control--textarea"
				rows="4"
				data-testid="issue-body-input"
				:disabled="submitting"
			/>
		</label>

		<p v-if="error" class="issue-form__error" role="alert">{{ error }}</p>

		<div class="issue-form__actions">
			<button
				type="button"
				class="issue-form__btn"
				data-testid="issue-cancel"
				:disabled="submitting"
				@click="$emit('cancel')"
			>
				{{ t("common.cancel") }}
			</button>
			<button
				type="submit"
				class="issue-form__btn issue-form__btn--primary"
				data-testid="issue-submit"
				:disabled="submitting || !title.trim()"
			>
				{{ submitting ? t("social.issue_submitting") : t("social.issue_submit") }}
			</button>
		</div>
	</form>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

const { t } = useI18n()

withDefaults(
  defineProps<{
    templates?: Array<{ id: string; name: string; description?: string }>
    submitting?: boolean
    error?: string | null
    initialTitle?: string
  }>(),
  { templates: () => [], submitting: false, error: null, initialTitle: '' }
)

const emit = defineEmits<{
  submit: [payload: { title: string; body: string; templateId: string }]
  cancel: []
}>()

const title = ref('')
const body = ref('')
const templateId = ref('')

function submit(): void {
  const trimmed = title.value.trim()
  if (!trimmed) return
  emit('submit', {
    title: trimmed,
    body: body.value.trim(),
    templateId: templateId.value
  })
}
</script>

<style scoped>
.issue-form {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-3);
}

.issue-form__field {
	display: flex;
	flex-direction: column;
	gap: var(--spacing-1);
}

.issue-form__label {
	font-size: var(--font-size-xs);
	color: var(--text-muted);
}

.issue-form__control {
	width: 100%;
	padding: var(--spacing-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-primary);
	font-size: var(--font-size-sm);
}

.issue-form__control--textarea {
	resize: vertical;
}

.issue-form__error {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--status-error);
}

.issue-form__actions {
	display: flex;
	justify-content: flex-end;
	gap: var(--spacing-2);
}

.issue-form__btn {
	padding: var(--spacing-1) var(--spacing-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-secondary);
	font-size: var(--font-size-sm);
	cursor: pointer;
}

.issue-form__btn--primary {
	background-color: var(--primary);
	color: var(--text-inverse);
}

.issue-form__btn:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
