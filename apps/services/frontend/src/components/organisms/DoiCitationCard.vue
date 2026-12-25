<!-- @ctx: DOI and release citation card — DOI registration state, copy citation, unavailable fallback -->
<template>
	<section
		class="doi-card"
		data-testid="doi-citation-card"
		:aria-label="t('social.doi_card_label')"
	>
		<header class="doi-card__header">
			<h2 class="doi-card__title">{{ releaseTitle || releaseTag || t("social.doi_untitled") }}</h2>
			<span v-if="releaseTag" class="doi-card__tag">{{ releaseTag }}</span>
		</header>

		<p v-if="unavailable" class="doi-card__state" role="status" data-testid="doi-unavailable">
			{{ t("social.doi_unavailable") }}
		</p>
		<p v-else-if="doi" class="doi-card__doi" data-testid="doi-value">
			<span class="doi-card__label">{{ t("social.doi_label") }}</span>
			<a
				class="doi-card__link"
				:href="`https://doi.org/${doi}`"
				target="_blank"
				rel="noopener noreferrer"
			>
				{{ doi }}
			</a>
		</p>
		<template v-else>
			<p class="doi-card__state" data-testid="doi-not-registered">
				{{ t("social.doi_not_registered") }}
			</p>
			<button
				type="button"
				class="doi-card__register"
				data-testid="doi-register-button"
				:disabled="disabled || registering"
				@click="$emit('register')"
			>
				{{ registering ? t("social.doi_registering") : t("social.doi_register") }}
			</button>
		</template>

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

		<button
			type="button"
			class="doi-card__copy"
			data-testid="doi-copy-citation"
			:disabled="disabled"
			@click="copyCitation"
		>
			{{ copied ? t("social.doi_copied") : t("social.doi_copy_citation") }}
		</button>

		<p v-if="error" class="doi-card__error" role="alert">{{ error }}</p>
	</section>
</template>

<script setup lang="ts">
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
.doi-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-2);
	padding: var(--space-3);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-md);
	background-color: var(--surface-secondary);
}

.doi-card__header {
	display: flex;
	align-items: center;
	gap: var(--space-2);
}

.doi-card__title {
	margin: 0;
	font-size: var(--font-size-base);
	font-weight: var(--font-weight-semibold);
}

.doi-card__tag {
	padding: var(--space-1) var(--space-2);
	border-radius: var(--radius-full);
	background-color: var(--surface-tertiary);
	font-size: var(--font-size-xs);
}

.doi-card__state,
.doi-card__doi {
	margin: 0;
	font-size: var(--font-size-sm);
	color: var(--text-secondary);
}

.doi-card__label {
	color: var(--text-muted);
	margin-right: var(--space-1);
	font-size: var(--font-size-xs);
}

.doi-card__link {
	color: var(--primary);
}

.doi-card__register,
.doi-card__copy {
	align-self: flex-start;
	padding: var(--space-1) var(--space-2);
	border: 1px solid var(--border-default);
	border-radius: var(--radius-sm);
	background-color: var(--card);
	color: var(--text-secondary);
	font-size: var(--font-size-xs);
	cursor: pointer;
}

.doi-card__register:disabled,
.doi-card__copy:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}

.doi-card__meta {
	display: grid;
	grid-template-columns: auto 1fr;
	gap: var(--space-1) var(--space-2);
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

.doi-card__error {
	margin: 0;
	font-size: var(--font-size-xs);
	color: var(--status-error);
}
</style>
