<!-- @ctx: Issue creation form — template selection, title/body validation -->
<template>
	<form
		class="issue-form"
		data-testid="issue-form"
		:aria-label="t('social.issue_form_label')"
		@submit.prevent="submit"
	>
		<div class="issue-form__field">
			<Select
				v-model="templateId"
				class="issue-form__control"
				data-testid="issue-template-select"
				:label="t('social.issue_template')"
				:disabled="submitting"
				:options="[
					{ value: '', label: t('social.issue_template_none') },
					...templates.map((tpl) => ({ value: tpl.id, label: templateLabel(tpl) }))
				]"
			/>
		</div>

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
import Select from '@/components/ui-kit/Select.vue'
import { useI18n } from '@/composables/useI18n'
import { ref } from 'vue'

const { t } = useI18n()

const TEMPLATE_LABEL_KEYS: Record<string, string> = {
  bug: 'social.issue_template_bug',
  feature: 'social.issue_template_feature',
  question: 'social.issue_template_question'
}

function templateLabel(template: { id: string; name: string }): string {
  const key = TEMPLATE_LABEL_KEYS[template.id]
  if (!key) return template.name
  const label = t(key)
  return label === key ? template.name : label
}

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
  gap: var(--space-4);
}

.issue-form__field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.issue-form__label {
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.issue-form__control {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background-color: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  transition: border-color var(--transition-fast);
}

.issue-form__control:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.issue-form__control:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.issue-form__control--textarea {
  min-height: 120px;
  padding: var(--space-3);
  line-height: var(--line-height-normal);
  resize: vertical;
}

.issue-form__error {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--destructive-text);
}

.issue-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}

.issue-form__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background-color: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.issue-form__btn:hover:not(:disabled) {
  background-color: var(--surface-hover);
}

.issue-form__btn--primary {
  background-color: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.issue-form__btn--primary:hover:not(:disabled) {
  background-color: var(--primary-hover);
}

.issue-form__btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.issue-form__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
