<template>
  <PageShell class="create-project-page" :aria-label="t('projects.create_title')">
    <PageHeader
      :icon="FolderPlus"
      title-class="cpp-title"
      :title="t('projects.create_title')"
      :hint="t('projects.create_description')"
      :breadcrumbs="[
        { label: t('projects.breadcrumb_workspace'), to: '/dashboard/home' },
        { label: t('projects.breadcrumb_projects'), to: '/dashboard/projects' },
        { label: t('projects.breadcrumb_new') }
      ]"
    />

    <div class="cpp-form">
      <!-- Form Card -->
      <div class="cpp-card">
      <!-- Validation summary: linked to invalid fields, first invalid field receives focus -->
      <div
        v-if="validationErrors.length > 0"
        class="cpp-error-summary"
        role="alert"
        tabindex="-1"
        data-testid="create-project-error-summary"
      >
        <p class="cpp-error-summary__title">{{ t('projects.validation_summary') }}</p>
        <ul class="cpp-error-summary__list">
          <li v-for="err in validationErrors" :key="err.field">
            <a
              :href="`#${err.field}`"
              class="cpp-error-summary__link"
              @click.prevent="focusField(err.field)"
            >
              {{ err.message }}
            </a>
          </li>
        </ul>
      </div>

      <!-- Group Selector -->
      <div class="cpp-field">
        <Select
          id="cpp-group-select"
          v-model="selectedGroupId"
          :label="t('projects.group')"
          :placeholder="loadingGroups ? t('common.loading') : t('projects.group_placeholder')"
          :disabled="loadingGroups || creating"
          :error="groupError || undefined"
          :options="groups.map((g) => ({ value: g.id, label: g.name }))"
          @update:model-value="onGroupChange"
        />
        <p v-if="loadingGroups" class="cpp-help-text" role="status">{{ t('common.loading') }}</p>
        <Skeleton v-if="loadingGroups" :lines="1" :height="12" :width="45" />
        <div
          v-if="groupsError"
          class="cpp-inline-error"
          data-testid="create-project-groups-error"
        >
          <ErrorState
            :title="t('projects.load_error')"
            :message="groupsError"
            :retry-label="t('common.retry')"
            retry-testid="create-project-groups-retry"
            @retry="fetchGroups"
          />
        </div>
      </div>

      <!-- Project Name -->
      <div class="cpp-field">
        <label class="cpp-label" for="cpp-project-name">{{ t('projects.name') }}</label>
        <input
          id="cpp-project-name"
          v-model="projectName"
          type="text"
          class="cpp-input"
          :placeholder="t('projects.name_placeholder')"
          :aria-label="t('projects.name')"
          :aria-invalid="!!nameError"
          :aria-describedby="nameError ? 'cpp-name-error' : undefined"
          :disabled="creating"
          @input="onNameInput"
        />
        <p v-if="nameError" id="cpp-name-error" class="cpp-error-text" role="alert">{{ nameError }}</p>
        <p class="cpp-help-text">{{ t('projects.name_hint') }}</p>
      </div>

	      <!-- Project URL / Slug (editable) -->
	      <div class="cpp-field">
	        <label class="cpp-label">{{ t('projects.project_url') }}</label>
	        <InputGroup
	          :id="'cpp-slug-input'"
	          v-model="slug"
	          :prefix="urlPrefix"
	          :placeholder="t('projects.slug_placeholder')"
	          :disabled="creating"
	          :aria-label="t('projects.project_url')"
	          @update:modelValue="onSlugInput"
	        />
	        <p class="cpp-help-text">{{ t('projects.slug_help') }}</p>
	      </div>

      <!-- Description -->
      <div class="cpp-field">
        <label class="cpp-label" for="cpp-project-desc">{{ t('projects.description') }}</label>
        <textarea
          id="cpp-project-desc"
          v-model="projectDescription"
          class="cpp-textarea"
          :placeholder="t('projects.description_placeholder')"
          :aria-label="t('projects.description')"
          :disabled="creating"
          rows="3"
        ></textarea>
      </div>

      <!-- Visibility -->
      <div class="cpp-field">
        <label class="cpp-label">{{ t('projects.visibility') }}</label>
        <p class="cpp-help-text">{{ t('projects.visibility_help') }}</p>

        <div class="cpp-vis-options">
          <label
            v-for="opt in visOptions"
            :key="opt.value"
            :class="['cpp-vis-option', { 'cpp-vis-option--selected': selectedVisibility === opt.value }]"
          >
            <input
              type="radio"
              :value="opt.value"
              v-model="selectedVisibility"
              class="cpp-vis-radio"
              :disabled="creating"
            />
            <div class="cpp-vis-body">
              <span class="cpp-vis-name">{{ t(opt.labelKey) }}</span>
              <span class="cpp-vis-desc">{{ t(opt.descKey) }}</span>
            </div>
            <component :is="opt.icon" :size="16" class="cpp-vis-icon" />
          </label>
        </div>
      </div>

      <!-- Separator -->
      <div class="cpp-separator"></div>

      <div
        v-if="submitError"
        class="cpp-inline-error"
        data-testid="create-project-submit-error"
      >
        <ErrorState
          :title="t('projects.create_error_title')"
          :message="submitError"
          :retry-label="t('common.retry')"
          retry-testid="create-project-submit-retry"
          @retry="handleCreate"
        />
      </div>

      <!-- Actions -->
      <div class="cpp-actions">
        <router-link to="/dashboard/projects" class="cpp-btn-cancel">
          {{ t('projects.cancel') }}
        </router-link>
        <button
          class="cpp-btn-create"
          type="button"
          :disabled="creating"
          :aria-busy="creating"
          @click="handleCreate"
        >
          <Spinner v-if="creating" :size="14" />
          {{ creating ? t('projects.creating') : t('projects.create_button') }}
        </button>
      </div>
      </div>
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import { createProject, listGroups } from '@/api/org'
import type { GroupInfo } from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import InputGroup from '@/components/ui-kit/InputGroup.vue'
import Select from '@/components/ui-kit/Select.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { getPublicDomain } from '@/config'
import { slugify } from '@/utils/slug'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { FolderPlus, Globe, Lock, Shield, Loader as Spinner } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, nextTick, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'

