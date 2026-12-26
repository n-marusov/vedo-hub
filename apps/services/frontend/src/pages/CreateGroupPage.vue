<template>
  <PageShell class="create-group-page" :aria-label="t('groups.create_title')">
    <PageHeader
      :icon="UsersRound"
      title-class="cgp-title"
      :title="t('groups.create_title')"
      :hint="t('groups.create_description')"
      :breadcrumbs="[
        { label: t('groups.breadcrumb_workspace'), to: '/dashboard/home' },
        { label: t('groups.breadcrumb_groups'), to: '/dashboard/groups' },
        { label: t('groups.breadcrumb_new') }
      ]"
    />

    <div class="cgp-form">
      <!-- Parent Group Info (when creating subgroup) -->
      <div v-if="parentName" class="cgp-parent-info">
        <FolderTree :size="16" />
        <span>{{ t('groups.parent_group') }}: {{ parentName }}</span>
      </div>

      <!-- Form Card -->
      <div class="cgp-card">
      <!-- Group Name -->
      <div class="cgp-field">
        <label class="cgp-label">{{ t('groups.group_name') }}</label>
        <input
          v-model="groupName"
          type="text"
          class="cgp-input"
          :placeholder="t('groups.name_placeholder')"
          :aria-label="t('groups.group_name')"
          @input="onNameInput"
        />
        <p v-if="nameError" class="cgp-error-text" role="alert">{{ nameError }}</p>
        <p class="cgp-help-text">{{ t('groups.name_help') }}</p>
      </div>

    	  <!-- Group URL / Slug (editable) -->
    	  <div class="cgp-field">
    	    <label class="cgp-label" for="cgp-slug-input">{{ t('groups.group_url') }}</label>
	    <InputGroup
	      :id="'cgp-slug-input'"
	      v-model="slug"
	      :prefix="urlPrefix"
	      :placeholder="t('groups.slug_placeholder')"
	      :disabled="creating"
	      :aria-label="t('groups.group_url')"
	      @update:modelValue="onSlugInput"
	    />
    	    <p class="cgp-help-text">{{ t('groups.slug_help') }}</p>
    	  </div>

      <!-- Visibility -->
      <div class="cgp-field--vis">
        <label class="cgp-label">{{ t('groups.visibility') }}</label>
        <p class="cgp-help-text">{{ t('groups.visibility_help') }}</p>

        <!-- Inherited visibility (readonly for subgroup) -->
        <div v-if="isSubgroup" class="cgp-inherited-vis">
          <span>{{ t('groups.visibility_inherited') }}</span>
          <span class="cgp-inherited-value">{{ visibilityOptions[parentVisibility] }}</span>
        </div>

        <!-- Visibility selector (top-level) -->
        <div v-else class="cgp-vis-options">
          <label
            v-for="opt in visOptions"
            :key="opt.value"
            :class="['cgp-vis-option', { 'cgp-vis-option--selected': selectedVisibility === opt.value }]"
          >
            <input
              type="radio"
              :value="opt.value"
              v-model="selectedVisibility"
              class="cgp-vis-radio"
            />
            <div class="cgp-vis-body">
              <span class="cgp-vis-name">{{ t(opt.labelKey) }}</span>
              <span class="cgp-vis-desc">{{ t(opt.descKey) }}</span>
            </div>
            <component :is="opt.icon" :size="16" class="cgp-vis-icon" />
          </label>
        </div>
        </div>

      <div v-if="submitError" class="cgp-inline-error" data-testid="create-group-submit-error">
        <ErrorState
          :title="t('groups.create_error')"
          :message="submitError"
          :retry-label="t('common.retry')"
          retry-testid="create-group-submit-retry"
          @retry="handleCreate"
        />
      </div>

      <!-- Actions -->
      <div class="cgp-actions">
        <router-link to="/dashboard/groups" class="cgp-btn-cancel">
          {{ t('groups.cancel') }}
        </router-link>
        <button
          class="cgp-btn-create"
          type="button"
          :disabled="creating"
          @click="handleCreate"
        >
          <Spinner v-if="creating" :size="14" />
          {{ creating ? t('groups.creating') : t('groups.create_button') }}
        </button>
      </div>
      </div>
    </div>
  </PageShell>
</template>

<script setup lang="ts">
import { createGroup } from '@/api/org'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import InputGroup from '@/components/ui-kit/InputGroup.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { getPublicDomain } from '@/config'
import { slugify } from '@/utils/slug'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { FolderTree, Globe, Lock, Loader as Spinner, Users, UsersRound } from '@lucide/vue'
import type { Component } from 'vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const { t } = useI18n()
const { showToast } = useToast()
const route = useRoute()
const router = useRouter()

const groupName = ref('')
const slug = ref('')
const slugTouched = ref(false)
const nameError = ref('')
const submitError = ref<string | null>(null)
const creating = ref(false)
const parentName = ref('')
const parentVisibility = ref('private')

const parentId = computed(() => (route.query.parent_id as string) || '')
const isSubgroup = computed(() => !!parentId.value)

interface VisOption {
  value: string
  labelKey: string
  descKey: string
  icon: Component
}

