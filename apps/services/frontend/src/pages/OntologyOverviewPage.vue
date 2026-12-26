<!-- @ctx: Ontology overview page — description, metrics, validation, recent activity, members, checklist -->
<template>
  <PageShell class="overview-page" data-testid="overview-page" :aria-label="t('overview.page_label')">
    <div
      v-if="loading"
      class="overview-page__state"
      role="status"
      aria-busy="true"
      data-testid="overview-loading"
    >
      <span>{{ t('overview.loading') }}</span>
      <Skeleton :lines="4" :height="14" :width="70" />
    </div>

    <div
      v-else-if="error"
      class="overview-page__state overview-page__state--error"
      data-testid="overview-error"
    >
      <ErrorState
        :title="t('common.load_error')"
        :message="error"
        :retry-label="t('common.retry')"
        retry-testid="overview-retry"
        @retry="fetchAll"
      />
    </div>

    <template v-else>
      <PageHeader
        :icon="FileText"
        :eyebrow="t('overview.eyebrow')"
        :title="project?.name || projectId"
        :hint="t('overview.page_hint')"
        :subtitle="project?.description ?? undefined"
        :breadcrumbs="[
          { label: t('nav.workspace'), to: '/dashboard/home' },
          { label: t('nav.projects'), to: '/dashboard/projects' },
          { label: project?.name || projectId }
        ]"
      >
        <template #actions>
          <router-link
            class="overview-page__btn"
            :to="`/project/${projectId}/workspace`"
            data-testid="overview-open-workspace"
          >
            {{ t('overview.open_workspace') }}
          </router-link>
        </template>
      </PageHeader>

      <section class="overview-page__stats" :aria-label="t('overview.metrics_title')">
        <article class="overview-stat" data-testid="overview-stat-classes">
          <span class="overview-stat__label">{{ t('overview.classes') }}</span>
          <span class="overview-stat__value">{{ effectiveClassCount ?? '—' }}</span>
        </article>
        <article class="overview-stat" data-testid="overview-stat-properties">
          <span class="overview-stat__label">{{ t('overview.properties') }}</span>
          <span class="overview-stat__value">{{ metrics?.counters.propertyCount ?? '—' }}</span>
        </article>
        <article class="overview-stat" data-testid="overview-stat-individuals">
          <span class="overview-stat__label">{{ t('overview.individuals') }}</span>
          <span class="overview-stat__value">{{ metrics?.counters.individualCount ?? '—' }}</span>
        </article>
        <article class="overview-stat" data-testid="overview-stat-axioms">
          <span class="overview-stat__label">{{ t('overview.axioms') }}</span>
          <span class="overview-stat__value">{{ metrics?.counters.axiomCount ?? '—' }}</span>
        </article>
      </section>
      <p v-if="sectionErrors.metrics" class="overview-page__unavailable" role="status">
        {{ t('overview.metrics_unavailable') }}
      </p>

      <OnboardingChecklist
        v-if="!checklistDismissed"
        :items="checklistItems"
        @dismiss="dismissChecklist"
      />
      <p v-else class="overview-page__skipped" data-testid="overview-checklist-skipped" role="status">
        {{ t('overview.checklist_skipped') }}
      </p>

      <div class="overview-page__columns">
        <section class="overview-card" data-testid="overview-last-validation">
          <h2 class="overview-card__title">{{ t('overview.last_validation_title') }}</h2>
          <p v-if="lastValidation" class="overview-card__line">
            {{ validationStatusLabel(lastValidation.status, t) }} · {{ formatDate(lastValidation.createdAt) }}
          </p>
          <p v-else class="overview-card__muted">{{ t('overview.never_validated') }}</p>
          <router-link :to="`/project/${projectId}/validation`" class="overview-card__link">
            {{ t('overview.open_validation') }}
          </router-link>
        </section>

        <section class="overview-card" data-testid="overview-recent-commits">
          <h2 class="overview-card__title">{{ t('overview.recent_commits_title') }}</h2>
          <p v-if="commits.length === 0" class="overview-card__muted">{{ t('overview.no_commits') }}</p>
          <ul v-else class="overview-card__list">
            <li v-for="commit in commits" :key="commit.id" class="overview-card__item">
              <code>{{ commit.id.slice(0, 7) }}</code>
              <span>{{ commit.message }}</span>
              <span class="overview-card__muted">{{ commit.authorName }}</span>
            </li>
          </ul>
          <router-link :to="`/project/${projectId}/versioning/commits`" class="overview-card__link">
            {{ t('overview.open_commits') }}
          </router-link>
        </section>

        <section class="overview-card" data-testid="overview-recent-mrs">
          <h2 class="overview-card__title">{{ t('overview.recent_mrs_title') }}</h2>
          <p v-if="mergeRequests.length === 0" class="overview-card__muted">{{ t('overview.no_mrs') }}</p>
          <ul v-else class="overview-card__list">
            <li v-for="mr in mergeRequests" :key="mr.id" class="overview-card__item">
              <strong>!{{ mr.iid }}</strong>
              <router-link :to="`/project/${projectId}/merge_requests/${mr.iid}`">{{ mr.title }}</router-link>
              <span class="overview-card__muted">{{ mergeRequestStateLabel(mr.state ?? mr.status, t) }}</span>
            </li>
          </ul>
          <router-link :to="`/project/${projectId}/merge_requests`" class="overview-card__link">
            {{ t('overview.open_mrs') }}
          </router-link>
        </section>

        <section class="overview-card" data-testid="overview-members">
          <h2 class="overview-card__title">{{ t('overview.members_title') }}</h2>
          <p v-if="members.length === 0" class="overview-card__muted">{{ t('overview.no_members') }}</p>
          <ul v-else class="overview-card__list">
            <li v-for="member in members" :key="member.userId" class="overview-card__item">
              <span>{{ member.username || member.userId }}</span>
              <span class="overview-card__muted">{{ roleLabel(member.role, t) }}</span>
            </li>
          </ul>
          <router-link :to="`/project/${projectId}/members`" class="overview-card__link">
            {{ t('overview.open_members') }}
          </router-link>
        </section>
      </div>
    </template>
  </PageShell>
