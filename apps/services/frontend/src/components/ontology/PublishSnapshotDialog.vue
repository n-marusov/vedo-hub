<!-- @ctx: Publish snapshot dialog — typed releases API, explicit unavailable/error states -->
<template>
  <Dialog
    :open="open"
    :title="t('publish.title')"
    :description="t('publish.description')"
    size="md"
    :modal="true"
    @close="$emit('close')"
  >
    <div class="publish-form" data-testid="publish-dialog">
      <div class="form-group">
        <label class="form-label" for="publish-version">{{ t('publish.version_label') }}</label>
        <input
          id="publish-version"
          v-model="versionName"
          type="text"
          class="form-input"
          data-testid="publish-tag-input"
          :placeholder="t('publish.version_placeholder')"
          :disabled="publishing"
        />
      </div>

      <div class="form-group">
        <Select
          id="publish-visibility"
          v-model="visibility"
          class="form-select"
          :label="t('publish.visibility_label')"
          data-testid="publish-visibility"
          :disabled="publishing"
          :options="[
            { value: 'public', label: t('publish.visibility_public') },
            { value: 'private', label: t('publish.visibility_private') }
          ]"
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="publish-description">{{ t('publish.description_label') }}</label>
        <textarea
          id="publish-description"
          v-model="description"
          class="form-input form-textarea"
          :placeholder="t('publish.description_placeholder')"
          rows="3"
          :disabled="publishing"
        />
      </div>

      <div class="form-group">
        <label class="form-label" for="publish-url">{{ t('publish.url_label') }}</label>
        <div class="url-preview-row">
          <input
            id="publish-url"
            :value="publishedUrl || t('publish.url_pending')"
            class="form-input"
            readonly
          />
          <GhostButton :disabled="!publishedUrl || publishing" @click="copyUrl">
            {{ copied ? t('publish.copied') : t('publish.copy') }}
          </GhostButton>
        </div>
      </div>

      <p v-if="error" class="publish-error" role="alert" data-testid="publish-error">
        {{ error }}
      </p>
    </div>

    <template #footer>
      <GhostButton :disabled="publishing" @click="$emit('close')">
        {{ t('common.cancel') }}
      </GhostButton>
      <PrimaryButton
        :loading="publishing"
        :disabled="!versionName.trim()"
        data-testid="publish-submit"
        @click="publish"
      >
        {{ publishing ? t('publish.publishing') : t('publish.submit') }}
      </PrimaryButton>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { type ReleaseInfo, publishRelease } from '@/api/releases'
import Dialog from '@/components/ui-kit/Dialog.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import Select from '@/components/ui-kit/Select.vue'
import { useErrorPresentation } from '@/composables/useErrorPresentation'
import { useI18n } from '@/composables/useI18n'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, ref } from 'vue'

const props = defineProps<{
  open: boolean
  ontologyId?: string
  ontologyName?: string
}>()
const emit = defineEmits<{
  close: []
  published: [versionName: string, release?: ReleaseInfo]
}>()

const { t } = useI18n()
const { addError } = useErrorPresentation()

const versionName = ref('')
const visibility = ref('public')
const description = ref('')
const publishing = ref(false)
const copied = ref(false)
const error = ref<string | null>(null)
const publishedRelease = ref<ReleaseInfo | null>(null)

const publishedUrl = computed(() => publishedRelease.value?.publicUrl ?? '')

async function publish(): Promise<void> {
  if (!versionName.value.trim() || publishing.value) return
  error.value = null
  publishing.value = true
  logUiEvent(
    'ui.releases',
    {
      action: 'publish',
      projectId: props.ontologyId,
      releaseId: versionName.value.trim(),
      status: 'start'
    },
    'debug'
  )
  try {
    const release = await publishRelease(props.ontologyId || 'default', {
      tagName: versionName.value.trim(),
      visibility: visibility.value === 'private' ? 'private' : 'public',
      description: description.value.trim() || undefined
    })
    publishedRelease.value = release
    logUiEvent(
      'ui.releases',
      {
        action: 'publish',
        projectId: props.ontologyId,
        releaseId: release.id || versionName.value.trim(),
        status: release.publicUrl ? 'published' : 'saved'
      },
      'info'
    )
    emit('published', release.tagName || versionName.value.trim(), release)
    reset()
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    error.value = mapped.code === 'unavailable' ? t('publish.unavailable') : mapped.message
    addError('PUBLISH-FAILED', error.value)
    logUiEvent(
      'ui.releases',
      {
        action: 'publish',
        projectId: props.ontologyId,
        releaseId: versionName.value.trim(),
        status: 'error',
        errorCode: mapped.code
      },
      'error'
    )
  } finally {
    publishing.value = false
  }
}

async function copyUrl(): Promise<void> {
  if (!publishedUrl.value) return
  try {
    await navigator.clipboard.writeText(publishedUrl.value)
    copied.value = true
    setTimeout(() => {
      copied.value = false
    }, 2000)
  } catch {
    addError('CLIPBOARD-FAILED', t('publish.copy_failed'))
  }
}

function reset(): void {
  versionName.value = ''
  visibility.value = 'public'
  description.value = ''
  copied.value = false
}
</script>

<style scoped>
.publish-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.form-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.form-input,
.form-select {
  min-height: var(--control-height-md);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  padding: 0 var(--space-3);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  outline: none;
  transition: border-color var(--transition-fast);
}

.form-input:hover:not(:disabled),
.form-select:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.form-input:focus-visible,
.form-select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.form-input[readonly] {
  opacity: 0.75;
}

.form-textarea {
  min-height: 96px;
  padding: var(--space-3);
  line-height: var(--line-height-normal);
  resize: vertical;
}

.url-preview-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}

.url-preview-row .form-input {
  flex: 1;
  min-width: 0;
}

.publish-error {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
}
</style>
