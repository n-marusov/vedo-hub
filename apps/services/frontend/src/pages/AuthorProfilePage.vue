<!-- @ctx: Public author profile page — accessible without auth, hides private fields (US-social.profiles.view-author-profile) -->
<template>
  <div class="profile-page" role="main" :aria-label="t('social.profile_page_label')">
    <p v-if="loading" class="profile-page__state" role="status">{{ t("common.loading") }}</p>
    <div v-else-if="error" class="profile-page__state profile-page__state--error" role="alert">
      <span>{{ error }}</span>
      <button type="button" class="profile-page__retry" @click="loadProfile">
        {{ t("common.retry") }}
      </button>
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

      <section class="profile-page__stats" aria-label="Contribution">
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
        <p v-if="ontologies.length === 0" class="profile-page__state">{{ t("social.profile_no_ontologies") }}</p>
        <ul v-else class="profile-page__list">
          <li v-for="onto in ontologies" :key="onto.id" class="profile-page__onto">
            <span class="profile-page__onto-name">{{ onto.name }}</span>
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
  </div>
</template>

<script setup lang="ts">
import {
  type PublicProfile,
  type PublishedOntology,
  type SponsorshipTier,
  createSponsorship,
  getPublicProfile,
  listPublicOntologies,
  listSponsorshipTiers
} from '@/api/social'
import SponsorshipPanel from '@/components/organisms/SponsorshipPanel.vue'
import { useI18n } from '@/composables/useI18n'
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
    error.value = err instanceof Error ? err.message : String(err)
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
      status: result.status
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    if (/unavailable|PAYMENT_PROVIDER/i.test(message)) {
      sponsorshipUnavailable.value = true
    } else {
      sponsorError.value = message
    }
  } finally {
    sponsoring.value = false
  }
}

onMounted(loadProfile)
</script>

<style scoped>
.profile-page {
  padding: 24px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 860px;
}

.profile-page__header {
  display: flex;
  align-items: center;
  gap: 16px;
}

.profile-page__avatar {
  width: 64px;
  height: 64px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--primary);
  color: var(--text-inverse);
  font-size: 24px;
  font-weight: 600;
}

.profile-page__name {
  margin: 0;
  font-size: 22px;
}

.profile-page__handle,
.profile-page__bio {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.profile-page__stats {
  display: flex;
  gap: 24px;
}

.profile-page__stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 16px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  min-width: 120px;
}

.profile-page__stat-value {
  font-size: 20px;
  font-weight: 600;
}

.profile-page__stat-label {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.profile-page__section-title {
  margin: 0 0 8px;
  font-size: var(--font-size-base);
}

.profile-page__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.profile-page__onto {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
}

.profile-page__onto-name {
  font-weight: 500;
}

.profile-page__onto-desc {
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.profile-page__state {
  margin: 0;
  font-size: var(--font-size-sm);
  color: var(--text-muted);
}

.profile-page__state--error {
  color: var(--status-error);
}

.profile-page__retry {
  margin-left: 8px;
  padding: 4px 10px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: var(--card);
  color: var(--text-secondary);
  cursor: pointer;
}
</style>