const visOptions: VisOption[] = [
  {
    value: 'private',
    labelKey: 'groups.visibility_private',
    descKey: 'groups.visibility_private_desc',
    icon: Lock
  },
  {
    value: 'internal',
    labelKey: 'groups.visibility_internal',
    descKey: 'groups.visibility_internal_desc',
    icon: Users
  },
  {
    value: 'public',
    labelKey: 'groups.visibility_public',
    descKey: 'groups.visibility_public_desc',
    icon: Globe
  }
]

const visibilityOptions: Record<string, string> = {
  private: 'Private',
  internal: 'Internal',
  public: 'Public'
}

const selectedVisibility = ref(isSubgroup.value ? parentVisibility.value : 'private')

// Immutable domain prefix — resolved from the runtime env (VEDO_PUBLIC_DOMAIN).
const urlPrefix = computed(() => `${getPublicDomain()}/`)

function onNameInput() {
  nameError.value = ''
  // Auto-fill the slug from the name until the user edits it manually.
  // Transliteration (Cyrillic → Latin) is applied so non-Latin names
  // still produce a valid URL path segment.
  if (!slugTouched.value) {
    slug.value = slugify(groupName.value)
    console.info(
      JSON.stringify({
        level: 'info',
        msg: '[FIX] CreateGroupPage.slug_autofill',
        name: groupName.value,
        slug: slug.value,
        transliterated: /[а-яё]/i.test(groupName.value),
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

async function handleCreate() {
  const trimmed = groupName.value.trim()
  if (!trimmed) {
    nameError.value = t('groups.name_required')
    return
  }

  creating.value = true
  nameError.value = ''
  submitError.value = null

  console.info(
    JSON.stringify({
      event: 'CreateGroupPage.submit',
      name: trimmed,
      visibility: selectedVisibility.value,
      parent_id: parentId.value || null,
      ts: new Date().toISOString()
    })
  )

  try {
    const result = await createGroup({
      name: trimmed,
      slug: slug.value || undefined,
      visibility: selectedVisibility.value,
      parent_id: parentId.value || undefined
    })

    console.info(
      JSON.stringify({
        event: 'CreateGroupPage.success',
        group_id: result.id,
        name: trimmed,
        ts: new Date().toISOString()
      })
    )

    showToast(t('groups.create_success', { name: trimmed }))
    router.push(`/dashboard/groups/${result.id}`)
  } catch (err: unknown) {
    submitError.value = describeApiError(err, t, 'create-group')
    logUiEvent('groups.create.failed', { errorCode: errorCodeOf(err) }, 'debug')
    showToast(t('groups.create_error'), 'error')
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  console.info(
    JSON.stringify({
      event: 'CreateGroupPage.mounted',
      parent_id: parentId.value || null,
      ts: new Date().toISOString()
    })
  )
})
</script>

<style scoped>
.cgp-form {
  width: 100%;
  max-width: 760px;
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.cgp-inline-error {
  width: 100%;
}

.cgp-parent-info {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  border: 1px solid var(--border-default);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-primary);
}

.cgp-card {
  background: var(--card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  padding: var(--space-6);
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: var(--space-6);
}

.cgp-field,
.cgp-field--vis {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cgp-label {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.cgp-input {
  width: 100%;
  min-height: var(--control-height-md);
  padding: 0 var(--space-3);
  border-radius: var(--radius-md);
  border: 1px solid var(--border-default);
  background: var(--surface-sunken);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  outline: none;
  transition: border-color var(--transition-fast);
}

.cgp-input:hover:not(:disabled) {
  border-color: var(--primary-border);
}

.cgp-input:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.cgp-input::placeholder {
  color: var(--text-muted);
}

.cgp-input:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.cgp-help-text {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  line-height: var(--line-height-normal);
  color: var(--text-muted);
}

.cgp-error-text {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--destructive-text);
}

.cgp-inherited-vis {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  background: var(--surface-secondary);
  border: 1px solid var(--border-default);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.cgp-inherited-value {
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.cgp-vis-options {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.cgp-vis-option {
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

.cgp-vis-option:hover {
  border-color: var(--primary-border);
}

.cgp-vis-option--selected {
  background: var(--primary-muted);
  border-color: var(--primary-border);
}

.cgp-vis-radio {
  margin-top: 2px;
  accent-color: var(--primary);
  flex-shrink: 0;
}

.cgp-vis-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: var(--space-0);
}

.cgp-vis-name {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  color: var(--text-primary);
}

.cgp-vis-desc {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  line-height: var(--line-height-normal);
  color: var(--text-secondary);
}

.cgp-vis-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.cgp-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  padding-top: var(--space-2);
}

.cgp-btn-cancel {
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

.cgp-btn-cancel:hover {
  background: var(--surface-hover);
  text-decoration: none;
}

.cgp-btn-create {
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

.cgp-btn-create:hover:not(:disabled) {
  background: var(--primary-hover);
}

.cgp-btn-create:active:not(:disabled) {
  background: var(--primary-dark);
}

.cgp-btn-create:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.cgp-btn-cancel:focus-visible,
.cgp-btn-create:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .cgp-card {
    padding: var(--space-4);
  }
}
</style>