</template>

<script setup lang="ts">
import { type MergeRequestInfo, listMergeRequests } from '@/api/merge-requests'
import { type OntologyMetrics, getOntologyMetrics } from '@/api/metrics'
import { type OntologyOverviewInfo, getOntologyOverview, listOntologyClasses } from '@/api/ontology'
import { type MemberInfo, listMembers } from '@/api/org'
import { listReleases } from '@/api/releases'
import { type ValidationHistoryEntry, getValidationHistory } from '@/api/validation'
import { type CommitSummary, listCommits } from '@/api/versioning'
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import OnboardingChecklist, {
  type OnboardingItem
} from '@/components/organisms/OnboardingChecklist.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useI18n } from '@/composables/useI18n'
import {
  formatDateValue,
  mergeRequestStateLabel,
  roleLabel,
  validationStatusLabel
} from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { FileText } from '@lucide/vue'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const { t, locale } = useI18n()
const routeProjectId = computed(() => String(route.params.id ?? ''))
const canonicalProjectId = ref<string | null>(null)
const projectId = computed(() => canonicalProjectId.value || routeProjectId.value)

const loading = ref(false)
const error = ref<string | null>(null)
const project = ref<OntologyOverviewInfo | null>(null)
const metrics = ref<OntologyMetrics | null>(null)
const commits = ref<CommitSummary[]>([])
const mergeRequests = ref<MergeRequestInfo[]>([])
const members = ref<MemberInfo[]>([])
const validationHistory = ref<ValidationHistoryEntry[]>([])
const releasesCount = ref(0)
const classCountFallback = ref<number | null>(null)
const checklistDismissed = ref(false)
const sectionErrors = ref<Record<string, boolean>>({})

const lastValidation = computed(() => validationHistory.value[0] ?? null)
const effectiveClassCount = computed(() =>
  metrics.value ? metrics.value.counters.classCount : classCountFallback.value
)

const checklistItems = computed<OnboardingItem[]>(() => [
  {
    id: 'create-class',
    label: t('overview.check_create_class'),
    to: `/project/${projectId.value}/workspace`,
    completed: (effectiveClassCount.value ?? 0) > 0
  },
  {
    id: 'run-validation',
    label: t('overview.check_run_validation'),
    to: `/project/${projectId.value}/validation`,
    completed: validationHistory.value.length > 0
  },
  {
    id: 'review-mr',
    label: t('overview.check_review_mr'),
    to: `/project/${projectId.value}/merge_requests`,
    completed: mergeRequests.value.length > 0
  },
  {
    id: 'publish-release',
    label: t('overview.check_publish_release'),
    to: `/project/${projectId.value}/releases`,
    completed: releasesCount.value > 0
  }
])

function checklistStorageKey(): string {
  return `vedo-overview-checklist-dismissed-${projectId.value}`
}

function dismissChecklist(): void {
  checklistDismissed.value = true
  try {
    localStorage.setItem(checklistStorageKey(), 'true')
  } catch {
    // ignore storage errors
  }
  logOverview('checklist_dismissed')
}

function formatDate(value: string): string {
  return formatDateValue(value, locale.value)
}

