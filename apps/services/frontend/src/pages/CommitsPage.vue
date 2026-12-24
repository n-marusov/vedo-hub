<template>
  <PageShell class="page">
    <PageHeader
      :icon="History"
      :title="t('nav.commits')"
      :hint="t('commits.page_hint')"
      :breadcrumbs="[
        { label: t('nav.workspace'), to: '/dashboard/home' },
        { label: t('nav.commits') }
      ]"
    />
    <EmptyState :title="t('commits.no_commits')" />
  </PageShell>
</template>

<script setup lang="ts">
import PageHeader from '@/components/layout/PageHeader.vue'
import PageShell from '@/components/layout/PageShell.vue'
import EmptyState from '@/components/ui-kit/EmptyState.vue'
import { useI18n } from '@/composables/useI18n'
import { History } from '@lucide/vue'

const { t } = useI18n()
</script>

<style scoped>
</style>
