<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Organism/RecentCommits — recent commits list with pill tabs, no card wrapper -->
<!-- Matches design/manifest.json RecentCommits (Organism/RecentCommits) -->
<template>
    <div class="recent-commits" role="region" :aria-label="t('versioning.recent_commits_label')">
        <div class="rc-tabs">
            <Tab v-model="activeTab" :tabs="tabs" :label="t('versioning.commit_filter')" />
        </div>

        <div
            class="rc-timeline"
            role="tabpanel"
            :id="'rc-tabpanel-' + activeTab"
            :aria-label="t('versioning.commit_filter') + ': ' + activeTab"
        >
            <div
                v-if="loading"
                class="rc-state"
                role="status"
                aria-busy="true"
                data-testid="recent-commits-loading"
            >
                <span>{{ t('common.loading') }}</span>
                <Skeleton :lines="3" :height="16" :width="70" />
            </div>

            <div v-else-if="error" class="rc-state" data-testid="recent-commits-error">
                <ErrorState
                    :title="t('common.load_error')"
                    :message="error"
                    :retry-label="t('recent_commits.retry')"
                    retry-testid="recent-commits-retry"
                    @retry="loadCommits"
                />
            </div>

            <div v-else-if="filteredCommits.length === 0" class="rc-state" data-testid="recent-commits-empty">
                <EmptyState :title="emptyTitle" :description="emptyDescription">
                    <template #actions>
                        <button
                            type="button"
                            class="rc-refresh"
                            data-testid="recent-commits-refresh"
                            @click="loadCommits"
                        >
                            {{ t('common.refresh') }}
                        </button>
                    </template>
                </EmptyState>
            </div>

            <template v-else>
                <CommitItem
                    v-for="commit in filteredCommits"
                    :key="commit.sha"
                    :author="commit.author"
                    :handle="commit.handle"
                    :timestamp="commit.timestamp"
                    :action="commit.action"
                    :sha="commit.sha"
                    :commit-message="commit.commitMessage"
                    :more-info="commit.moreInfo"
                />
            </template>
        </div>
    </div>
</template>

<script setup lang="ts">
import { listRecentCommits } from '@/api/versioning'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import ErrorState from '@/components/ui-kit/ErrorState.vue'
import Skeleton from '@/components/ui-kit/Skeleton.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useI18n } from '@/composables/useI18n'
import { formatDateTimeValue } from '@/utils/presentation'
import { logUiEvent } from '@/utils/structured-logger'
import { describeApiError, errorCodeOf } from '@/utils/user-facing-error'
import { computed, onMounted, ref } from 'vue'
import Tab from '../ui-kit/Tab.vue'
import CommitItem from './CommitItem.vue'

interface CommitEntry {
  author: string
  handle: string
  avatarSrc?: string
  timestamp: string
  action: string
  sha: string
  commitMessage: string
  moreInfo?: string
}

const { t, locale } = useI18n()
const { displayName } = useCurrentUser()

const tabs = computed(() => [
  { value: 'all', label: t('versioning.filter_all') },
  { value: 'my', label: t('versioning.filter_my_projects') },
  { value: 'starred', label: t('versioning.filter_starred') }
])

const activeTab = ref('all')
const loading = ref(false)
const error = ref<string | null>(null)
const commits = ref<CommitEntry[]>([])

function formatTimestamp(value: string): string {
  if (!value) return ''
  return formatDateTimeValue(value, locale.value)
}

async function loadCommits(): Promise<void> {
  loading.value = true
  error.value = null
  logUiEvent('recent_commits.load.start', {}, 'debug')
  try {
    const result = await listRecentCommits(0, 50)
    commits.value = result.items.map((commit) => ({
      author: commit.authorName || t('recent_commits.unknown_project'),
      handle: commit.authorId ? `@${commit.authorId}` : '',
      timestamp: formatTimestamp(commit.createdAt),
      action: t('recent_commits.action_pushed', {
        project: commit.branchId || t('recent_commits.unknown_project')
      }),
      sha: commit.id,
      commitMessage: commit.message
    }))
    logUiEvent('recent_commits.load.done', { count: commits.value.length }, 'debug')
  } catch (err) {
    error.value = describeApiError(err, t, 'recent-commits')
    logUiEvent('recent_commits.load.failed', { errorCode: errorCodeOf(err) }, 'debug')
  } finally {
    loading.value = false
  }
}

const filteredCommits = computed<CommitEntry[]>(() => {
  if (activeTab.value === 'all') return commits.value
  if (activeTab.value === 'my') {
    const current = displayName.value.toLowerCase()
    return commits.value.filter((commit) => commit.author.toLowerCase() === current)
  }
  // Starred commit metadata is not exposed by the repository API yet.
  return []
})

const emptyTitle = computed(() => {
  if (activeTab.value === 'my') return t('versioning.empty_my')
  if (activeTab.value === 'starred') return t('versioning.empty_starred')
  return t('commits.no_commits')
})

const emptyDescription = computed(() =>
  activeTab.value === 'all' ? t('recent_commits.empty_hint') : ''
)

onMounted(loadCommits)
</script>

<style scoped>
.recent-commits {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0;
}

.rc-tabs {
    display: flex;
}

/* Timeline */
.rc-timeline {
    display: flex;
    flex-direction: column;
    gap: 0;
}

.rc-state {
    padding: var(--space-4);
}

.rc-refresh {
    min-height: var(--control-height-md);
    padding: 0 var(--space-4);
    border: 1px solid var(--border-default);
    border-radius: var(--radius-md);
    background: var(--card);
    color: var(--text-primary);
    font-family: var(--font-family-sans);
    font-size: var(--font-size-sm);
    font-weight: var(--font-weight-medium);
    cursor: pointer;
}

.rc-refresh:hover {
    background: var(--surface-hover);
}

.rc-refresh:focus-visible {
    outline: 2px solid var(--border-focus);
    outline-offset: 2px;
}
</style>