async function fetchAll(): Promise<void> {
  loading.value = true
  error.value = null
  sectionErrors.value = {}
  try {
    // Resolve metadata first so slug/ontology aliases collapse to the canonical
    // project UUID before any project-scoped fan-out request is issued.
    let overview: OntologyOverviewInfo
    try {
      overview = await getOntologyOverview(projectId.value)
    } catch (projectError: unknown) {
      error.value = describeApiError(projectError, t, 'overview')
      logOverview('load_failed', { errorCode: errorCodeOf(projectError) }, 'debug')
      return
    }
    project.value = overview
    if (overview.id) canonicalProjectId.value = overview.id
    const resolvedProjectId = canonicalProjectId.value || routeProjectId.value

    const [
      metricsResult,
      classesResult,
      commitsResult,
      mrsResult,
      membersResult,
      validationResult,
      releasesResult
    ] = await Promise.allSettled([
      getOntologyMetrics(resolvedProjectId),
      listOntologyClasses(resolvedProjectId, { page: 0, perPage: 1 }),
      listCommits(resolvedProjectId, undefined, 0, 5),
      listMergeRequests({ projectId: resolvedProjectId, perPage: 100 }),
      listMembers(resolvedProjectId),
      getValidationHistory(resolvedProjectId),
      listReleases(resolvedProjectId)
    ])
    if (metricsResult.status === 'fulfilled') metrics.value = metricsResult.value
    else sectionErrors.value.metrics = true
    if (classesResult.status === 'fulfilled') {
      classCountFallback.value = classesResult.value.total || classesResult.value.items.length
    }
    if (commitsResult.status === 'fulfilled') commits.value = commitsResult.value.items
    if (mrsResult.status === 'fulfilled') mergeRequests.value = mrsResult.value
    if (membersResult.status === 'fulfilled') members.value = membersResult.value
    if (validationResult.status === 'fulfilled') validationHistory.value = validationResult.value
    if (releasesResult.status === 'fulfilled') releasesCount.value = releasesResult.value.length
    logOverview('load', {
      commits: commits.value.length,
      mergeRequests: mergeRequests.value.length,
      members: members.value.length
    })
  } catch (err: unknown) {
    error.value = describeApiError(err, t, 'overview')
    logOverview('load_failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

function logOverview(
  action: string,
  extra: Record<string, unknown> = {},
  level: 'debug' | 'info' | 'error' = 'debug'
): void {
  logUiEvent(
    'ui.overview',
    { action, projectId: projectId.value, section: 'overview', ...extra },
    level
  )
}

onMounted(() => {
  try {
    checklistDismissed.value = localStorage.getItem(checklistStorageKey()) === 'true'
  } catch {
    checklistDismissed.value = false
  }
  void fetchAll()
})
</script>

<style scoped>
.overview-page__state {
  padding: var(--space-6);
  text-align: center;
  color: var(--text-muted);
}

.overview-page__state--error {
  color: var(--destructive-text);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.overview-page__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.overview-page__eyebrow {
  margin: 0;
  color: var(--text-muted);
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  font-weight: var(--font-weight-medium);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.overview-page__title {
  margin: var(--space-1) 0;
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
}

.overview-page__description {
  margin: 0;
  color: var(--text-secondary);
  font-size: var(--font-size-sm);
}

.overview-page__btn {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height-md);
  padding: 0 var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--text-primary);
  text-decoration: none;
  font-family: var(--font-family-sans);
  font-size: var(--font-size-base);
  font-weight: var(--font-weight-medium);
  cursor: pointer;
  transition: background-color var(--transition-fast);
}

.overview-page__btn:hover {
  background: var(--surface-hover);
  text-decoration: none;
}

.overview-page__btn:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
}

.overview-page__stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}

.overview-stat {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  padding: var(--space-3);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.overview-stat__label {
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.overview-stat__value {
  font-size: var(--font-size-xl);
  font-weight: var(--font-weight-semibold);
}

.overview-page__unavailable,
.overview-page__skipped {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--status-warning-bg);
  color: var(--foreground);
  font-size: var(--font-size-xs);
}

.overview-page__columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-3);
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  border: 1px solid var(--border-default);
  border-radius: var(--radius-lg);
  background: var(--card);
}

.overview-card__title {
  margin: 0;
  font-size: var(--font-size-sm);
  font-weight: var(--font-weight-semibold);
}

.overview-card__line {
  margin: 0;
  font-size: var(--font-size-sm);
}

.overview-card__muted {
  margin: 0;
  color: var(--text-muted);
  font-size: var(--font-size-xs);
}

.overview-card__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.overview-card__item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  font-size: var(--font-size-sm);
}

.overview-card__item code {
  font-family: var(--font-family-mono);
}

.overview-card__link {
  display: inline-flex;
  align-items: center;
  min-height: var(--target-min-size);
  color: var(--primary-text);
  font-size: var(--font-size-xs);
}

@media (max-width: 900px) {
  .overview-page__stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .overview-page__columns {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .overview-page__stats {
    grid-template-columns: 1fr;
  }
}
</style>
