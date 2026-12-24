<!-- @ctx: Releases page — list, maintainer-gated publish, error/retry/unavailable states -->
<template>
  <div class="releases-page" data-testid="releases-page" role="main" :aria-label="t('releases.page_label')">
    <header class="releases-page__header">
      <div>
        <p class="releases-page__eyebrow">{{ t('releases.eyebrow') }}</p>
        <h1 class="releases-page__title">{{ t('releases.title') }}</h1>
      </div>
      <div class="releases-page__actions">
        <StarButton
          :starred="starState.starred"
          :count="starState.count"
          :loading="starBusy"
          :disabled="!projectId"
          @toggle="onToggleStar"
        />
        <button
          class="releases-page__btn releases-page__btn--primary"
          type="button"
          data-testid="release-publish-button"
          :disabled="!canPublish"
          @click="showPublishDialog = true"
        >
          {{ t('releases.publish_button') }}
        </button>
        <button class="releases-page__btn" type="button" @click="fetchReleases">
          {{ t('common.retry') }}
        </button>
      </div>
    </header>

    <p v-if="roleExplanation" class="releases-page__explanation" data-testid="release-role-explanation" role="status">
      {{ roleExplanation }}
    </p>

    <div v-if="loading" class="releases-page__state" role="status">{{ t('releases.loading') }}</div>
    <div v-else-if="error" class="releases-page__state releases-page__state--error" role="alert">
      <span>{{ error }}</span>
      <button class="releases-page__btn" type="button" @click="fetchReleases">
        {{ t('common.retry') }}
      </button>
    </div>
    <template v-else>
      <p v-if="unavailable" class="releases-page__explanation" role="status">
        {{ t('releases.unavailable') }}
      </p>
      <ReleaseList :releases="releases" :project-id="projectId" />
      <DoiCitationCard
        v-if="latestRelease"
        :doi="latestRelease.doi ?? null"
        :release-tag="latestRelease.tagName"
        :release-title="latestRelease.name"
        :authors="latestRelease.authorName"
        :published-at="latestRelease.createdAt"
        :registering="doiBusy"
        :error="doiError"
        @register="onRegisterDoi"
        @copy="onCopyCitation"
      />
    </template>

    <PublishSnapshotDialog
      :open="showPublishDialog"
      :ontology-id="projectId"
      :ontology-name="projectName"
      @close="showPublishDialog = false"
      @published="handlePublished"
    />
  </div>
</template>

<script setup lang="ts">
import { mapApiError } from '@/api/errors'
import { listMembers } from '@/api/org'
import {
  type ReleaseInfo,
  getReleaseCitation,
  listReleases,
  registerReleaseDoi
} from '@/api/releases'
import { type StarState, getStarState, starProject, unstarProject } from '@/api/social'
import { getSession, getUserRole } from '@/auth/session'
import PublishSnapshotDialog from '@/components/ontology/PublishSnapshotDialog.vue'
import DoiCitationCard from '@/components/organisms/DoiCitationCard.vue'
import ReleaseList from '@/components/organisms/ReleaseList.vue'
import StarButton from '@/components/organisms/StarButton.vue'
import { useI18n } from '@/composables/useI18n'
import { useToast } from '@/composables/useToast'
import { logUiEvent } from '@/utils/structured-logger'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const { showToast } = useToast()
const projectId = computed(() => String(route.params.id ?? ''))
const projectName = ref('')

const loading = ref(false)
const unavailable = ref(false)
const error = ref<string | null>(null)
const releases = ref<ReleaseInfo[]>([])
const showPublishDialog = ref(false)
const role = ref<string | null>(getUserRole())

const starState = ref<StarState>({ starred: false, count: 0 })
const starBusy = ref(false)
const doiBusy = ref(false)
const doiError = ref<string | null>(null)
const latestRelease = computed(() => releases.value[0] ?? null)

async function loadStarState(): Promise<void> {
  if (!projectId.value) return
  try {
    starState.value = await getStarState(projectId.value)
  } catch {
    // Non-blocking: star state is optional context.
  }
}

