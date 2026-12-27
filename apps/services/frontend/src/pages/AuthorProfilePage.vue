<!-- @ctx: Public author profile page — accessible without auth, hides private fields (US-social.profiles.view-author-profile) -->
<template>
  <PageShell class="profile-page" :aria-label="t('social.profile_page_label')">
    <PageHeader
      v-if="profile"
      data-testid="author-profile"
      :icon="UserRound"
      :eyebrow="t('social.profile_page_label')"
      :title="profile.display_name"
      :subtitle="profile.bio"
      :hint="t('social.profile_page_hint')"
    >
      <template #actions>
        <Badge :text="`@${profile.handle}`" variant="default" />
      </template>
    </PageHeader>
    <PageHeader
      v-else
      :icon="UserRound"
      :eyebrow="t('social.profile_page_label')"
      :title="t('social.profile_page_label')"
      :hint="t('social.profile_page_hint')"
    />

    <div
      v-if="loading"
      class="ui-list-state profile-page__state"
      role="status"
      aria-busy="true"
      data-testid="author-profile-loading"
    >
      <span>{{ t("common.loading") }}</span>
      <Skeleton :lines="4" :height="14" :width="70" />
    </div>
    <div
      v-else-if="error"
      class="ui-list-state profile-page__state profile-page__state--error"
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
      <section class="profile-page__stats" :aria-label="t('social.profile_stats_label')">
        <StatCard
          class="profile-page__stat"
          :label="t('social.profile_rating')"
          :value="profile.rating"
        />
        <StatCard
          class="profile-page__stat"
          :label="t('social.profile_contributions')"
          :value="profile.contribution_count"
        />
        <StatCard
          class="profile-page__stat"
          :label="t('social.profile_forks')"
          :value="profile.fork_count"
        />
      </section>

      <Panel class="profile-page__ontologies" flush :title="t('social.profile_ontologies')">
        <div v-if="ontologies.length === 0" class="ui-list-state" data-testid="author-profile-ontologies-empty">
          <EmptyState :title="t('social.profile_no_ontologies')" />
        </div>
        <ul v-else class="ui-list profile-page__list">
          <li
            v-for="onto in ontologies"
            :key="onto.project_id || onto.id"
            class="ui-list-row profile-page__onto-item"
          >
            <span class="ui-list-row-icon" aria-hidden="true"><BookOpen :size="16" /></span>
            <span class="ui-list-row-main">
              <RouterLink
                class="ui-list-row-name profile-page__onto-name"
                :to="`/project/${onto.project_id || onto.id}/overview`"
                data-testid="author-ontology-link"
              >
                {{ onto.name }}
              </RouterLink>
              <span class="ui-list-row-desc profile-page__onto-desc">{{ onto.description }}</span>
            </span>
          </li>
        </ul>
      </Panel>

      <SponsorshipPanel
        :author-name="profile.display_name"
        :tiers="tiers"
        :unavailable="sponsorshipUnavailable"
        :processing="sponsoring"
        :error="sponsorError"
        @sponsor="onSponsor"
      />
      <p v-if="sponsorMessage" class="ui-help profile-page__state" role="status" data-testid="sponsorship-result">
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
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import SponsorshipPanel from '@/components/organisms/SponsorshipPanel.vue'
import Badge from '@/components/ui-kit/Badge.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Panel from '@/components/ui-kit/Panel.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import StatCard from '@/components/ui-kit/StatCard.vue'
import { useI18n } from '@/composables/useI18n'
import { sponsorshipStatusLabel } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { BookOpen, UserRound } from '@lucide/vue'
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
.profile-page__stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: var(--space-3);
}

.profile-page__list {
  display: flex;
  flex-direction: column;
}
</style>