const { t } = useI18n()
const { showToast } = useToast()
const router = useRouter()

const groups = ref<GroupInfo[]>([])
const selectedGroupId = ref('')
const projectName = ref('')
const slug = ref('')
const slugTouched = ref(false)
const projectDescription = ref('')
const nameError = ref('')
const groupError = ref('')
const creating = ref(false)
const validationErrors = ref<Array<{ field: string; message: string }>>([])
const loadingGroups = ref(true)
const groupsError = ref<string | null>(null)
const submitError = ref<string | null>(null)
const selectedVisibility = ref('Private')

interface VisOption {
  value: string
  labelKey: string
  descKey: string
  icon: Component
}

const visOptions: VisOption[] = [
  {
    value: 'Private',
    labelKey: 'projects.visibility_private',
    descKey: 'projects.visibility_private_desc',
    icon: Lock
  },
  {
    value: 'Internal',
    labelKey: 'projects.visibility_internal',
    descKey: 'projects.visibility_internal_desc',
    icon: Shield
  },
  {
    value: 'Public',
    labelKey: 'projects.visibility_public',
    descKey: 'projects.visibility_public_desc',
    icon: Globe
  }
]

const selectedGroupSlug = computed(() => {
  const g = groups.value.find((gr) => gr.id === selectedGroupId.value)
  if (!g) return ''
  // Prefer the server-provided slug; fall back to a slugified name so
  // the URL preview stays correct for legacy/no-slug groups.
  return g.slug || slugify(g.name, 32)
})

// Immutable URL prefix: {domain}/{groupSlug}/ — domain comes from the
// runtime env (VEDO_PUBLIC_DOMAIN).
const urlPrefix = computed(() => {
  const group = selectedGroupSlug.value
  return group ? `${getPublicDomain()}/${group}/` : `${getPublicDomain()}/`
})

function onNameInput() {
  nameError.value = ''
  validationErrors.value = validationErrors.value.filter((err) => err.field !== 'cpp-project-name')
  // Auto-fill the slug from the name until the user edits it manually.
  // Transliteration (Cyrillic → Latin) is applied so non-Latin names
  // still produce a valid URL path segment.
  if (!slugTouched.value) {
    slug.value = slugify(projectName.value)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: '[FIX] CreateProjectPage.slug_autofill',
        name: projectName.value,
        slug: slug.value,
        transliterated: /[а-яё]/i.test(projectName.value),
        ts: new Date().toISOString()
      })
    )
  }
}

function onSlugInput(value: string) {
  slugTouched.value = true
  // Sanitize what the user types: keep only [a-z0-9-], transliterate
  // any Cyrillic typed directly into the field.
  slug.value = slugify(value)
}

function onGroupChange() {
  groupError.value = ''
  validationErrors.value = validationErrors.value.filter((err) => err.field !== 'cpp-group-select')
}

function focusField(fieldId: string): void {
  const element = document.getElementById(fieldId)
  element?.focus({ preventScroll: true })
  element?.scrollIntoView?.({ block: 'center' })
}

async function fetchGroups() {
  loadingGroups.value = true
  groupsError.value = null
  try {
    groups.value = await listGroups()
    logUiEvent('projects.create.groups_loaded', { count: groups.value.length }, 'debug')
  } catch (err: unknown) {
    groupsError.value = describeApiError(err, t, 'create-project')
    logUiEvent('projects.create.groups_load_failed', { errorCode: errorCodeOf(err) }, 'debug')
    showToast(t('projects.load_error'), 'error')
  } finally {
    loadingGroups.value = false
  }
}

