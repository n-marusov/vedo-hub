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
        <label class="form-label" for="publish-visibility">{{ t('publish.visibility_label') }}</label>
        <select
          id="publish-visibility"
          v-model="visibility"
          class="form-select"
          data-testid="publish-visibility"
          :disabled="publishing"
        >
          <option value="public">{{ t('publish.visibility_public') }}</option>
          <option value="private">{{ t('publish.visibility_private') }}</option>
        </select>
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
  gap: var(--spacing-4);
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: var(--spacing-1);
}

.form-label {
  font-family: var(--font-family-mono);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-semibold);
  color: var(--foreground);
}

.form-input,
.form-select {
  min-height: 36px;
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--background);
  color: var(--foreground);
  padding: 0 var(--spacing-3);
  font-family: var(--font-family-mono);
  font-size: var(--font-size-sm);
  outline: none;
}

.form-input:focus-visible,
.form-select:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.form-input[readonly] {
  opacity: 0.75;
}

.form-textarea {
  min-height: 80px;
  padding: var(--spacing-2) var(--spacing-3);
  resize: vertical;
}

.url-preview-row {
  display: flex;
  gap: var(--spacing-2);
  align-items: center;
}

.url-preview-row .form-input {
  flex: 1;
  min-width: 0;
}

.publish-error {
  margin: 0;
  padding: var(--spacing-2) var(--spacing-3);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
  color: var(--destructive-text);
  font-size: var(--font-size-xs);
}
</style>