async function onToggleStar(next: boolean): Promise<void> {
  starBusy.value = true
  try {
    starState.value = next
      ? await starProject(projectId.value)
      : await unstarProject(projectId.value)
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err))
  } finally {
    starBusy.value = false
  }
}

async function onRegisterDoi(): Promise<void> {
  if (!latestRelease.value) return
  doiBusy.value = true
  doiError.value = null
  try {
    const updated = await registerReleaseDoi(projectId.value, latestRelease.value.id)
    const idx = releases.value.findIndex((r) => r.id === latestRelease.value?.id)
    if (idx >= 0) {
      releases.value = [
        ...releases.value.slice(0, idx),
        { ...releases.value[idx], doi: updated.doi ?? releases.value[idx].doi },
        ...releases.value.slice(idx + 1)
      ]
    }
    await getReleaseCitation(projectId.value, latestRelease.value.id)
  } catch (err) {
    doiError.value = err instanceof Error ? err.message : String(err)
  } finally {
    doiBusy.value = false
  }
}

function onCopyCitation(): void {
  showToast(t('social.doi_copied'))
}

const PUBLISH_ROLES = ['owner', 'maintainer', 'admin']
const canPublish = computed(() => PUBLISH_ROLES.includes((role.value ?? '').toLowerCase()))
const roleExplanation = computed(() => (canPublish.value ? null : t('releases.role_denied')))

async function resolveRole(): Promise<void> {
  try {
    const members = await listMembers(projectId.value)
    const userId = getSession()?.userId
    const match = members.find((member) => member.userId === userId)
    if (match?.role) role.value = match.role
  } catch {
    // Fallback to session role.
  }
}

async function fetchReleases(): Promise<void> {
  loading.value = true
  error.value = null
  unavailable.value = false
  try {
    releases.value = await listReleases(projectId.value)
    logReleases('load', { count: releases.value.length })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    if (mapped.code === 'unavailable') {
      unavailable.value = true
      releases.value = []
    } else {
      error.value = mapped.message
    }
    logReleases('load_failed', { errorCode: mapped.code }, 'error')
  } finally {
    loading.value = false
  }
}

function handlePublished(versionName: string, release?: ReleaseInfo): void {
  showPublishDialog.value = false
  if (release) {
    releases.value = [release, ...releases.value.filter((item) => item.id !== release.id)]
  } else {
    void fetchReleases()
  }
  showToast(t('releases.published_toast', { tag: versionName }))
  logReleases('published', { tag: versionName }, 'info')
}

function logReleases(
  action: string,
  extra: Record<string, unknown> = {},
  level: 'debug' | 'info' | 'error' = 'debug'
): void {
  logUiEvent('ui.releases', { action, projectId: projectId.value, ...extra }, level)
}

onMounted(() => {
  void resolveRole()
  void fetchReleases()
  void loadStarState()
  if (route.query.publish === '1') {
    showPublishDialog.value = true
    logReleases('publish_dialog_open', { source: 'workspace' })
  }
})
</script>

<style scoped>
.releases-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.releases-page__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.releases-page__eyebrow {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.releases-page__title {
  margin: var(--space-1) 0 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
}

.releases-page__actions {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}

.releases-page__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-primary);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.releases-page__btn:hover:not(:disabled) {
  background: var(--surface-hover);
}

.releases-page__btn--primary {
  background: var(--primary);
  border-color: var(--primary-border);
  color: var(--primary-foreground);
}

.releases-page__btn--primary:hover:not(:disabled) {
  background: var(--primary-hover);
}

.releases-page__btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.releases-page__btn:focus-visible {
  outline: 2px solid var(--border-focus);
  outline-offset: 2px;
}

.releases-page__explanation {
  margin: 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--status-warning);
  border-radius: var(--radius-md);
  background: var(--status-warning-bg);
  color: var(--text-primary);
  font-size: var(--font-size-sm);
}

.releases-page__state {
  padding: var(--space-8);
  text-align: center;
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.releases-page__state--error {
  color: var(--destructive-text);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

@media (max-width: 640px) {
  .releases-page {
    padding: var(--space-4);
  }
}
</style>
