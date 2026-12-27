<!-- @ctx: DOI and release citation card — DOI registration state, copy citation, unavailable fallback -->
<template>
  <Panel
    class="doi-card"
    data-testid="doi-citation-card"
    :aria-label="t('social.doi_card_label')"
  >
    <template #header>
      <div class="doi-card__header">
        <h2 class="doi-card__title">{{ releaseTitle || releaseTag || t("social.doi_untitled") }}</h2>
        <Badge v-if="releaseTag" :text="releaseTag" variant="default" />
      </div>
    </template>

    <div class="doi-card__body">
      <p v-if="unavailable" class="doi-card__state" role="status" data-testid="doi-unavailable">
        {{ t("social.doi_unavailable") }}
      </p>
      <p v-else-if="doi" class="doi-card__doi" data-testid="doi-value">
        <span class="doi-card__label">{{ t("social.doi_label") }}</span>
        <a
          class="ui-link"
          :href="`https://doi.org/${doi}`"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ doi }}
        </a>
      </p>
      <div v-else class="doi-card__register-row">
        <p class="doi-card__state" data-testid="doi-not-registered">
          {{ t("social.doi_not_registered") }}
        </p>
        <PrimaryButton
          size="sm"
          data-testid="doi-register-button"
          :loading="registering"
          :disabled="disabled || registering"
          @click="$emit('register')"
        >
          {{ registering ? t("social.doi_registering") : t("social.doi_register") }}
        </PrimaryButton>
      </div>

      <dl v-if="authors || publishedAt" class="doi-card__meta">
        <template v-if="authors">
          <dt>{{ t("social.doi_authors") }}</dt>
          <dd>{{ authors }}</dd>
        </template>
        <template v-if="publishedAt">
          <dt>{{ t("social.doi_published") }}</dt>
          <dd>{{ formattedPublishedAt }}</dd>
        </template>
      </dl>

      <div class="ui-form-actions doi-card__actions">
        <GhostButton
          size="sm"
          data-testid="doi-copy-citation"
          :disabled="disabled"
          @click="copyCitation"
        >
          {{ copied ? t("social.doi_copied") : t("social.doi_copy_citation") }}
        </GhostButton>
      </div>

      <p v-if="error" class="ui-error-text" role="alert">{{ error }}</p>
    </div>
  </Panel>
</template>

<script setup lang="ts">
import Badge from '@/components/ui-kit/Badge.vue'
import GhostButton from '@/components/ui-kit/GhostButton.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import PrimaryButton from '@/components/ui-kit/PrimaryButton.vue'
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    doi?: string | null
    releaseTag?: string
    releaseTitle?: string
    authors?: string
    publishedAt?: string
    unavailable?: boolean
    disabled?: boolean
    registering?: boolean
    error?: string | null
  }>(),
  {
    doi: null,
    releaseTag: '',
    releaseTitle: '',
    authors: '',
    publishedAt: '',
    unavailable: false,
    disabled: false,
    registering: false,
    error: null
  }
)

const emit = defineEmits<{
  register: []
  copy: [text: string]
}>()

const { t, locale } = useI18n()
const copied = ref(false)

const formattedPublishedAt = computed(() => {
  if (!props.publishedAt) return ''
  const date = new Date(props.publishedAt)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(locale.value, {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(date)
})

const citation = computed(() => {
  const parts = [
    props.authors,
    props.releaseTitle || props.releaseTag,
    props.publishedAt,
    props.doi ? `DOI: ${props.doi}` : ''
  ].filter(Boolean)
  return parts.join('. ')
})

async function copyCitation(): Promise<void> {
  emit('copy', citation.value)
  try {
    await navigator.clipboard?.writeText(citation.value)
  } catch {
    // Clipboard access may be denied; the copy event still fires for callers.
  }
  copied.value = true
  setTimeout(() => {
    copied.value = false
  }, 2000)
}
</script>

<style scoped>
.doi-card__header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.doi-card__title {
  margin: 0;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.doi-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}

.doi-card__state,
.doi-card__doi {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.doi-card__register-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.doi-card__label {
  color: var(--text-muted);
  margin-right: var(--space-1);
  font-size: var(--font-size-xs);
}

.doi-card__meta {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: var(--space-1) var(--space-3);
  margin: 0;
  font-size: var(--font-size-xs);
}

.doi-card__meta dt {
  color: var(--text-muted);
}

.doi-card__meta dd {
  margin: 0;
  color: var(--text-secondary);
}

.doi-card__actions {
  justify-content: flex-start;
  padding-top: 0;
}
</style>
