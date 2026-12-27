<!-- @ctx: Issue creation form — template selection, title/body validation -->
<template>
	<form
		class="issue-form ui-form"
		data-testid="issue-form"
		:aria-label="t('social.issue_form_label')"
		@submit.prevent="submit"
	>
		<div class="issue-form__field ui-field">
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

		<label class="issue-form__field ui-field">
			<span class="issue-form__label ui-label">{{ t("social.issue_title") }}</span>
			<input
				v-model="title"
				class="issue-form__control ui-input"
				type="text"
				required
				data-testid="issue-title-input"
				:disabled="submitting"
			/>
		</label>

		<label class="issue-form__field ui-field">
			<span class="issue-form__label ui-label">{{ t("social.issue_body") }}</span>
			<textarea
				v-model="body"
				class="issue-form__control issue-form__control--textarea ui-textarea"
				rows="4"
				data-testid="issue-body-input"
				:disabled="submitting"
			/>
		</label>

		<p v-if="error" class="issue-form__error ui-error-text" role="alert">{{ error }}</p>

		<div class="issue-form__actions ui-form-actions">
			<GhostButton
				data-testid="issue-cancel"
				:disabled="submitting"
				@click="$emit('cancel')"
			>
				{{ t("common.cancel") }}
			</GhostButton>
			<PrimaryButton
				type="submit"
				data-testid="issue-submit"
				:loading="submitting"
				:disabled="submitting || !title.trim()"
			>
				{{ submitting ? t("social.issue_submitting") : t("social.issue_submit") }}
			</PrimaryButton>
		</div>
	</form>
</template>

<script setup lang="ts">
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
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
.issue-form__control--textarea {
  min-height: 120px;
}
</style>
