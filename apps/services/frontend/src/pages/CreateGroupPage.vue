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

    <div class="cgp-form ui-form">
      <!-- Parent Group Info (when creating subgroup) -->
      <div v-if="parentName" class="cgp-parent-info">
        <FolderTree :size="16" />
        <span>{{ t('groups.parent_group') }}: {{ parentName }}</span>
      </div>

      <!-- Form Card -->
      <div class="cgp-card ui-form-card">
      <!-- Group Name -->
      <div class="cgp-field ui-field">
        <label class="cgp-label ui-label" for="cgp-name-input">{{ t('groups.group_name') }}</label>
        <input
          id="cgp-name-input"
          v-model="groupName"
          type="text"
          class="cgp-input ui-input"
          :placeholder="t('groups.name_placeholder')"
          :aria-label="t('groups.group_name')"
          :data-tooltip="t('ui_tooltips.create_group_name')"
          @input="onNameInput"
        />
        <p v-if="nameError" class="cgp-error-text ui-error-text" role="alert">{{ nameError }}</p>
        <p class="cgp-help-text ui-help">{{ t('groups.name_help') }}</p>
      </div>

    	  <!-- Group URL / Slug (editable) -->
    	  <div class="cgp-field ui-field">
    	    <label class="cgp-label ui-label" for="cgp-slug-input">{{ t('groups.group_url') }}</label>
	    <InputGroup
	      :id="'cgp-slug-input'"
	      v-model="slug"
	      :prefix="urlPrefix"
	      :placeholder="t('groups.slug_placeholder')"
	      :disabled="creating"
	      :aria-label="t('groups.group_url')"
	      @update:modelValue="onSlugInput"
	    />
    	    <p class="cgp-help-text ui-help">{{ t('groups.slug_help') }}</p>
    	  </div>

      <!-- Visibility -->
      <div class="cgp-field--vis ui-field">
        <label class="cgp-label ui-label">{{ t('groups.visibility') }}</label>
        <p class="cgp-help-text ui-help">{{ t('groups.visibility_help') }}</p>

        <!-- Inherited visibility (readonly for subgroup) -->
        <div v-if="isSubgroup" class="cgp-inherited-vis">
          <span>{{ t('groups.visibility_inherited') }}</span>
          <span class="cgp-inherited-value">{{ visibilityOptions[parentVisibility] }}</span>
        </div>

        <!-- Visibility selector (top-level) -->
        <div v-else class="cgp-vis-options ui-choice-list">
          <label
            v-for="opt in visOptions"
            :key="opt.value"
            :class="[
              'cgp-vis-option',
              'ui-choice-card',
              { 'cgp-vis-option--selected ui-choice-card--selected': selectedVisibility === opt.value }
            ]"
          >
            <input
              type="radio"
              :value="opt.value"
              v-model="selectedVisibility"
              class="cgp-vis-radio ui-choice-radio"
              :data-tooltip="t('ui_tooltips.create_group_visibility')"
            />
            <div class="cgp-vis-body ui-choice-body">
              <span class="cgp-vis-name ui-choice-name">{{ t(opt.labelKey) }}</span>
              <span class="cgp-vis-desc ui-choice-desc">{{ t(opt.descKey) }}</span>
            </div>
            <component :is="opt.icon" :size="16" class="cgp-vis-icon ui-choice-icon" />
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
      <div class="cgp-actions ui-form-actions">
        <LinkButton to="/dashboard/groups" class="cgp-btn-cancel" :data-tooltip="t('ui_tooltips.create_group_cancel')">
          {{ t('groups.cancel') }}
        </LinkButton>
        <PrimaryButton
          class="cgp-btn-create"
          :loading="creating"
          :disabled="creating"
          :data-tooltip="t('ui_tooltips.create_group_submit')"
          @click="handleCreate"
        >
          {{ creating ? t('groups.creating') : t('groups.create_button') }}
        </PrimaryButton>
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
import LinkButton from '@/components/ui-kit/LinkButton.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { getPublicDomain } from '@/config'
import { slugify } from '@/utils/slug'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { FolderTree, Globe, Lock, Users, UsersRound } from '@lucide/vue'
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
</style>
