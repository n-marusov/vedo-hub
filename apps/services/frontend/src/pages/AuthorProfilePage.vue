<!-- @ctx: Public author profile page — accessible without auth, hides private fields (US-social.profiles.view-author-profile) -->
<template>
  <PageShell class="profile-page" width="narrow" :aria-label="t('social.profile_page_label')">
    <div class="profile-page__crumbs">
      <span class="profile-page__public-label">{{ t('social.profile_page_label') }}</span>
      <InfoHint :text="t('social.profile_page_hint')" />
    </div>
    <div
      v-if="loading"
      class="profile-page__state"
      role="status"
      aria-busy="true"
      data-testid="author-profile-loading"
    >
      <span>{{ t("common.loading") }}</span>
      <Skeleton :lines="4" :height="14" :width="70" />
    </div>
    <div
      v-else-if="error"
      class="profile-page__state profile-page__state--error"
      data-testid="author-profile-error"
    >
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="author-profile-retry"
        @retry="loadProfile"
      />
    </div>
    <template v-else-if="profile">
      <header class="profile-page__header" data-testid="author-profile">
        <div class="profile-page__avatar" aria-hidden="true">
          {{ profile.display_name.slice(0, 1) }}
        </div>
        <div class="profile-page__info">
          <h1 class="profile-page__name">{{ profile.display_name }}</h1>
          <p class="profile-page__handle">@{{ profile.handle }}</p>
          <p class="profile-page__bio">{{ profile.bio }}</p>
        </div>
      </header>

      <section class="profile-page__stats" :aria-label="t('social.profile_stats_label')">
        <div class="profile-page__stat">
          <span class="profile-page__stat-value">{{ profile.rating }}</span>
          <span class="profile-page__stat-label">{{ t("social.profile_rating") }}</span>
        </div>
        <div class="profile-page__stat">
          <span class="profile-page__stat-value">{{ profile.contribution_count }}</span>
          <span class="profile-page__stat-label">{{ t("social.profile_contributions") }}</span>
        </div>
        <div class="profile-page__stat">
          <span class="profile-page__stat-value">{{ profile.fork_count }}</span>
          <span class="profile-page__stat-label">{{ t("social.profile_forks") }}</span>
        </div>
      </section>

      <section class="profile-page__ontologies">
        <h2 class="profile-page__section-title">{{ t("social.profile_ontologies") }}</h2>
        <div v-if="ontologies.length === 0" data-testid="author-profile-ontologies-empty">
          <EmptyState :title="t('social.profile_no_ontologies')" />
        </div>
        <ul v-else class="profile-page__list">
          <li
            v-for="onto in ontologies"
            :key="onto.project_id || onto.id"
            class="profile-page__onto-item"
          >
            <RouterLink
              class="profile-page__onto-name"
              :to="`/project/${onto.project_id || onto.id}/overview`"
              data-testid="author-ontology-link"
            >
              {{ onto.name }}
            </RouterLink>
            <span class="profile-page__onto-desc">{{ onto.description }}</span>
          </li>
        </ul>
      </section>

      <SponsorshipPanel
        :author-name="profile.display_name"
        :tiers="tiers"
        :unavailable="sponsorshipUnavailable"
        :processing="sponsoring"
        :error="sponsorError"
        @sponsor="onSponsor"
      />
      <p v-if="sponsorMessage" class="profile-page__state" role="status" data-testid="sponsorship-result">
        {{ sponsorMessage }}
      </p>
    </template>
  </PageShell>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import {
  type PublicProfile,
  type PublishedOntology,
  type SponsorshipTier,
  createSponsorship,
  getPublicProfile,
  listPublicOntologies,
  listSponsorshipTiers
} from '@/api/social'
import PageShell from '@/components/layout/PageShell.vue'
import SponsorshipPanel from '@/components/organisms/SponsorshipPanel.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import InfoHint from '@/components/ui-kit/InfoHint.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { sponsorshipStatusLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const handle = computed(() => String(route.params.handle ?? ''))

const profile = ref<PublicProfile | null>(null)
const ontologies = ref<PublishedOntology[]>([])
const tiers = ref<SponsorshipTier[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const sponsoring = ref(false)
const sponsorError = ref<string | null>(null)
const sponsorMessage = ref<string | null>(null)
const sponsorshipUnavailable = ref(false)

async function loadProfile(): Promise<void> {
  if (!handle.value) return
  loading.value = true
  error.value = null
  try {
    const [loadedProfile, loadedOntologies, loadedTiers] = await Promise.all([
      getPublicProfile(handle.value),
      listPublicOntologies(handle.value).catch(() => []),
      listSponsorshipTiers(handle.value).catch(() => [])
    ])
    profile.value = loadedProfile
    ontologies.value = loadedOntologies
    tiers.value = loadedTiers
  } catch (err) {
    const mapped = mapApiError(err)
    error.value =
      mapped.code === 'not_found'
        ? t('social.profile_not_found')
        : describeApiError(err, t, 'author-profile')
    logUiEvent('author_profile.load.failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

async function onSponsor(tierId: string): Promise<void> {
  sponsoring.value = true
  sponsorError.value = null
  sponsorMessage.value = null
  try {
    const result = await createSponsorship(handle.value, tierId)
    sponsorMessage.value = t('social.profile_sponsored', {
      status: sponsorshipStatusLabel(result.status, t)
    })
  } catch (err) {
    const mapped = mapApiError(err)
    if (mapped.code === 'unavailable' || /PAYMENT_PROVIDER/i.test(mapped.message)) {
      sponsorshipUnavailable.value = true
    } else {
      sponsorError.value = describeApiError(err, t, 'author-profile')
    }
  } finally {
    sponsoring.value = false
  }
}

onMounted(loadProfile)
</script>

<style scoped>
.profile-page__crumbs {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.profile-page__header {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

.profile-page__avatar {
  width: 64px;
  height: 64px;
  border-radius: var(--radius-full);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary-muted);
  border: 1px solid var(--primary-border);
  color: var(--primary-text);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
}

.profile-page__name {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  line-height: 1.25;
  color: var(--text-primary);
}

.profile-page__handle,
.profile-page__bio {
  margin: var(--space-1) 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.profile-page__stats {
  display: flex;
  gap: var(--space-4);
  flex-wrap: wrap;
}

.profile-page__stat {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
  min-width: 128px;
}

.profile-page__stat-value {
  font-family: var(--font-family-heading);
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
  font-variant-numeric: tabular-nums;
  color: var(--text-primary);
}

.profile-page__stat-label {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.profile-page__section-title {
  margin: 0 0 var(--space-2);
  font-family: var(--font-family-heading);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-semibold);
  color: var(--text-primary);
}

.profile-page__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.profile-page__onto-item {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
}

.profile-page__onto-name {
  font-weight: var(--font-weight-medium);
  color: var(--primary-text);
  text-decoration: none;
  border-radius: var(--radius-sm);
}

.profile-page__onto-name:hover {
  text-decoration: underline;
}

.profile-page__onto-name:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.profile-page__onto-desc {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.profile-page__state {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-secondary);
}

.profile-page__state--error {
  color: var(--destructive-text);
}

.profile-page__retry {
  margin-left: var(--space-2);
  min-height: var(--control-height-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: var(--card);
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
}

.profile-page__retry:hover {
  background: var(--surface-hover);
}

.profile-page__retry:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

@media (max-width: 640px) {
  .profile-page__header { flex-direction: column; align-items: flex-start; }
}
</style>