async function handleCreate() {
  if (creating.value) return
  const trimmed = projectName.value.trim()
  nameError.value = ''
  groupError.value = ''
  const errors: Array<{ field: string; message: string }> = []

  if (!selectedGroupId.value) {
    groupError.value = t('projects.group_required')
    errors.push({ field: 'cpp-group-select', message: groupError.value })
  }

  if (!trimmed) {
    nameError.value = t('projects.name_required')
    errors.push({ field: 'cpp-project-name', message: nameError.value })
  }

  validationErrors.value = errors
  if (errors.length > 0) {
    logUiEvent(
      'form.validation.failed',
      {
        form: 'create-project',
        fields: errors.map((err) => err.field)
      },
      'debug'
    )
    await nextTick()
    focusField(errors[0].field)
    return
  }

  creating.value = true
  submitError.value = null

  console.info(
    JSON.stringify({
      event: 'CreateProjectPage.submit',
      name: trimmed,
      group_id: selectedGroupId.value,
      visibility: selectedVisibility.value,
      ts: new Date().toISOString()
    })
  )

  try {
    const result = await createProject({
      name: trimmed,
      description: projectDescription.value || undefined,
      groupId: selectedGroupId.value,
      visibility: selectedVisibility.value,
      slug: slug.value || undefined
    })

    console.info(
      JSON.stringify({
        event: 'CreateProjectPage.success',
        project_id: result.id,
        name: trimmed,
        ontology_id: result.ontologyId,
        visibility: selectedVisibility.value,
        ts: new Date().toISOString()
      })
    )

    showToast(t('projects.create_success'), 'success')
    router.push(`/project/${result.id}/workspace`)
  } catch (err: unknown) {
    const message = describeApiError(err, t, 'create-project')
    submitError.value = message
    logUiEvent('projects.create.failed', { errorCode: errorCodeOf(err) }, 'debug')
    showToast(message, 'error')
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  console.info(
    JSON.stringify({
      event: 'CreateProjectPage.mounted',
      ts: new Date().toISOString()
    })
  )
  fetchGroups()
})
</script>

<style scoped>
.cpp-form {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.cpp-card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: var(--space-6);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.cpp-field {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cpp-inline-error {
  width: 100%;
}

.cpp-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.cpp-select-wrap {
  position: relative;
  display: flex;
}

.cpp-select {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  cursor: pointer;
  transition:
    border-color var(--transition-fast),
    background-color var(--transition-fast);
}

.cpp-select:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.cpp-select:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.cpp-select:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cpp-select option {
  color: var(--text-primary);
  background: var(--card);
}

.cpp-input,
.cpp-textarea {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  transition: border-color var(--transition-fast);
}

.cpp-input:hover:not(:disabled),
.cpp-textarea:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.cpp-input:focus-visible,
.cpp-textarea:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.cpp-input:disabled,
.cpp-textarea:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cpp-input::placeholder,
.cpp-textarea::placeholder {
  color: var(--text-muted);
}

.cpp-textarea {
  padding: var(--space-3);
  min-height: 96px;
  line-height: var(--line-height-normal);
  resize: vertical;
}

.cpp-help-text {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
  color: var(--text-muted);
}

.cpp-error-summary {
  border: 1px solid var(--border-error);
  border-radius: var(--radius-md);
  background: var(--status-error-bg);
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cpp-error-summary__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--destructive-text);
}

.cpp-error-summary__list {
  margin: 0;
  padding-left: var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.cpp-error-summary__link {
  color: var(--destructive-text);
  font-size: var(--font-size-sm);
  text-decoration: underline;
}

.cpp-error-text {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}

.cpp-vis-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cpp-vis-option {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast);
}

.cpp-vis-option:hover {
  border-color: var(--primary-border);
}

.cpp-vis-option--selected {
  background: var(--primary-muted);
  border-color: var(--primary-border);
}

.cpp-vis-radio {
  margin-top: 2px;
  accent-color: var(--primary);
  flex-shrink: 0;
}

.cpp-vis-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-0);
}

.cpp-vis-name {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.cpp-vis-desc {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.cpp-vis-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.cpp-separator {
  width: 100%;
  height: 1px;
  background: var(--border-default);
}

.cpp-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding-top: var(--space-2);
}

.cpp-btn-cancel {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.005em;
  text-decoration: none;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.cpp-btn-cancel:hover {
  background: var(--surface-hover);
  text-decoration: none;
}

.cpp-btn-create {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border-radius: var(--radius-md);
  border: 1px solid var(--primary-border);
  background: var(--primary);
  color: var(--primary-foreground);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  letter-spacing: -0.005em;
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.cpp-btn-create:hover:not(:disabled) {
  background: var(--primary-hover);
}

.cpp-btn-create:active:not(:disabled) {
  background: var(--primary-dark);
}

.cpp-btn-create:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.cpp-btn-cancel:focus-visible,
.cpp-btn-create:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .cpp-card {
    padding: var(--space-4);
  }
}
</style>
