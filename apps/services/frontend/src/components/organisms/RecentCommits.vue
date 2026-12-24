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
        </div>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/composables/useI18n'
import { computed, ref } from 'vue'
import Tab from '../ui-kit/Tab.vue'
import CommitItem from './CommitItem.vue'

// @hlv:sec [INPUT_VALIDATION] — tab filter IDs are static enum, no dynamic injection
const { t } = useI18n()
const tabs = computed(() => [
  { value: 'all', label: t('versioning.filter_all') },
  { value: 'my', label: t('versioning.filter_my_projects') },
  { value: 'starred', label: t('versioning.filter_starred') }
])

const activeTab = ref('all')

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

// @hlv:sec [INPUT_VALIDATION] — mock data, replaced with Apollo query in production
const commits = computed<CommitEntry[]>(() => [
  {
    author: 'Nikolay Marusov',
    handle: '@nikomaru',
    timestamp: t('versioning.mock_minutes_ago', { n: '39' }),
    action: t('versioning.mock_pushed_to', { branch: 'main', project: 'VEDO / VEDO Core' }),
    sha: 'b178461f',
    commitMessage: t('versioning.mock_commit_1'),
    moreInfo: t('versioning.mock_more_commits', { count: '1', range: '9af554d7...b178461f' })
  },
  {
    author: 'Anna Petrova',
    handle: '@anna',
    timestamp: t('versioning.mock_hours_ago', { n: '2' }),
    action: t('versioning.mock_pushed_to', { branch: 'develop', project: 'VEDO / VEDO Core' }),
    sha: '7c3d5f1',
    commitMessage: t('versioning.mock_commit_2'),
    moreInfo: t('versioning.mock_compare', { range: '7c3d5f1...9af554d7' })
  },
  {
    author: 'Ivan Sidorov',
    handle: '@ivan',
    timestamp: t('versioning.mock_hours_ago', { n: '5' }),
    action: t('versioning.mock_pushed_to', {
      branch: 'fix/validation',
      project: 'VEDO / VEDO Core'
    }),
    sha: 'd4e6f2a',
    commitMessage: t('versioning.mock_commit_3'),
    moreInfo: t('versioning.mock_compare', { range: 'd4e6f2a...b178461f' })
  }
])

const filteredCommits = computed(() => {
  // @hlv ACTIVE_TAB_FILTER
  // For MVP, show all commits regardless of tab filter
  return commits.value
})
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
</style>
