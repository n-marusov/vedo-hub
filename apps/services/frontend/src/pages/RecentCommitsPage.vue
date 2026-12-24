<!-- @hlv:artifact code-frontend implements spec-gui-ow-001 -->
<!-- @ctx: Recent Commits page — full-page view aligned to design/gui-tree.yaml RecentCommitsPage -->
<!-- Matches design/gui-tree.yaml RecentCommitsPage -->
<template>
    <div class="rc-page" role="main" :aria-label="t('recent_commits.page_label')">
        <div class="rc-title-col">
            <div class="rc-breadcrumbs">
                <span class="rc-crumb">{{ t('nav.workspace') }}</span>
                <ChevronRight :size="12" class="rc-crumb-sep" />
                <span class="rc-crumb">{{ t('nav.commits') }}</span>
            </div>
            <h1 class="rc-page-title">{{ t('nav.commits') }}</h1>
        </div>

        <RecentCommits class="rc-recent-section" />
    </div>
</template>

<script setup lang="ts">
import RecentCommits from '@/components/organisms/RecentCommits.vue'
import { useI18n } from '@/composables/useI18n'
import { ChevronRight } from '@lucide/vue'

const { t } = useI18n()
</script>

<style scoped>
.rc-page {
  padding: var(--space-6) var(--space-8);
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}

.rc-title-col {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}

.rc-breadcrumbs {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.rc-crumb {
  font-family: var(--font-family-sans);
  font-size: var(--font-size-xs);
  color: var(--text-muted);
}

.rc-crumb-sep {
  color: var(--text-muted);
  flex-shrink: 0;
}

.rc-page-title {
  margin: 0;
  font-family: var(--font-family-heading);
  font-size: var(--font-size-2xl);
  font-weight: var(--font-weight-semibold);
  letter-spacing: -0.02em;
  color: var(--text-primary);
}

.rc-recent-section {
  width: 100%;
}

@media (max-width: 768px) {
  .rc-page { padding: var(--space-4); }
}
</style>
