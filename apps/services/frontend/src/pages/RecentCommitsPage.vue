<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Recent Commits page — full-page view aligned to design/gui-tree.yaml RecentCommitsPage -->
<!-- Matches design/gui-tree.yaml RecentCommitsPage -->
<template>
    <PageShell class="rc-page" :aria-label="t('recent_commits.page_label')">
        <PageHeader
            :icon="History"
            title-class="rc-page-title"
            :title="t('nav.commits')"
            :hint="t('recent_commits.page_hint')"
            :breadcrumbs="[
                { label: t('nav.workspace'), to: '/dashboard/home' },
                { label: t('nav.commits') }
            ]"
        />

        <RecentCommits class="rc-recent-section" />
    </PageShell>
</template>

<script setup lang="ts">
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import RecentCommits from '@/components/organisms/RecentCommits.vue'
import { useI18n } from '@/composables/useI18n'
import { History } from '@lucide/vue'

const { t } = useI18n()
</script>

<style scoped>
.rc-recent-section {
  width: 100%;
}
</style>
