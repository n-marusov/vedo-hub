<!-- @ctx: Releases page — list, maintainer-gated publish, error/retry/unavailable states -->
<template>
  <PageShell class="releases-page" data-testid="releases-page" :aria-label="t('releases.page_label')">
    <PageHeader
      :icon="Tag"
      :eyebrow="t('releases.eyebrow')"
      :title="t('releases.title')"
      :hint="t('releases.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.projects'), to: '/dashboard/projects' },
        { label: projectLabel, to: `/project/${projectId}/overview` },
        { label: t('releases.title') }
      ]"
    >
      <template #actions>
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
          :title="!canPublish ? t('releases.role_denied') : undefined"
          @click="showPublishDialog = true"
        >
          {{ t('releases.publish_button') }}
        </button>
      </template>
    </PageHeader>

    <p v-if="roleExplanation" class="releases-page__explanation" data-testid="release-role-explanation" role="status">
      {{ roleExplanation }}
    </p>

    <div
      v-if="loading"
      class="releases-page__state"
      role="status"
      aria-busy="true"
      data-testid="releases-loading"
    >
      <span>{{ t('releases.loading') }}</span>
      <Skeleton :lines="3" :height="14" :width="70" />
    </div>
    <div v-else-if="error" class="releases-page__state releases-page__state--error" data-testid="releases-error">
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="releases-retry"
        @retry="fetchReleases"
      />
    </div>
    <template v-else>
      <p v-if="unavailable" class="releases-page__explanation" role="status">
        {{ t('releases.unavailable') }}
      </p>
      <ReleaseList :releases="releases" :project-id="projectId">
        <template #actions>
          <button
            v-if="canPublish"
            class="releases-page__btn releases-page__btn--primary"
            type="button"
            data-testid="release-empty-publish"
            @click="showPublishDialog = true"
          >
            {{ t('releases.publish_button') }}
          </button>
        </template>
      </ReleaseList>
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
      :ontology-name="projectLabel"
      @close="showPublishDialog = false"
      @published="handlePublished"
    />
  </PageShell>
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
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import PublishSnapshotDialog from '@/components/ontology/PublishSnapshotDialog.vue'
import DoiCitationCard from '@/components/organisms/DoiCitationCard.vue'
import ReleaseList from '@/components/organisms/ReleaseList.vue'
import StarButton from '@/components/organisms/StarButton.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import { useProjectContext } from '@/composables/useProjectContext'
import { useToast } from '@/composables/useToast'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError } from '@/utils/user-facing-error'
import { Tag } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t } = useI18n()
const { showToast } = useToast()
const projectId = computed(() => String(route.params.id ?? ''))
const { label: projectLabel } = useProjectContext(projectId)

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
    const loaded = await listReleases(projectId.value)
    const seen = new Set<string>()
    releases.value = loaded.filter((release) => {
      if (seen.has(release.id)) return false
      seen.add(release.id)
      return true
    })
    logReleases('load', { count: releases.value.length })
  } catch (err: unknown) {
    const mapped = mapApiError(err)
    if (mapped.code === 'unavailable') {
      unavailable.value = true
      releases.value = []
    } else {
      error.value = describeApiError(err, t, 'releases')
    }
    logReleases('load_failed', { errorCode: mapped.code }, 'debug')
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

</style>
